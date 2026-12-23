/**
 * rides-store.js — everything Rides keeps in Upstash, under its own prefix.
 *
 * Nothing here is shared with the hours, menus or vote keys. Every key that can
 * hold a name, email or phone number is written with an expiry, so a trip and
 * its requests disappear on their own at the end of the day after it leaves.
 *
 * Values are stored as JSON text and parsed defensively, because the Upstash
 * client may hand back either the text or the already-parsed object.
 */
import { Redis } from '@upstash/redis';

const PRODUCTION_PREFIX = 'lionhour:rides:v1';

/** Preview deployments get their own namespace so they can never touch live trips. */
export function ridesKeyPrefix(env = process.env.VERCEL_ENV) {
  return env && env !== 'production' ? `${PRODUCTION_PREFIX}:${env}` : PRODUCTION_PREFIX;
}

function parse(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

function ttlSeconds(expMs, nowMs) {
  return Math.max(60, Math.ceil((expMs - nowMs) / 1000));
}

/** The part of a trip anyone may see. Never includes an email or phone number. */
export function publicTrip(trip, spotsLeft) {
  return {
    id: trip.id,
    direction: trip.direction,
    airport: trip.airport,
    date: trip.date,
    time: trip.time,
    depMs: trip.depMs,
    meet: trip.meet,
    spots: trip.spots,
    spotsLeft,
    bags: trip.bags,
    flex: trip.flex,
    note: trip.note,
    name: trip.name,
  };
}

export function createRidesStore(redis = Redis.fromEnv(), { prefix = ridesKeyPrefix() } = {}) {
  const key = (...parts) => [prefix, ...parts].join(':');
  const PUBLIC = key('public');

  return {
    /* ── Trips ──────────────────────────────────────────── */

    /**
     * One read for the whole public list. Cards for trips that have already left
     * are deleted on the way, so they never outlive the next visit to the page.
     */
    async listPublic(nowMs) {
      const raw = await redis.hgetall(PUBLIC);
      if (!raw) return [];
      const upcoming = [];
      const departed = [];
      for (const [id, value] of Object.entries(raw)) {
        const card = parse(value);
        if (card && card.depMs > nowMs) upcoming.push(card); else departed.push(id);
      }
      if (departed.length) await redis.hdel(PUBLIC, ...departed);
      return upcoming;
    },

    async getTrip(id) {
      return parse(await redis.get(key('trip', id)));
    },

    /** Saves a trip and keeps its public card in step with its status. */
    async saveTrip(trip, nowMs) {
      const seconds = ttlSeconds(trip.expMs, nowMs);
      const pipeline = redis.pipeline();
      pipeline.set(key('trip', trip.id), JSON.stringify(trip), { ex: seconds });
      if (trip.status === 'live') {
        const taken = Number(await redis.get(key('taken', trip.id))) || 0;
        pipeline.hset(PUBLIC, { [trip.id]: JSON.stringify(publicTrip(trip, Math.max(0, trip.spots - taken))) });
        // Backstop: with no visits at all, the whole list still expires with its last trip.
        pipeline.expire(PUBLIC, seconds, 'NX');
        pipeline.expire(PUBLIC, seconds, 'GT');
      } else {
        pipeline.hdel(PUBLIC, trip.id);
      }
      await pipeline.exec();
    },

    /**
     * Takes one spot if any is left. The counter is incremented first and rolled
     * back on overshoot, so two acceptances at the same moment cannot overfill a car.
     */
    async reserveSpot(trip, nowMs) {
      const takenKey = key('taken', trip.id);
      const taken = await redis.incr(takenKey);
      if (taken > trip.spots) {
        await redis.decr(takenKey);
        return false;
      }
      await redis.expire(takenKey, ttlSeconds(trip.expMs, nowMs));
      return true;
    },

    async releaseSpot(trip) {
      const takenKey = key('taken', trip.id);
      const taken = await redis.decr(takenKey);
      if (taken < 0) await redis.set(takenKey, 0, { ex: 86400 });
    },

    async spotsTaken(tripId) {
      return Math.max(0, Number(await redis.get(key('taken', tripId))) || 0);
    },

    /* ── Requests ───────────────────────────────────────── */

    async saveRequest(trip, request, nowMs) {
      const requestsKey = key('requests', trip.id);
      const pipeline = redis.pipeline();
      pipeline.hset(requestsKey, { [request.id]: JSON.stringify(request) });
      pipeline.expire(requestsKey, ttlSeconds(trip.expMs, nowMs));
      await pipeline.exec();
    },

    async getRequest(tripId, requestId) {
      return parse(await redis.hget(key('requests', tripId), requestId));
    },

    async listRequests(tripId) {
      const raw = await redis.hgetall(key('requests', tripId));
      return raw ? Object.values(raw).map(parse).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt) : [];
    },

    /* ── Per-email index, for the trip and request limits ── */

    async getIndex(emailHash) {
      const raw = await redis.hgetall(key('email', emailHash));
      const index = {};
      for (const [field, value] of Object.entries(raw || {})) {
        const entry = parse(value);
        if (entry) index[field] = entry;
      }
      return index;
    },

    async setIndex(emailHash, field, entry, nowMs) {
      const indexKey = key('email', emailHash);
      const pipeline = redis.pipeline();
      pipeline.hset(indexKey, { [field]: JSON.stringify(entry) });
      // The index holds no contact details; it only needs to outlive its latest trip.
      pipeline.expire(indexKey, ttlSeconds(entry.expMs, nowMs) + 62 * 86400);
      await pipeline.exec();
    },

    async removeIndex(emailHash, ...fields) {
      if (fields.length) await redis.hdel(key('email', emailHash), ...fields);
    },

    /* ── Email codes waiting to be confirmed ────────────── */

    async savePending(pending, nowMs) {
      await redis.set(key('pending', pending.id), JSON.stringify(pending), { ex: ttlSeconds(pending.expMs, nowMs) });
    },

    async getPending(id) {
      return parse(await redis.get(key('pending', id)));
    },

    async deletePending(id) {
      await redis.del(key('pending', id));
    },

    /* ── Confirmed browsers ─────────────────────────────── */

    async saveSession(tokenHash, emailHash, seconds) {
      await redis.set(key('session', tokenHash), JSON.stringify({ e: emailHash }), { ex: seconds });
    },

    async getSession(tokenHash) {
      return parse(await redis.get(key('session', tokenHash)))?.e || null;
    },

    /* ── Counters and one-time marks ────────────────────── */

    /** Adds one to a counter that resets itself, and returns the new total. */
    async bump(name, seconds) {
      const counterKey = key('count', name);
      const total = await redis.incr(counterKey);
      if (total === 1) await redis.expire(counterKey, seconds);
      return total;
    },

    async count(name) {
      return Number(await redis.get(key('count', name))) || 0;
    },

    /** True the first time a mark is set, false while it still stands. */
    async markOnce(name, seconds) {
      return (await redis.set(key('mark', name), 1, { nx: true, ex: seconds })) !== null;
    },
  };
}
