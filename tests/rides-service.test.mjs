import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITS } from '../lib/rides-rules.js';
import { createHarness, POSTER, RIDER, TRIP } from './helpers/rides-harness.mjs';

const HOUR = 3600 * 1000;
const rider = n => ({ name: `Rider${'abcdefghij'[n]}`, email: `rider${n}@columbia.edu`, phone: `212-555-01${String(n).padStart(2, '0')}` });

test('browsing needs no code and never exposes an email or phone number', async () => {
  const h = createHarness();
  const { trip } = await h.postTrip();
  await h.joinTrip(trip.id);

  const listing = await h.service.handle({ method: 'GET' });
  assert.equal(listing.status, 200);
  assert.match(listing.headers['Cache-Control'], /s-maxage=30/);
  assert.equal(listing.body.enabled, true);
  assert.equal(listing.body.trips.length, 1);
  assert.deepEqual(Object.keys(listing.body.trips[0]).sort(), [
    'airport', 'date', 'depMs', 'direction', 'id', 'meet', 'name', 'note', 'spots', 'spotsLeft', 'time',
  ]);
  const text = JSON.stringify(listing.body);
  for (const secret of [POSTER.email, POSTER.phone, RIDER.email, RIDER.phone, RIDER.name]) {
    assert.ok(!text.includes(secret), `public list leaked ${secret}`);
  }
});

test('posting takes a code sent to the poster, in one email with the private link', async () => {
  const h = createHarness();
  const started = await h.post({ action: 'post', ...TRIP, ...POSTER });
  assert.equal(started.body.status, 'verify');
  assert.equal((await h.list()).trips.length, 0, 'nothing is public before the code is confirmed');
  assert.equal(h.outbox.length, 1);
  assert.equal(h.outbox[0].to, POSTER.email);
  assert.match(h.outbox[0].text, /https:\/\/lionhour\.test\/rides#manage=/);

  const wrong = await h.post({ action: 'verify', pendingId: started.body.pendingId, code: '000000' === h.lastCode(POSTER.email) ? '111111' : '000000' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.body.error, 'wrong_code');
  assert.equal(wrong.body.triesLeft, LIMITS.codeTries - 1);

  const done = await h.post({ action: 'verify', pendingId: started.body.pendingId, code: h.lastCode(POSTER.email) });
  assert.equal(done.body.status, 'posted');
  assert.ok(done.body.session);
  assert.equal((await h.list()).trips.length, 1);
  assert.equal(h.outbox.length, 1, 'no second email for a first-time poster');

  const reused = await h.post({ action: 'verify', pendingId: started.body.pendingId, code: h.lastCode(POSTER.email) });
  assert.equal(reused.body.error, 'code_expired');
});

test('a code stops working after five wrong tries or 30 minutes', async () => {
  const h = createHarness();
  const first = await h.post({ action: 'post', ...TRIP, ...POSTER });
  const bad = h.lastCode(POSTER.email) === '123456' ? '654321' : '123456';
  for (let i = 0; i < LIMITS.codeTries - 1; i++) {
    assert.equal((await h.post({ action: 'verify', pendingId: first.body.pendingId, code: bad })).body.error, 'wrong_code');
  }
  assert.equal((await h.post({ action: 'verify', pendingId: first.body.pendingId, code: bad })).body.error, 'too_many_tries');
  assert.equal((await h.post({ action: 'verify', pendingId: first.body.pendingId, code: h.lastCode(POSTER.email) })).body.error, 'code_expired');

  const second = await h.post({ action: 'post', ...TRIP, ...POSTER });
  h.advance(29 * 60 * 1000);
  assert.match(h.outbox.at(-1).text, /It works for 30 minutes\./);
  h.advance(60 * 1000 + 1000);
  assert.equal((await h.post({ action: 'verify', pendingId: second.body.pendingId, code: h.lastCode(POSTER.email) })).body.error, 'code_expired');
  assert.equal((await h.list()).trips.length, 0);
});

test('a slow first email still works after a new code is asked for', async () => {
  const h = createHarness();
  const started = await h.post({ action: 'post', ...TRIP, ...POSTER });
  const firstCode = h.lastCode(POSTER.email);
  h.advance(20 * 60 * 1000);
  assert.equal((await h.post({ action: 'resend', pendingId: started.body.pendingId })).status, 200);
  const secondCode = h.lastCode(POSTER.email);
  h.advance(15 * 60 * 1000); // 35 minutes after posting, 15 after the new code
  const wrong = [firstCode, secondCode].includes('123456') ? '654321' : '123456';
  assert.equal((await h.post({ action: 'verify', pendingId: started.body.pendingId, code: wrong })).body.error, 'wrong_code');
  const done = await h.post({ action: 'verify', pendingId: started.body.pendingId, code: firstCode });
  assert.equal(done.body.status, 'posted', 'the first code is still good, and asking again restarts the 30 minutes');
  assert.equal((await h.post({ action: 'verify', pendingId: started.body.pendingId, code: secondCode })).body.error, 'code_expired', 'a used post cannot be confirmed twice');
});

test('a confirmed browser needs no new code for the same email, but does for another', async () => {
  const h = createHarness();
  const first = await h.postTrip();
  const again = await h.post({ action: 'post', ...TRIP, time: '12:00', ...POSTER, session: first.session });
  assert.equal(again.body.status, 'posted');
  assert.equal(h.outbox.at(-1).subject, 'Your LionHour Rides trip is posted');

  const other = await h.post({ action: 'post', ...TRIP, ...RIDER, session: first.session });
  assert.equal(other.body.status, 'verify', 'a session only vouches for its own email');
});

test('the poster sees a rider\'s contact details as soon as they ask; the rider waits for acceptance', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request } = await h.joinTrip(trip.id, RIDER, { note: 'Terminal 4, one bag' });
  assert.equal(h.outbox.at(-1).to, POSTER.email);
  assert.match(h.outbox.at(-1).subject, /Maya asked to join/);
  assert.ok(!h.outbox.at(-1).text.includes(RIDER.phone), 'the alert email itself carries no contact details');

  const before = await h.post({ action: 'manage', ...manage });
  assert.deepEqual(before.body.requests, [{
    id: request.requestId, name: 'Maya', note: 'Terminal 4, one bag', status: 'pending', email: RIDER.email, phone: RIDER.phone,
  }]);
  const waiting = await h.post({ action: 'request', ...request });
  assert.equal(waiting.body.status, 'pending');
  assert.equal(waiting.body.poster, null);

  const accepted = await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' });
  assert.equal(accepted.body.trip.spotsLeft, 1);
  assert.equal(accepted.body.emailed, true);
  assert.equal(h.outbox.at(-1).to, RIDER.email);
  assert.ok(h.outbox.at(-1).text.includes(POSTER.phone));
  const after = await h.post({ action: 'request', ...request });
  assert.deepEqual(after.body.poster, POSTER);
  assert.equal((await h.list()).trips[0].spotsLeft, 1);
});

test('a first-time match costs four emails', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request } = await h.joinTrip(trip.id);
  await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' });
  assert.equal(h.outbox.length, 4);
});

test('private pages reject a missing, wrong or borrowed link', async () => {
  const h = createHarness();
  const a = await h.postTrip();
  const b = await h.postTrip({ time: '11:00' }, RIDER);
  const { request } = await h.joinTrip(a.trip.id, rider(1));
  for (const body of [
    { action: 'manage', tripId: a.trip.id },
    { action: 'manage', tripId: a.trip.id, token: 'x'.repeat(32) },
    { action: 'manage', tripId: a.trip.id, token: b.manage.token },
    { action: 'cancel', tripId: a.trip.id, token: b.manage.token },
    { action: 'decide', tripId: a.trip.id, token: request.token, requestId: request.requestId, decision: 'accept' },
    { action: 'request', tripId: a.trip.id, requestId: request.requestId, token: a.manage.token },
    { action: 'withdraw', tripId: a.trip.id, requestId: request.requestId, token: 'nope' },
    { action: 'hide', tripId: a.trip.id, token: a.manage.token, confirm: true },
  ]) {
    const result = await h.post(body);
    assert.equal(result.status, 404, JSON.stringify(body));
  }
  assert.equal((await h.list()).trips.length, 2);
});

test('a car cannot be overfilled, even when two riders are accepted at once', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip({ spots: 1 });
  const one = await h.joinTrip(trip.id, rider(1));
  const two = await h.joinTrip(trip.id, rider(2));
  const results = await Promise.all([one, two].map(r => h.post({ action: 'decide', ...manage, requestId: r.request.requestId, decision: 'accept' })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(results.find(r => r.status === 409).body.error, 'trip_full');
  assert.equal((await h.list()).trips[0].spotsLeft, 0);
  assert.equal((await h.post({ action: 'join', tripId: trip.id, ...rider(3) })).body.error, 'trip_full');
});

test('declining tells the rider, hides their contact details, and blocks asking the same trip again', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request, session } = await h.joinTrip(trip.id);
  const declined = await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'decline' });
  assert.deepEqual(declined.body.requests, [{ id: request.requestId, name: 'Maya', note: '', status: 'declined' }]);
  assert.equal(declined.body.trip.spotsLeft, 2);
  assert.match(h.outbox.at(-1).subject, /declined/);
  assert.equal((await h.post({ action: 'join', tripId: trip.id, ...RIDER, session })).body.error, 'already_requested');
});

test('a rider can withdraw, which frees an accepted spot and tells the poster', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip({ spots: 1 });
  const { request } = await h.joinTrip(trip.id);
  await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' });
  assert.equal((await h.list()).trips[0].spotsLeft, 0);

  const gone = await h.post({ action: 'withdraw', ...request });
  assert.equal(gone.body.status, 'withdrawn');
  assert.equal(gone.body.poster, null);
  assert.equal((await h.list()).trips[0].spotsLeft, 1);
  assert.equal(h.outbox.at(-1).to, POSTER.email);
  assert.match(h.outbox.at(-1).subject, /Maya withdrew/);
  const view = await h.post({ action: 'manage', ...manage });
  assert.deepEqual(view.body.requests, [{ id: request.requestId, name: 'Maya', note: '', status: 'withdrawn' }]);

  const next = await h.joinTrip(trip.id, rider(1));
  assert.equal((await h.post({ action: 'decide', ...manage, requestId: next.request.requestId, decision: 'accept' })).status, 200);
});

test('cancelling removes the trip from the list and emails everyone still waiting or accepted', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const a = await h.joinTrip(trip.id, rider(1));
  await h.joinTrip(trip.id, rider(2));
  const c = await h.joinTrip(trip.id, rider(3));
  await h.post({ action: 'decide', ...manage, requestId: a.request.requestId, decision: 'accept' });
  await h.post({ action: 'decide', ...manage, requestId: c.request.requestId, decision: 'decline' });
  const before = h.outbox.length;

  const cancelled = await h.post({ action: 'cancel', ...manage });
  assert.equal(cancelled.body.trip.status, 'cancelled');
  assert.equal((await h.list()).trips.length, 0);
  const told = h.outbox.slice(before);
  assert.deepEqual(told.map(m => m.to).sort(), [rider(1).email, rider(2).email]);
  assert.ok(told.every(m => /cancelled/.test(m.subject)));
  assert.equal((await h.post({ action: 'request', ...a.request })).body.poster, null);
  assert.equal((await h.postTrip({ time: '10:00' })).trip.time, '10:00', 'the poster can post again');
});

test('limits: two upcoming trips and five open requests per email, and no asking to join your own trip', async () => {
  const h = createHarness();
  const first = await h.postTrip();
  await h.postTrip({ time: '10:00' });
  assert.equal((await h.post({ action: 'post', ...TRIP, time: '11:00', ...POSTER, session: first.session })).body.error, 'trip_limit');
  assert.equal((await h.post({ action: 'join', tripId: first.trip.id, ...POSTER, session: first.session })).body.error, 'own_trip');

  const trips = [];
  for (let i = 1; i <= 6; i++) trips.push((await h.postTrip({ time: `1${i}:30` }, rider(Math.ceil(i / 2)))).trip);
  let session;
  for (const trip of trips.slice(0, 5)) {
    const joined = session
      ? (await h.post({ action: 'join', tripId: trip.id, ...RIDER, session })).body
      : await h.joinTrip(trip.id);
    assert.equal(joined.status, 'requested');
    session = session || joined.session;
  }
  assert.equal((await h.post({ action: 'join', tripId: trips[5].id, ...RIDER, session })).body.error, 'request_limit');
});

test('nobody can test a guessed email against a trip before confirming that email', async () => {
  const h = createHarness();
  const first = await h.postTrip();
  await h.postTrip({ time: '10:00' }, POSTER, first.session);

  const guess = await h.post({ action: 'join', tripId: first.trip.id, ...POSTER });
  assert.equal(guess.body.status, 'verify', 'the answer is the same for any address');
  const owner = await h.post({ action: 'verify', pendingId: guess.body.pendingId, code: h.lastCode(POSTER.email) });
  assert.equal(owner.body.error, 'own_trip', 'only the owner of the inbox learns it is their trip');
  assert.ok(owner.body.session);

  const third = await h.post({ action: 'post', ...TRIP, time: '11:00', ...POSTER });
  assert.equal(third.body.status, 'verify');
  const limited = await h.post({ action: 'verify', pendingId: third.body.pendingId, code: h.lastCode(POSTER.email) });
  assert.equal(limited.body.error, 'trip_limit');
  assert.equal((await h.list()).trips.length, 2);
});

test('codes are limited per email and per network, and the hour window resets', async () => {
  const h = createHarness();
  for (let i = 0; i < LIMITS.codesPerEmailPerHour; i++) {
    assert.equal((await h.post({ action: 'post', ...TRIP, ...POSTER })).body.status, 'verify');
  }
  assert.equal((await h.post({ action: 'post', ...TRIP, ...POSTER })).body.error, 'code_rate');
  h.advance(HOUR);
  assert.equal((await h.post({ action: 'post', ...TRIP, ...POSTER })).body.status, 'verify');

  const g = createHarness();
  for (let i = 0; i < LIMITS.codesPerNetworkPerHour; i++) {
    const result = await g.post({ action: 'post', ...TRIP, name: 'Sam', phone: '2125550100', email: `u${i}@columbia.edu` }, '198.51.100.9');
    assert.equal(result.body.status, 'verify', `code ${i + 1}`);
  }
  assert.equal((await g.post({ action: 'post', ...TRIP, ...POSTER }, '198.51.100.9')).body.error, 'code_rate');
  assert.equal((await g.post({ action: 'post', ...TRIP, ...POSTER }, '198.51.100.10')).body.status, 'verify', 'another network is unaffected');
});

test('new codes pause at 80 emails in a day while acceptances still send, and resume the next day', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request } = await h.joinTrip(trip.id);
  const day = `mail:${new Date(h.clock.ms).toISOString().slice(0, 10)}`;
  await h.redis.set(`test:rides:count:${day}`, String(LIMITS.dailyCodeEmailCap));

  const blocked = await h.post({ action: 'post', ...TRIP, ...rider(1) }, '198.51.100.20');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error, 'email_budget');
  const accepted = await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' });
  assert.equal(accepted.body.emailed, true);

  await h.redis.set(`test:rides:count:${day}`, String(LIMITS.dailyEmailCap));
  const second = await h.joinTrip(trip.id, rider(2)).catch(error => error);
  assert.match(String(second), /email_budget/);

  h.advance(24 * HOUR);
  assert.equal((await h.post({ action: 'post', ...TRIP, ...rider(1) }, '198.51.100.20')).body.status, 'verify');
});

test('if the email cannot be sent, nothing is held and the person is told', async () => {
  const h = createHarness({ mailOk: false });
  const result = await h.post({ action: 'post', ...TRIP, ...POSTER });
  assert.equal(result.status, 503);
  assert.equal(result.body.error, 'email_failed');
  assert.ok(!h.redis.keys().some(key => key.includes(':pending:')));
});

test('an accepted rider still gets the contact on their page when the acceptance email fails', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request } = await h.joinTrip(trip.id);
  h.state.mailOk = false;
  const accepted = await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.emailed, false);
  assert.deepEqual((await h.post({ action: 'request', ...request })).body.poster, POSTER);
});

test('a trip leaves the list when it departs, and everything about it is gone the day after next', async () => {
  const h = createHarness();
  const { trip, manage } = await h.postTrip();
  const { request } = await h.joinTrip(trip.id);
  h.clock.ms = trip.depMs + 1000;
  assert.equal((await h.list()).trips.length, 0);
  assert.equal((await h.post({ action: 'manage', ...manage })).status, 200, 'the poster can still open it that day');
  assert.equal((await h.post({ action: 'decide', ...manage, requestId: request.requestId, decision: 'accept' })).body.error, 'trip_closed');

  h.clock.ms = Date.parse('2026-12-20T05:00:01Z');
  assert.equal((await h.post({ action: 'manage', ...manage })).status, 404);
  assert.equal((await h.post({ action: 'request', ...request })).status, 404);
  const left = h.redis.dump();
  for (const secret of [POSTER.email, POSTER.phone, POSTER.name, RIDER.email, RIDER.phone, RIDER.name]) {
    assert.ok(!left.includes(secret), `storage still holds ${secret}`);
  }
});

test('reports alert the owner once per network, with no names or contact details', async () => {
  const h = createHarness();
  const { trip } = await h.postTrip({ note: 'Text me' });
  assert.equal((await h.post({ action: 'report', tripId: trip.id })).body.status, 'reported');
  assert.equal((await h.post({ action: 'report', tripId: trip.id })).body.status, 'reported');
  assert.equal(h.alerts.length, 1);
  for (const secret of [POSTER.email, POSTER.phone, POSTER.name, 'Text me']) assert.ok(!h.alerts[0].includes(secret));
  assert.match(h.alerts[0], /rides#hide=/);
  assert.equal((await h.list()).trips.length, 1, 'a report alone hides nothing');

  const [tripId, token] = h.alerts[0].match(/#hide=(\S+)/)[1].split('.');
  const preview = await h.post({ action: 'hide', tripId, token });
  assert.equal(preview.body.trip.status, 'live', 'opening the link only shows the trip');
  const hidden = await h.post({ action: 'hide', tripId, token, confirm: true });
  assert.equal(hidden.body.trip.status, 'hidden');
  assert.equal((await h.list()).trips.length, 0);
  assert.equal((await h.post({ action: 'join', tripId, ...RIDER })).body.error, 'trip_gone');
});

test('airport-to-campus trips work the same way and list their terminal', async () => {
  const h = createHarness();
  const { trip } = await h.postTrip({ direction: 'from_airport', airport: 'EWR', meet: 'Terminal B', time: '21:15' });
  assert.equal(trip.direction, 'from_airport');
  assert.equal(trip.meet, 'Terminal B');
  assert.match(h.outbox[0].text, /9:15 PM from Newark to Columbia on Friday, December 18/);
  assert.equal((await h.joinTrip(trip.id)).status, 'requested');
});

test('bad input is refused with the fields that need fixing', async () => {
  const h = createHarness();
  const result = await h.post({ action: 'post', ...TRIP, spots: 9, name: '', email: 'a@gmail.com', phone: '123' });
  assert.equal(result.status, 400);
  assert.deepEqual(result.body.fields.sort(), ['email', 'name', 'phone', 'spots']);
  assert.equal((await h.post({ action: 'join', tripId: 'missing-trip', ...RIDER })).body.error, 'trip_gone');
  assert.equal((await h.post({ action: 'join', tripId: '../../etc', ...RIDER })).body.error, 'trip_gone');
  assert.equal((await h.post({ action: 'nope' })).body.error, 'unknown_action');
  assert.equal((await h.post({ action: '__proto__' })).body.error, 'unknown_action');
  assert.equal((await h.service.handle({ method: 'DELETE' })).status, 405);
  assert.equal(h.outbox.length, 0);
});

test('when Rides is switched off, nobody can post or join but existing private pages still open', async () => {
  const on = createHarness();
  const { trip, manage } = await on.postTrip();
  const { createRidesService } = await import('../lib/rides-service.js');
  const { createRidesStore } = await import('../lib/rides-store.js');
  const off = createRidesService({
    store: createRidesStore(on.redis, { prefix: 'test:rides' }), mailer: { configured: true, send: async () => ({ ok: true }) },
    secret: 'test-secret', enabled: false, now: () => on.clock.ms, logger: { error() {} },
  });
  const call = body => off.handle({ method: 'POST', body, ip: '203.0.113.7' });
  assert.equal((await off.handle({ method: 'GET' })).body.enabled, false);
  assert.equal((await call({ action: 'post', ...TRIP, ...RIDER })).body.error, 'disabled');
  assert.equal((await call({ action: 'join', tripId: trip.id, ...RIDER })).body.error, 'disabled');
  assert.equal((await call({ action: 'manage', ...manage })).status, 200);
});

test('with no secret configured, Rides reports itself closed instead of failing', async () => {
  const { createRidesService } = await import('../lib/rides-service.js');
  const bare = createRidesService({ store: null, mailer: { configured: false }, secret: undefined, enabled: true });
  const listing = await bare.handle({ method: 'GET' });
  assert.equal(listing.status, 200);
  assert.deepEqual([listing.body.enabled, listing.body.trips], [false, []]);
  assert.equal((await bare.handle({ method: 'POST', body: { action: 'manage', tripId: 'abcdefgh', token: 'x' } })).status, 404);
});
