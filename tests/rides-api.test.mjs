import assert from 'node:assert/strict';
import test from 'node:test';

const { default: handler } = await import('../api/rides.js');

function respond() {
  const response = { headers: {}, statusCode: null, payload: undefined };
  response.setHeader = (name, value) => { response.headers[name] = value; };
  response.status = (code) => { response.statusCode = code; return response; };
  response.json = (payload) => { response.payload = payload; return response; };
  return response;
}

const KEYS = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'RIDES_SECRET', 'RIDES_ENABLED', 'RESEND_API_KEY'];

test('with nothing configured, the endpoint answers "closed" without touching any service', async (t) => {
  const before = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
  for (const key of KEYS) delete process.env[key];
  t.after(() => { for (const key of KEYS) if (before[key] !== undefined) process.env[key] = before[key]; });

  const listing = respond();
  await handler({ method: 'GET', headers: {} }, listing);
  assert.equal(listing.statusCode, 200);
  assert.equal(listing.payload.enabled, false);
  assert.deepEqual(listing.payload.trips, []);

  const posting = respond();
  await handler({ method: 'POST', headers: { 'content-type': 'application/json' }, body: { action: 'post' } }, posting);
  assert.equal(posting.statusCode, 503);
  assert.equal(posting.payload.error, 'disabled');
  assert.equal(posting.headers['Cache-Control'], 'no-store');
});

test('posts that are not JSON are refused, which keeps other sites from submitting forms to it', async () => {
  const response = respond();
  await handler({ method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'action=post' }, response);
  assert.equal(response.statusCode, 415);
});
