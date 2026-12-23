import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AIRPORTS, easternToUtcMs, easternDate, normalizeEmail, normalizeNote, normalizePhone,
  normalizeName, tripExpiryMs, validateTrip,
} from '../lib/rides-rules.js';

const NOW = Date.parse('2026-12-14T15:00:00Z');
const trip = (overrides = {}) => ({
  direction: 'to_airport', airport: 'JFK', date: '2026-12-18', time: '09:00',
  spots: 2, note: '', ...overrides,
});

test('accepts Columbia and Barnard addresses, including school subdomains', () => {
  assert.equal(normalizeEmail(' PK1234@Columbia.edu '), 'pk1234@columbia.edu');
  assert.equal(normalizeEmail('ab12@barnard.edu'), 'ab12@barnard.edu');
  assert.equal(normalizeEmail('ab12@tc.columbia.edu'), 'ab12@tc.columbia.edu');
  assert.equal(normalizeEmail('ab12@cumc.columbia.edu'), 'ab12@cumc.columbia.edu');
});

test('rejects other schools and lookalike domains', () => {
  for (const email of [
    'a@gmail.com', 'a@evilcolumbia.edu', 'a@columbia.edu.evil.com', 'a@columbia.education',
    'a@notbarnard.edu', 'a@columbia.edu@evil.com', 'a b@columbia.edu', '@columbia.edu', 'a@.columbia.edu', '', null, 42,
  ]) {
    assert.equal(normalizeEmail(email), null, String(email));
  }
});

test('requires a phone number with 10 to 15 digits', () => {
  assert.equal(normalizePhone('212-555-0101'), '212-555-0101');
  assert.equal(normalizePhone('+44 20 7946 0958'), '+44 20 7946 0958');
  assert.equal(normalizePhone('555-0101'), null);
  assert.equal(normalizePhone('call me maybe 2125550101'), null);
  assert.equal(normalizePhone(''), null);
});

test('keeps names short and free of markup', () => {
  assert.equal(normalizeName('  Mary  Ann '), 'Mary Ann');
  assert.equal(normalizeName("D'Angelo"), "D'Angelo");
  assert.equal(normalizeName('José'), 'José');
  assert.equal(normalizeName('<b>x</b>'), null);
  assert.equal(normalizeName('x'.repeat(31)), null);
  assert.equal(normalizeName(''), null);
});

test('notes are optional, short, and cannot carry links or markup', () => {
  assert.equal(normalizeNote(undefined), '');
  assert.equal(normalizeNote(' Terminal 4,  one bag '), 'Terminal 4, one bag');
  assert.equal(normalizeNote('x'.repeat(141)), null);
  assert.equal(normalizeNote('see https://example.com'), null);
  assert.equal(normalizeNote('pay me at venmo.com/x'), null);
  assert.equal(normalizeNote('<script>'), null);
});

test('reads trip times as Eastern, in winter and in summer', () => {
  assert.equal(new Date(easternToUtcMs('2026-12-18', '09:00')).toISOString(), '2026-12-18T14:00:00.000Z');
  assert.equal(new Date(easternToUtcMs('2027-03-15', '09:00')).toISOString(), '2027-03-15T13:00:00.000Z');
  assert.equal(easternDate(Date.parse('2026-12-19T03:30:00Z')), '2026-12-18');
});

test('a trip is kept until the end of the day after it leaves', () => {
  assert.equal(new Date(tripExpiryMs('2026-12-18')).toISOString(), '2026-12-20T05:00:00.000Z');
});

test('accepts a campus-to-airport trip and works out when it leaves', () => {
  const result = validateTrip(trip(), NOW);
  assert.equal(result.ok, true);
  assert.equal(result.trip.depMs, Date.parse('2026-12-18T14:00:00Z'));
});

test('an airport-to-campus trip must name a terminal at that airport', () => {
  assert.equal(validateTrip(trip({ direction: 'from_airport', meet: 'Terminal 6' }), NOW).ok, true);
  assert.deepEqual(validateTrip(trip({ direction: 'from_airport', meet: '116th and Broadway' }), NOW).fields, ['meet']);
  assert.deepEqual(validateTrip(trip({ direction: 'from_airport', airport: 'LGA', meet: 'Terminal 6' }), NOW).fields, ['meet']);
  assert.ok(!AIRPORTS.JFK.terminals.includes('Terminal 7'), 'JFK Terminal 7 closed in December 2026');
});

test('rejects past trips, trips too far ahead, and made-up choices', () => {
  assert.deepEqual(validateTrip(trip({ date: '2026-12-14', time: '09:59' }), NOW).fields, ['time']);
  assert.deepEqual(validateTrip(trip({ date: '2026-12-14', time: '10:00' }), NOW).fields, ['time'], 'this very minute has passed');
  assert.equal(validateTrip(trip({ date: '2026-12-14', time: '10:01' }), NOW).ok, true);
  assert.deepEqual(validateTrip(trip({ date: '2026-12-13', time: '23:59' }), NOW).fields, ['date'], 'yesterday is a bad day, not a bad time');
  assert.deepEqual(validateTrip(trip({ date: '2025-12-18' }), NOW).fields, ['date']);
  // Late evening in New York is already tomorrow in UTC: today's date must still be allowed.
  const lateEvening = Date.parse('2026-12-15T03:30:00Z'); // 10:30 PM Eastern on Dec 14
  assert.equal(validateTrip(trip({ date: '2026-12-14', time: '23:00' }), lateEvening).ok, true);
  assert.deepEqual(validateTrip(trip({ date: '2026-12-14', time: '22:00' }), lateEvening).fields, ['time']);
  assert.deepEqual(validateTrip(trip({ date: '2027-02-13' }), NOW).fields, ['date']);
  assert.equal(validateTrip(trip({ date: '2027-02-12' }), NOW).ok, true);
  assert.deepEqual(validateTrip(trip({ date: '2026-02-30' }), NOW).fields, ['date']);
  assert.deepEqual(validateTrip(trip({ spots: 4 }), NOW).fields, ['spots']);
  assert.deepEqual(validateTrip(trip({ spots: '2' }), NOW).fields, ['spots']);
  assert.deepEqual(validateTrip(trip({ airport: 'BOS' }), NOW).fields, ['airport']);
  const kept = validateTrip(trip({ bags: '1 suitcase', flex: '15 minutes' }), NOW);
  assert.equal(kept.ok, true);
  assert.ok(!('bags' in kept.trip) && !('flex' in kept.trip), 'bags and flexibility are no longer part of a trip');
  const leaving = validateTrip(trip({ meet: 'my dorm room' }), NOW);
  assert.deepEqual([leaving.ok, leaving.trip.meet], [true, ''], 'campus-to-airport trips have no meeting place');
  assert.deepEqual(validateTrip(trip({ direction: 'from_airport' }), NOW).fields, ['meet'], 'airport-to-campus trips need a terminal');
});
