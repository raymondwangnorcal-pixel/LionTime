import assert from 'node:assert/strict';
import test from 'node:test';
import { createRidesStore, publicTrip, ridesKeyPrefix } from '../lib/rides-store.js';
import { createMemoryRedis } from './helpers/rides-memory-redis.mjs';

const NOW = Date.parse('2026-12-14T15:00:00Z');
const trip = (overrides = {}) => ({
  id: 'trip-one', status: 'live', direction: 'to_airport', airport: 'JFK', date: '2026-12-18', time: '09:00',
  depMs: Date.parse('2026-12-18T14:00:00Z'), expMs: Date.parse('2026-12-20T05:00:00Z'),
  meet: '116th and Broadway', spots: 2, bags: '1 suitcase', flex: '15 minutes', note: '',
  name: 'Priya', email: 'pk1234@columbia.edu', phone: '212-555-0101', emailHash: 'abc', createdAt: NOW, ...overrides,
});

test('keeps every key under the rides prefix, with a separate namespace outside production', async () => {
  assert.equal(ridesKeyPrefix('production'), 'lionhour:rides:v1');
  assert.equal(ridesKeyPrefix(undefined), 'lionhour:rides:v1');
  assert.equal(ridesKeyPrefix('preview'), 'lionhour:rides:v1:preview');

  const redis = createMemoryRedis(() => NOW);
  const store = createRidesStore(redis, { prefix: ridesKeyPrefix('production') });
  await store.saveTrip(trip(), NOW);
  await store.saveRequest(trip(), { id: 'req-one', createdAt: NOW }, NOW);
  await store.reserveSpot(trip(), NOW);
  await store.setIndex('abc', 't:trip-one', { depMs: 1, expMs: NOW + 1000 }, NOW);
  await store.savePending({ id: 'pend-one', expMs: NOW + 600000 }, NOW);
  await store.saveSession('tokenhash', 'abc', 60);
  await store.bump('mail:2026-12-14', 60);
  await store.markOnce('report:trip-one:net', 60);
  assert.ok(redis.keys().length >= 8);
  assert.ok(redis.keys().every(key => key.startsWith('lionhour:rides:v1:')), redis.keys().join('\n'));
});

test('the public card carries no contact details', () => {
  const card = publicTrip(trip(), 2);
  assert.ok(!('email' in card) && !('phone' in card) && !('emailHash' in card));
});

test('a trip that stops being live leaves the public list but stays readable to its owner', async () => {
  const redis = createMemoryRedis(() => NOW);
  const store = createRidesStore(redis, { prefix: 'p' });
  await store.saveTrip(trip(), NOW);
  assert.equal((await store.listPublic(NOW)).length, 1);
  await store.saveTrip(trip({ status: 'cancelled' }), NOW);
  assert.equal((await store.listPublic(NOW)).length, 0);
  assert.equal((await store.getTrip('trip-one')).status, 'cancelled');
});

test('reserving never goes past the number of spots, and releasing never goes below zero', async () => {
  const store = createRidesStore(createMemoryRedis(() => NOW), { prefix: 'p' });
  const results = await Promise.all([1, 2, 3, 4].map(() => store.reserveSpot(trip(), NOW)));
  assert.deepEqual(results.sort(), [false, false, true, true]);
  assert.equal(await store.spotsTaken('trip-one'), 2);
  await store.releaseSpot(trip()); await store.releaseSpot(trip()); await store.releaseSpot(trip());
  assert.equal(await store.spotsTaken('trip-one'), 0);
  assert.equal(await store.reserveSpot(trip(), NOW), true);
});

test('trip, requests and spot count all expire with the trip', async () => {
  let now = NOW;
  const redis = createMemoryRedis(() => now);
  const store = createRidesStore(redis, { prefix: 'p' });
  await store.saveTrip(trip(), now);
  await store.saveRequest(trip(), { id: 'req-one', name: 'Maya', email: 'm@barnard.edu', createdAt: now }, now);
  await store.reserveSpot(trip(), now);
  now = trip().expMs + 1;
  assert.deepEqual(redis.keys(), []);
});

test('reading the list costs one command, however many trips there are', async () => {
  const redis = createMemoryRedis(() => NOW);
  const store = createRidesStore(redis, { prefix: 'p' });
  for (let i = 0; i < 25; i++) await store.saveTrip(trip({ id: `trip-${i}` }), NOW);
  const before = redis.commandCount();
  assert.equal((await store.listPublic(NOW)).length, 25);
  assert.equal(redis.commandCount() - before, 1);
});

test('counters reset themselves and one-time marks only fire once', async () => {
  let now = NOW;
  const store = createRidesStore(createMemoryRedis(() => now), { prefix: 'p' });
  assert.deepEqual([await store.bump('x', 60), await store.bump('x', 60), await store.count('x')], [1, 2, 2]);
  assert.deepEqual([await store.markOnce('m', 60), await store.markOnce('m', 60)], [true, false]);
  now += 61000;
  assert.deepEqual([await store.count('x'), await store.markOnce('m', 60)], [0, true]);
});
