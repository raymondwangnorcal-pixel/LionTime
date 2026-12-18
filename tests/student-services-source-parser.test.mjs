import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { parseBookstoreSource, parseHealthSource, parseLernerSource, parseMailSource } from '../lib/student-services-source-parser.js';
import { buildStudentServicesAttempt } from '../lib/student-services-hours-resolver.js';

const fixture = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('parses Lerner baseline and only a directly linked official calendar', () => {
  const evidence = parseLernerSource({ homeHtml: fixture('student-services-lerner-home.html'),
    calendarHtml: fixture('student-services-lerner-calendar.html'), calendarUrl: 'https://lernerhall.columbia.edu/events' });
  assert.deepEqual(evidence[0].intervals, [['07:30', '20:00']]);
  assert.equal(evidence.at(-1).exactDate, '2024-05-16');
  assert.throws(() => parseLernerSource({ homeHtml: fixture('student-services-lerner-home.html'),
    calendarHtml: '', calendarUrl: 'https://example.com/events' }), /provenance/);
  const embeddedText = Array.from({ length: 14 }, (_unused, index) => {
    const date = new Date(Date.UTC(2026, 7, 23 + index));
    const label = date.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' });
    return `All day, 9:00 AM - 5:00 PM, Calendar: Abbreviated Hours , No location, ${label}`;
  }).join('\n');
  const embedded = parseLernerSource({ homeHtml: fixture('student-services-lerner-home.html'),
    calendarText: embeddedText,
    calendarUrl: 'https://calendar.google.com/calendar/embed?title=Lerner%20Hall%20Operating%20Hours&src=official-calendar-id' });
  assert.equal(embedded.at(-1).exactDate, '2026-09-05');
});

test('parses Mail seasonal ranges and exact Labor Day closure without Administrative Mail', () => {
  const evidence = parseMailSource(fixture('student-services-mail.html'));
  assert.ok(evidence.every(item => item.targetId === 'mail-center'));
  assert.equal(evidence.find(item => item.exactDate === '2026-09-07').status, 'Closed');
});

test('parses seven distinct Health services and preserves access modes', () => {
  const evidence = parseHealthSource(fixture('student-services-health.html'));
  assert.equal(new Set(evidence.map(item => item.targetId)).size, 7);
  assert.ok(evidence.some(item => item.targetId === 'alice-health' && item.type === 'office-hours'));
  assert.ok(evidence.some(item => item.targetId === 'student-insurance' && item.type === 'walk-in'));
  assert.ok(evidence.some(item => item.targetId === 'immunization' && item.type === 'virtual-only'));
});

test('parses the live Drupal text shapes without relying on fixture data attributes', () => {
  const mailEvidence = parseMailSource(fixture('student-services-mail-live.html'));
  assert.ok(mailEvidence.some(item => item.exactDate === '2026-09-07' && item.status === 'Closed'));
  const healthEvidence = parseHealthSource(fixture('student-services-health-live.html'));
  assert.deepEqual([...new Set(healthEvidence.map(item => item.targetId))].sort(), [
    'alice-health', 'caps', 'disability', 'immunization', 'medical', 'student-insurance', 'svr',
  ]);
  assert.ok(healthEvidence.some(item => item.targetId === 'caps' && item.type === 'phone-support'));
  assert.ok(healthEvidence.some(item => item.targetId === 'student-insurance' && item.type === 'walk-in'));
});

test('Health Drupal parser ignores chrome headings that precede the schedule', () => {
  // The live page has hidden nav/breadcrumb h2s before "Fall 2026 Operating Hours".
  const plain = fixture('student-services-health-2026-09-11.html');
  const withChrome = plain.replace('<main', '<header><h2>Main navigation expanded</h2></header><nav><h2>You are here:</h2></nav><main');
  assert.notEqual(withChrome, plain);
  assert.deepEqual(parseHealthSource(withChrome), parseHealthSource(plain));
});

test('Health Drupal records carry programme labels so the resolver can tell them apart', () => {
  // CAPS lists several drop-in programmes on the same weekday with different hours; without
  // distinct reasons the resolver rejects the day as ambiguous and the whole source fails.
  const evidence = parseHealthSource(fixture('student-services-health-2026-09-11.html'));
  const capsMondayWalkIns = evidence.filter(item => item.targetId === 'caps' && item.type === 'walk-in' && item.weekdays.includes(1));
  assert.ok(capsMondayWalkIns.length >= 3);
  assert.equal(new Set(capsMondayWalkIns.map(item => item.reason)).size, capsMondayWalkIns.length);
  assert.deepEqual(capsMondayWalkIns.map(item => item.reason).sort(), ['Care Navigation', 'Student Athlete Concerns', 'Urgent Mental Health Concerns']);
  assert.equal(evidence.find(item => item.targetId === 'caps' && item.type === 'office-hours').reason, 'Main Office');
  assert.equal(evidence.find(item => item.targetId === 'caps' && item.type === 'phone-support').reason, 'After Hours');
  assert.doesNotThrow(() => buildStudentServicesAttempt({
    sourceId: 'health', sourceUrl: 'https://www.health.columbia.edu/content/hours-and-locations', evidence, generated: new Date('2026-09-11T19:00:00Z'),
  }));
});

test('parses the Drupal definition-list Health page shape', () => {
  const evidence = parseHealthSource(fixture('student-services-health-2026-09-11.html'));
  assert.deepEqual([...new Set(evidence.map(item => item.targetId))].sort(), [
    'alice-health', 'caps', 'disability', 'immunization', 'medical', 'student-insurance', 'svr',
  ]);
  const alice = evidence.find(item => item.targetId === 'alice-health' && item.type === 'office-hours'
    && item.weekdays.includes(1));
  assert.deepEqual(alice.weekdays, [1, 2, 3, 4]);
  assert.deepEqual(alice.intervals, [['09:00', '18:00']]);
  const aliceFriday = evidence.find(item => item.targetId === 'alice-health' && item.weekdays.includes(5)
    && item.type === 'office-hours');
  assert.deepEqual(aliceFriday.intervals, [['09:00', '17:00']]);
  const capsPhone = evidence.find(item => item.targetId === 'caps' && item.type === 'phone-support');
  assert.deepEqual(capsPhone.weekdays, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(capsPhone.intervals, [['00:00', '24:00']]);
  const medicalWeekend = evidence.find(item => item.targetId === 'medical' && item.status === 'Closed');
  assert.deepEqual(medicalWeekend.weekdays, [0, 6]);
  const insuranceMonday = evidence.find(item => item.targetId === 'student-insurance' && item.type === 'walk-in'
    && item.weekdays.includes(1));
  assert.deepEqual(insuranceMonday.intervals, [['14:00', '16:00']]);
  const immunization = evidence.find(item => item.targetId === 'immunization');
  assert.equal(immunization.type, 'virtual-only');
  assert.deepEqual(immunization.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(immunization.intervals, [['09:00', '17:00']]);
  // SVR at CUIMC lists "Monday, Tuesday, Thursday, and Friday" — the Oxford comma must not drop Friday.
  const svrOffice = evidence.filter(item => item.targetId === 'svr' && item.type === 'office-hours').map(item => item.weekdays);
  assert.ok(svrOffice.some(days => days.join(',') === '1,2,4,5'), JSON.stringify(svrOffice));
  assert.ok(!svrOffice.some(days => days.join(',') === '1,2,4'), 'Friday was dropped from the Oxford-comma list');
});

test('parses a weekday label written ahead of a list of drop-in ranges', () => {
  // Columbia Health added Immunization drop-ins in October 2026:
  // "Monday - Friday: <ul><li>10:00 a.m. - 12:00 p.m ET</li><li>2:00 p.m. - 4:00 p.m. ET</li></ul>".
  const evidence = parseHealthSource(fixture('student-services-health-2026-10-13.html'));
  const dropIns = evidence.filter(item => item.targetId === 'immunization' && item.type === 'walk-in');
  assert.equal(dropIns.length, 1);
  assert.deepEqual(dropIns[0].weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(dropIns[0].intervals, [['10:00', '12:00'], ['14:00', '16:00']]);
  assert.equal(dropIns[0].reason, 'Drop-ins');
  const virtual = evidence.find(item => item.targetId === 'immunization' && item.type === 'virtual-only');
  assert.deepEqual(virtual.intervals, [['09:00', '17:00']]);
  const attempt = buildStudentServicesAttempt({
    sourceId: 'health', sourceUrl: 'https://www.health.columbia.edu/content/hours-and-locations', evidence, generated: new Date('2026-10-13T19:00:00Z'),
  });
  const tuesday = attempt.venues.find(venue => venue.id === 'immunization').days.find(day => day.date === '2026-10-13');
  assert.deepEqual(tuesday.availabilities.map(item => item.type).sort(), ['virtual-only', 'walk-in']);
});

test('requires the exact official Bookstore identity and seven weekdays', () => {
  const data = fixture('student-services-bookstore.json');
  assert.equal(parseBookstoreSource(data).length, 7);
  assert.throws(() => parseBookstoreSource(data.replace('45552', 'other')), /identity/);
  const visible = parseBookstoreSource(fixture('student-services-bookstore-live.txt'));
  assert.equal(visible.length, 7);
  assert.deepEqual(visible.find(item => item.weekdays[0] === 1).intervals, [['09:00', '18:00']]);
});

test('parses the Fall 2026 Health page: seasonal heading and split Alice! office hours', () => {
  const evidence = parseHealthSource(fixture('student-services-health-fall-2026.html'));
  assert.deepEqual([...new Set(evidence.map(item => item.targetId))].sort(), [
    'alice-health', 'caps', 'disability', 'immunization', 'medical', 'student-insurance', 'svr',
  ]);
  const alice = evidence.filter(item => item.targetId === 'alice-health' && item.type === 'office-hours');
  assert.deepEqual(alice.map(item => [item.weekdays, item.intervals]), [
    [[1, 2, 3, 4], [['09:00', '18:00']]],
    [[5], [['09:00', '17:00']]],
  ]);
  assert.deepEqual(evidence.find(item => item.targetId === 'caps' && item.type === 'walk-in').intervals, [['17:30', '20:00']]);
  assert.deepEqual(evidence.find(item => item.targetId === 'student-insurance' && item.weekdays[0] === 2).intervals, [['13:00', '15:00']]);
});

const RUSH_BLOCK = /<h3>Fall Rush: September 8 - 27<\/h3><p>[^<]*<\/p>\n/;

test('Regular Fall Hours close the Mail Center at the weekend instead of leaving it blank', () => {
  const evidence = parseMailSource(fixture('student-services-mail-fall-2026.html'));
  const weekend = evidence.find(item => (
    item.reason === 'Regular Fall Hours' && item.weekdays.includes(0) && item.weekdays.includes(6)
  ));

  // The page says "Saturday & Sunday: CLOSED" from 2026-09-28. With no record for it the
  // weekend had no evidence at all and would have read as unverified from that date.
  assert.ok(weekend, 'the regular period needs a weekend record');
  assert.equal(weekend.status, 'Closed');
  assert.deepEqual(weekend.intervals, []);
  assert.equal(weekend.effectiveStart, '2026-09-28');
  assert.equal(weekend.effectiveEnd, '2026-12-31');
});

test('the Mail page still parses once Fall Rush drops off it, as every past period does', () => {
  const html = fixture('student-services-mail-fall-2026.html');
  assert.match(html, RUSH_BLOCK, 'the fixture should still carry the block being removed');
  const afterRush = html.replace(RUSH_BLOCK, '');

  const evidence = parseMailSource(afterRush);
  assert.ok(!evidence.some(item => item.reason === 'Fall Rush'));
  assert.deepEqual(
    evidence.find(item => item.reason === 'Regular Fall Hours' && item.weekdays.includes(1)).intervals,
    [['11:00', '19:00']],
  );
  assert.equal(
    evidence.find(item => item.reason === 'Regular Fall Hours' && item.weekdays.includes(6)).status,
    'Closed',
  );
});

test('a reworded weekend line fails loudly rather than dropping the weekend silently', () => {
  const html = fixture('student-services-mail-fall-2026.html')
    .replace('Friday: 11:00 AM - 6:00 PM Saturday &amp; Sunday: CLOSED', 'Friday: 11:00 AM - 6:00 PM');

  assert.throws(() => parseMailSource(html), /live closure is missing: Regular Fall Hours/);
});

test('parses the Mail page after Check-In Week has dropped off it', () => {
  const evidence = parseMailSource(fixture('student-services-mail-fall-2026.html'));
  assert.ok(evidence.every(item => item.targetId === 'mail-center'));
  assert.ok(!evidence.some(item => item.reason === 'Check-In Week'));
  const rushMonday = evidence.find(item => item.reason === 'Fall Rush' && item.weekdays.includes(1));
  assert.deepEqual(rushMonday.intervals, [['11:00', '20:00']]);
  const regularTuesday = evidence.find(item => item.reason === 'Regular Fall Hours' && item.weekdays.includes(2));
  assert.deepEqual(regularTuesday.intervals, [['09:00', '19:00']]);
});

test('parses Fall Rush once the weekend splits into separate Saturday and Sunday lines', () => {
  const evidence = parseMailSource(fixture('student-services-mail-2026-09-22.html'));
  const rushSaturday = evidence.find(item => item.reason === 'Fall Rush' && item.weekdays.includes(6));
  assert.deepEqual(rushSaturday.weekdays, [6]);
  assert.deepEqual(rushSaturday.intervals, [['12:00', '16:00']]);
  assert.equal(rushSaturday.status, null);
  const rushSunday = evidence.find(item => item.reason === 'Fall Rush' && item.weekdays.includes(0));
  assert.deepEqual(rushSunday.weekdays, [0]);
  assert.deepEqual(rushSunday.intervals, []);
  assert.equal(rushSunday.status, 'Closed');
  const rushMonday = evidence.find(item => item.reason === 'Fall Rush' && item.weekdays.includes(1));
  assert.deepEqual(rushMonday.intervals, [['11:00', '20:00']]);
});

test('closes the Mail Center on each named University holiday for this year and next', () => {
  const evidence = parseMailSource(fixture('student-services-mail-2026-09-22.html'), { now: new Date('2026-11-02T12:00:00Z') });
  const closures = evidence.filter(item => item.exactDate && item.status === 'Closed');
  const byDate = Object.fromEntries(closures.map(item => [item.exactDate, item.reason]));
  assert.equal(byDate['2026-11-03'], 'Closed for Election Day');
  assert.equal(byDate['2026-11-26'], 'Closed for Thanksgiving Day');
  assert.equal(byDate['2026-11-27'], 'Closed for The day after Thanksgiving');
  assert.equal(byDate['2026-09-07'], 'Closed for Labor Day');
  assert.equal(byDate['2026-01-19'], 'Closed for Martin Luther King, Jr. Day');
  assert.equal(byDate['2027-01-18'], 'Closed for Martin Luther King, Jr. Day');
  assert.equal(byDate['2026-05-25'], 'Closed for Memorial Day');
  assert.equal(byDate['2027-11-02'], 'Closed for Election Day');
  assert.equal(closures.length, 24);
  for (const closure of closures) {
    assert.deepEqual(closure.intervals, []);
    assert.equal(closure.evidenceRef, `mail:mail-center:closure-${closure.exactDate}`);
  }
});

test('keeps the hand-asserted Labor Day closure when the page has no Holiday Closings list', () => {
  const evidence = parseMailSource(fixture('student-services-mail-fall-2026.html'));
  const closures = evidence.filter(item => item.exactDate && item.status === 'Closed');
  assert.deepEqual(closures.map(item => item.exactDate), ['2026-09-07']);
});

test('parses Winter Break and Regular Spring periods once the Mail page rotates past Fall', () => {
  // Captured 2026-12-17: the page has dropped every Fall-named period ("Summer Hours",
  // "Check-In Week", "Fall Rush", "Regular Fall Hours") in favor of "Winter Break Hours"
  // and "Regular Spring Hours", which the raw-text parser must read structurally rather
  // than by matching the old season names.
  const evidence = parseMailSource(fixture('student-services-mail-2026-12-17.html'), { now: new Date('2026-12-17T12:00:00Z') });
  assert.ok(evidence.every(item => item.targetId === 'mail-center'));

  const winterWeekday = evidence.find(item => item.reason === 'Winter Break Hours' && item.weekdays.includes(1));
  assert.deepEqual(winterWeekday.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(winterWeekday.intervals, [['10:00', '18:00']]);
  assert.equal(winterWeekday.effectiveStart, '2026-12-21');
  assert.equal(winterWeekday.effectiveEnd, '2027-01-18');

  const winterWeekend = evidence.find(item => item.reason === 'Winter Break Hours' && item.weekdays.includes(0));
  assert.deepEqual(winterWeekend.weekdays, [0, 6]);
  assert.equal(winterWeekend.status, 'Closed');
  assert.deepEqual(winterWeekend.intervals, []);

  const springMonday = evidence.find(item => item.reason === 'Regular Spring Hours' && item.weekdays.includes(1));
  assert.deepEqual(springMonday.weekdays, [1, 4]);
  assert.deepEqual(springMonday.intervals, [['11:00', '19:00']]);
  assert.equal(springMonday.effectiveStart, '2027-01-19');

  const springTuesday = evidence.find(item => item.reason === 'Regular Spring Hours' && item.weekdays.includes(2));
  assert.deepEqual(springTuesday.intervals, [['09:00', '19:00']]);

  const springFriday = evidence.find(item => item.reason === 'Regular Spring Hours' && item.weekdays.includes(5));
  assert.deepEqual(springFriday.intervals, [['11:00', '18:00']]);

  const springWeekend = evidence.find(item => item.reason === 'Regular Spring Hours' && item.weekdays.includes(0));
  assert.equal(springWeekend.status, 'Closed');

  assert.equal(evidence.find(item => item.exactDate === '2026-12-24').status, 'Closed');
  assert.equal(evidence.find(item => item.exactDate === '2026-12-25').status, 'Closed');
});

test('Health holiday alerts close, trim and restrict the dated days, keeping 24/7 phone lines', () => {
  // The 2026-11-22 alert list, placed in the Fall 2026 page shape. The page wrote
  // "Wednesday, November 26" for a Thursday; the dates are what count.
  const evidence = parseHealthSource(fixture('student-services-health-2026-11-22.html'));
  const attempt = buildStudentServicesAttempt({
    sourceId: 'health', sourceUrl: 'https://www.health.columbia.edu/content/hours-and-locations',
    generated: new Date('2026-11-22T20:00:00Z'), evidence,
  });
  const day = (id, date) => attempt.venues.find(venue => venue.id === id).days.find(item => item.date === date).availabilities;
  const ofType = (id, date, type) => day(id, date).filter(item => item.type === type);

  // Wednesday: every department closes at 2 PM.
  assert.deepEqual(ofType('medical', '2026-11-25', 'office-hours')[0].intervals, [['09:00', '14:00']]);
  assert.deepEqual(ofType('caps', '2026-11-25', 'office-hours')[0].intervals, [['08:00', '14:00']]);
  // Thursday and Friday: closed, but the 24/7 lines are still answered.
  for (const date of ['2026-11-26', '2026-11-27']) {
    for (const id of ['alice-health', 'caps', 'disability', 'medical', 'svr', 'student-insurance', 'immunization']) {
      const open = day(id, date).filter(item => item.type !== 'phone-support' && item.intervals.length);
      assert.deepEqual(open, [], `${id} ${date}`);
    }
    assert.deepEqual(ofType('caps', date, 'phone-support')[0].intervals, [['00:00', '24:00']]);
    assert.equal(ofType('medical', date, 'office-hours')[0].status, 'Closed');
  }
  // Alice! is appointment-only Monday to Wednesday: no drop-in.
  for (const date of ['2026-11-23', '2026-11-24', '2026-11-25']) {
    assert.deepEqual(ofType('alice-health', date, 'walk-in'), [], date);
  }
  // Outside the alert dates nothing changes.
  assert.deepEqual(ofType('medical', '2026-11-30', 'office-hours')[0].intervals, ofType('medical', '2026-11-23', 'office-hours')[0].intervals);
});

test('Health alert that names a service as unavailable trims that day, leaving other weeks regular', () => {
  const evidence = parseHealthSource(fixture('student-services-health-2026-12-01.html'));
  const insurance = (date, type) => evidence.filter(item => item.targetId === 'student-insurance'
    && item.type === type && item.exactDate === date);
  // Friday, December 4: unavailable 1:30 - 5:00 p.m. trims the appointment-only close time.
  assert.deepEqual(insurance('2026-12-04', 'appointment-only')[0].intervals, [['09:00', '13:30']]);
  // The walk-in window (10:00-12:00) doesn't overlap the unavailable window, so it is untouched.
  assert.deepEqual(insurance('2026-12-04', 'walk-in')[0].intervals, [['10:00', '12:00']]);
  // The following Friday has no dated exception and keeps the regular weekly hours.
  assert.equal(insurance('2026-12-11', 'appointment-only').length, 0);
  const regularFriday = evidence.find(item => item.targetId === 'student-insurance'
    && item.type === 'appointment-only' && !item.exactDate && item.weekdays.includes(5));
  assert.deepEqual(regularFriday.intervals, [['09:00', '17:00']]);
});

test('Health alert naming a service location closes only that location, not the whole service', () => {
  const evidence = parseHealthSource(fixture('student-services-health-2026-12-15.html'));
  const svrOn = date => evidence.filter(item => item.targetId === 'svr' && item.exactDate === date);
  // "SVR CUIMC location is closed" on Monday, December 14 and Friday, December 18: the
  // CUIMC office-hours record (the only svr record with that reason) closes...
  for (const date of ['2026-12-14', '2026-12-18']) {
    const closed = svrOn(date).filter(item => item.status === 'Closed');
    assert.equal(closed.length, 1, date);
    assert.equal(closed[0].type, 'office-hours');
    assert.deepEqual(closed[0].intervals, []);
    // ...while Morningside and Barnard keep their regular hours for the same dates.
    assert.deepEqual(svrOn(date).find(item => item.reason === 'Morningside' && item.type === 'office-hours').intervals,
      [['09:00', '17:00']]);
    assert.deepEqual(svrOn(date).find(item => item.reason === 'Barnard' && item.type === 'office-hours').intervals,
      [['09:00', '17:00']]);
    // The 24/7 after-hours line is unaffected.
    assert.deepEqual(svrOn(date).find(item => item.type === 'phone-support').intervals, [['00:00', '24:00']]);
  }
  // Outside the alert dates, CUIMC keeps its regular weekly hours.
  const regularCuimc = evidence.find(item => item.targetId === 'svr' && item.type === 'office-hours'
    && item.reason === 'CUIMC' && !item.exactDate);
  assert.deepEqual(regularCuimc.intervals, [['09:00', '17:00']]);
  assert.deepEqual(regularCuimc.weekdays, [1, 2, 4, 5]);
});

test('Health alert with an inline date and no bold label still closes early', () => {
  // "Columbia Health will close at 2:00 p.m. on December 23, 2026 and re-open on
  // January 4, 2027." carries no <strong> date label, unlike the other alerts on this
  // page - the date has to be read out of the sentence itself.
  const evidence = parseHealthSource(fixture('student-services-health-2026-12-18.html'));
  const on = (targetId, type, date) => evidence.filter(item => item.targetId === targetId
    && item.type === type && item.exactDate === date);
  assert.deepEqual(on('alice-health', 'office-hours', '2026-12-23')[0].intervals, [['09:00', '14:00']]);
  assert.deepEqual(on('caps', 'office-hours', '2026-12-23')[0].intervals, [['08:00', '14:00']]);
  // The 24/7 after-hours line is unaffected by the early close.
  assert.deepEqual(on('caps', 'phone-support', '2026-12-23')[0].intervals, [['00:00', '24:00']]);
  // Wednesday, December 30 - the same weekday one week later - has no dated exception
  // and keeps the regular weekly hours.
  assert.equal(on('alice-health', 'office-hours', '2026-12-30').length, 0);
  const regularWednesday = evidence.find(item => item.targetId === 'alice-health'
    && item.type === 'office-hours' && !item.exactDate && item.weekdays.includes(3));
  assert.deepEqual(regularWednesday.intervals, [['09:00', '18:00']]);
});

test('an undated Health alert is ignored; a dated one that cannot be read fails the source', () => {
  const page = fixture('student-services-health-2026-11-22.html');
  // The October page carried "SVR at CUIMC is temporarily closed" with no date.
  assert.doesNotThrow(() => parseHealthSource(fixture('student-services-health-2026-10-13.html')));
  const unreadable = page.replace('Adjusted hours; all departments close at 2 p.m. ET', 'Hours vary by department today');
  assert.throws(() => parseHealthSource(unreadable), /Health alert is not understood/);
});

test('Bookstore starred holiday days apply to this week only, not every week', () => {
  // The store page on 2026-11-22: changed days carry "*" and a "*Thanksgiving Break" footnote.
  const text = ['Columbia University in the City of New York', 'COLUMBIA UNIVERSITY IN THE CITY OF NEW YORK',
    '2922 Broadway', 'Lerner Hall | Lower Level', 'New York, NY 10027', 'STORE HOURS',
    'Mon: 9:00 am - 7:00 pm', 'Tue: 9:00 am - 7:00 pm', 'Wed: 9:00 am - 4:00 pm *', 'Thu: CLOSED *',
    'Fri: 9:00 am - 7:00 pm', 'Sat: 11:00 am - 5:00 pm', 'Sun: 11:00 am - 5:00 pm', '*Thanksgiving Break',
    'Visit Customer Care'].join('\n');
  const generated = new Date('2026-11-22T20:00:00Z');
  const evidence = parseBookstoreSource(text, { now: generated });
  const attempt = buildStudentServicesAttempt({ sourceId: 'bookstore', sourceUrl: 'https://columbia.bncollege.com/', generated, evidence });
  const on = date => attempt.venues[0].days.find(day => day.date === date).availabilities[0];

  assert.deepEqual(on('2026-11-25').intervals, [['09:00', '16:00']]);
  assert.equal(on('2026-11-25').reason, 'Thanksgiving Break');
  assert.equal(on('2026-11-26').status, 'Closed');
  // The following Wednesday and Thursday are regular weekdays again.
  assert.deepEqual(on('2026-12-02').intervals, [['09:00', '19:00']]);
  assert.deepEqual(on('2026-12-03').intervals, [['09:00', '19:00']]);
  // The footnote's own "*" does not mark Sunday.
  assert.equal(on('2026-11-22').reason, null);
});
