import { createRidesService } from '../../lib/rides-service.js';
import { createRidesStore } from '../../lib/rides-store.js';
import { createMemoryRedis } from './rides-memory-redis.mjs';

/** Monday 14 December 2026, 10:00 AM Eastern. */
export const START = Date.parse('2026-12-14T15:00:00Z');

export const TRIP = Object.freeze({
  direction: 'to_airport', airport: 'JFK', date: '2026-12-18', time: '09:00',
  meet: '116th and Broadway', spots: 2, bags: '1 suitcase', flex: '15 minutes', note: 'Terminal 4',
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
  const lastCode = (to) => {
    const mail = [...outbox].reverse().find(m => m.to === to && /^\d{6} is your/.test(m.subject));
    return mail?.subject.slice(0, 6);
  };

  return {
    clock, redis, outbox, alerts, state, service, post, lastCode,
    list: async () => (await service.handle({ method: 'GET' })).body,
    advance(ms) { clock.ms += ms; },

    /** Posts a trip and confirms the emailed code. Returns { manage, session, trip }. */
    async postTrip(trip = {}, poster = POSTER, session) {
      const started = await post({ action: 'post', ...TRIP, ...trip, ...poster, session });
      if (started.body.status === 'posted') return started.body;
      if (started.body.status !== 'verify') throw new Error(`post failed: ${JSON.stringify(started.body)}`);
      const done = await post({ action: 'verify', pendingId: started.body.pendingId, code: lastCode(poster.email) });
      if (done.body.status !== 'posted') throw new Error(`verify failed: ${JSON.stringify(done.body)}`);
      return done.body;
    },

    /** Asks to join and confirms the emailed code. Returns { request, session }. */
    async joinTrip(tripId, rider = RIDER, extra = {}) {
      const started = await post({ action: 'join', tripId, ...rider, ...extra });
      if (started.body.status === 'requested') return started.body;
      if (started.body.status !== 'verify') throw new Error(`join failed: ${JSON.stringify(started.body)}`);
      const done = await post({ action: 'verify', pendingId: started.body.pendingId, code: lastCode(rider.email) });
      if (done.body.status !== 'requested') throw new Error(`verify failed: ${JSON.stringify(done.body)}`);
      return done.body;
    },
  };
}
