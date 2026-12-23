import { createRidesService } from '../../lib/rides-service.js';
import { createRidesStore } from '../../lib/rides-store.js';
import { createMemoryRedis } from './rides-memory-redis.mjs';

/** Monday 14 December 2026, 10:00 AM Eastern. */
export const START = Date.parse('2026-12-14T15:00:00Z');

export const TRIP = Object.freeze({
  direction: 'to_airport', airport: 'JFK', date: '2026-12-18', time: '09:00',
  spots: 2, note: 'Terminal 4',
});
export const POSTER = Object.freeze({ name: 'Priya', email: 'pk1234@columbia.edu', phone: '212-555-0101' });
export const RIDER = Object.freeze({ name: 'Maya', email: 'mr5678@barnard.edu', phone: '(646) 555-0102' });

/**
 * Runs the real service and store against in-memory storage and a mail outbox.
 * Nothing leaves the process: no Upstash, no Resend, no Telegram.
 */
export function createHarness({ enabled = true, mailOk = true, startMs = START } = {}) {
  const clock = { ms: startMs };
  const now = () => clock.ms;
  const redis = createMemoryRedis(now);
  const outbox = [];
  const alerts = [];
  const state = { mailOk };
  const mailer = {
    configured: true,
    async send({ to, message }) {
      if (!state.mailOk) return { ok: false, status: 429 };
      outbox.push({ to, ...message });
      return { ok: true, status: 200 };
    },
  };
  const notifier = { configured: true, async send(text) { alerts.push(text); return true; } };
  const service = createRidesService({
    store: createRidesStore(redis, { prefix: 'test:rides' }),
    mailer, notifier, secret: 'test-secret', enabled, origin: 'https://lionhour.test', now,
    logger: { error() {} },
  });

  const post = (body, ip = '203.0.113.7') => service.handle({ method: 'POST', body, ip });
  /** The private link in the newest email to an address: the only place one ever appears. */
  const linkFrom = (to, kind) => {
    const mail = [...outbox].reverse().find(m => m.to === to && m.text.includes(`#${kind}=`));
    return mail ? mail.text.match(new RegExp(`#${kind}=([A-Za-z0-9_.-]+)`))[1].split('.') : null;
  };

  return {
    clock, redis, outbox, alerts, state, service, post, linkFrom,
    list: async () => (await service.handle({ method: 'GET' })).body,
    advance(ms) { clock.ms += ms; },

    /** Posts a trip, then reads the manage link out of the poster's email. Returns { trip, manage }. */
    async postTrip(trip = {}, poster = POSTER) {
      const done = await post({ action: 'post', ...TRIP, ...trip, ...poster });
      if (done.body.status !== 'posted') throw new Error(`post failed: ${JSON.stringify(done.body)}`);
      const [tripId, token] = linkFrom(poster.email, 'manage');
      return { ...done.body, manage: { tripId, token } };
    },

    /** Asks to join, then reads the request link out of the rider's email. Returns { status, request }. */
    async joinTrip(tripId, rider = RIDER, extra = {}) {
      const done = await post({ action: 'join', tripId, ...rider, ...extra });
      if (done.body.status !== 'requested') throw new Error(`join failed: ${JSON.stringify(done.body)}`);
      const [linkTrip, requestId, token] = linkFrom(rider.email, 'request');
      return { ...done.body, request: { tripId: linkTrip, requestId, token } };
    },
  };
}
