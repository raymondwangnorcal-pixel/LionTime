import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { buildStudentServicesAttempt } from '../lib/student-services-hours-resolver.js';
import { parseBookstoreSource, parseHealthSource } from '../lib/student-services-source-parser.js';
import {
  accountedFor,
  addDays,
  checkNotices,
  datesInText,
  findNotices,
  holidayDates,
  noticeKey,
  pageLines,
  timesInText,
  venueDaysFromSnapshot,
} from '../lib/schedule-notices.js';
import { collectNotices, easternToday, withNotices } from '../scripts/check-schedule-notices.mjs';

const fixture = name => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
// The week the Thanksgiving 2026 misses were found (DEC-0103).
const WINDOW = { windowStart: '2026-11-22', windowEnd: '2026-12-05' };
const GENERATED = new Date('2026-11-22T17:00:00Z');

/**
 * What the site served before DEC-0103: an ordinary week. Built from the fixed parser's
 * own output by giving each listed date the hours of the same weekday a week later — so
 * the "before" is the real published shape with the holiday exceptions taken out.
 */
function withoutExceptions(venues, dates) {
  return venues.map(venue => {
    const byDate = new Map(venue.days.map(day => [day.date, day]));
    return {
      ...venue,
      days: venue.days.map(day => (dates.includes(day.date) && byDate.has(addDays(day.date, 7))
        ? { ...byDate.get(addDays(day.date, 7)), date: day.date }
        : day)),
    };
  });
}

function studentLifeSnapshot(sourceId, venues) {
  return { studentServices: { sources: [{ sourceId, venues }] } };
}

test('dates are read from month names, ranges, numeric and ISO forms, and holiday names', () => {
  const w = { windowStart: '2026-11-22' };
  assert.deepEqual(datesInText('Monday, November 23 - Wednesday, November 25: by appointment', w), ['2026-11-23', '2026-11-24', '2026-11-25']);
  assert.deepEqual(datesInText('Nov. 26–28 closed', w), ['2026-11-26', '2026-11-27', '2026-11-28']);
  assert.deepEqual(datesInText('Open 24 hours on 11/28/2026', w), ['2026-11-28']);
  assert.deepEqual(datesInText('2026-11-27 Closed', w), ['2026-11-27']);
  assert.deepEqual(datesInText('Closed for Thanksgiving Day', w), ['2026-11-26']);
  assert.deepEqual(datesInText('*Thanksgiving Break', w), ['2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']);
  // A year-less date lands in the year nearest the window, across New Year too.
  assert.deepEqual(datesInText('January 2: closed', { windowStart: '2026-12-28' }), ['2027-01-02']);
  // Clock times and opening-hour ranges are not dates.
  assert.deepEqual(datesInText('Mon: 9:00 am - 7:00 pm', w), []);
});

test('times are normalised to the snapshot\'s HH:MM', () => {
  assert.deepEqual(timesInText('all departments close at 2 p.m. ET'), ['14:00']);
  assert.deepEqual(timesInText('Beginning 11AM, until midnight'), ['00:00', '11:00']);
  assert.deepEqual(timesInText('Closing at 4pm for Private Event; noon opening'), ['12:00', '16:00']);
});

test('holidays are computed for the year, not hard-coded', () => {
  const byDate = new Map(holidayDates(2027).map(([pattern, value]) => [String(pattern), value]));
  assert.ok([...byDate.values()].includes('2027-11-25'), 'Thanksgiving 2027 is the fourth Thursday');
  assert.ok([...byDate.values()].includes('2027-09-06'), 'Labor Day 2027 is the first Monday');
});

test('Columbia Health\'s Thanksgiving alerts are notices; the undated and the "will open on" lines are not', () => {
  const notices = findNotices(pageLines(fixture('student-services-health-2026-11-22.html'), 'html'), WINDOW);
  const byText = new Map(notices.map(notice => [notice.text, notice]));
  assert.ok([...byText.keys()].some(text => /close at 2 p\.m\./.test(text)));
  const closed = notices.filter(notice => notice.closed).map(notice => notice.date);
  assert.deepEqual([...new Set(closed)], ['2026-11-26', '2026-11-27']);
  assert.ok(notices.find(notice => notice.date === '2026-11-25' && /close at 2/.test(notice.text)).times.includes('14:00'));
  assert.ok(!notices.some(notice => /SVR at CUIMC/.test(notice.text)), 'an undated alert is not a dated notice');
  // Outside the window, and a "will open on" line names an ordinary first day anyway.
  const september = findNotices(pageLines(fixture('student-services-health-fall-2026.html'), 'html'), { windowStart: '2026-09-01', windowEnd: '2026-09-30' });
  assert.ok(!september.some(notice => /will open on/.test(notice.text)));
});

test('Health: the pre-DEC-0103 site is flagged on every Thanksgiving date; the fixed site is not', () => {
  const evidence = parseHealthSource(fixture('student-services-health-2026-11-22.html'));
  const fixed = buildStudentServicesAttempt({ sourceId: 'health', sourceUrl: 'x', generated: GENERATED, evidence }).venues;
  const notices = findNotices(pageLines(fixture('student-services-health-2026-11-22.html'), 'html'), WINDOW);

  const before = checkNotices({
    sourceId: 'health',
    notices,
    venues: venueDaysFromSnapshot('student-services', studentLifeSnapshot('health', withoutExceptions(fixed, ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']))),
  });
  assert.deepEqual([...new Set(before.map(notice => notice.date))], ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']);
  assert.ok(before.find(notice => notice.closed).venues.includes('medical'));

  const after = checkNotices({ sourceId: 'health', notices, venues: venueDaysFromSnapshot('student-services', studentLifeSnapshot('health', fixed)) });
  assert.deepEqual(after, []);
});

test('Bookstore: a starred "*Thanksgiving Break" week is flagged when every week reads the same', () => {
  const text = ['Columbia University in the City of New York', 'COLUMBIA UNIVERSITY IN THE CITY OF NEW YORK',
    '2922 Broadway', 'Lerner Hall | Lower Level', 'New York, NY 10027', 'STORE HOURS', 'Mon: 9:00 am - 7:00 pm', 'Tue: 9:00 am - 7:00 pm', 'Wed: 9:00 am - 4:00 pm *', 'Thu: CLOSED *',
    'Fri: 9:00 am - 7:00 pm', 'Sat: 11:00 am - 5:00 pm', 'Sun: 11:00 am - 5:00 pm', '*Thanksgiving Break', 'Visit Customer Care'].join('\n');
  const evidence = parseBookstoreSource(text, { now: GENERATED });
  const fixed = buildStudentServicesAttempt({ sourceId: 'bookstore', sourceUrl: 'x', generated: GENERATED, evidence }).venues;
  const notices = findNotices(pageLines(text, 'txt'), WINDOW);
  assert.equal(notices[0].text, '*Thanksgiving Break');

  // Before the fix every Wednesday read 9–4 and every Thursday closed; a week with no
  // difference anywhere in the break is a break the parser did not see.
  const everyWeek = withoutExceptions(fixed, []).map(venue => ({
    ...venue,
    days: venue.days.map(day => {
      const weekday = new Date(`${day.date}T12:00:00Z`).getUTCDay();
      const source = fixed[0].days.find(item => new Date(`${item.date}T12:00:00Z`).getUTCDay() === weekday && item.date >= '2026-11-23');
      return { ...source, date: day.date };
    }),
  }));
  const before = checkNotices({ sourceId: 'bookstore', notices, venues: venueDaysFromSnapshot('student-services', studentLifeSnapshot('bookstore', everyWeek)) });
  assert.ok(before.length > 0);
  const after = checkNotices({ sourceId: 'bookstore', notices, venues: venueDaysFromSnapshot('student-services', studentLifeSnapshot('bookstore', fixed)) });
  assert.deepEqual(after, [], 'one changed day in the break accounts for the whole line');
});

test('Butler: "Beginning 11AM" on a 24-hour day is flagged until 11:00 is published', () => {
  const page = '<table><tr>'
    + '<td><div class="fulldate d-none">2026-11-27</div><div class="day-hours">Closed</div><div class="day-note">University Holiday</div></td>'
    + '<td><div class="fulldate d-none">2026-11-28</div><div class="day-hours">Open 24 hours on 11/28/2026</div><div class="day-note">Building Open 24 Hours Beginning 11AM</div></td>'
    + '<td><div class="fulldate d-none">2026-11-29</div><div class="day-hours">Open 24 hours on 11/29/2026</div></td>'
    + '</tr></table>';
  const notices = findNotices(pageLines(page, 'html'), WINDOW);
  assert.deepEqual(notices.map(notice => notice.date), ['2026-11-27', '2026-11-28']);
  assert.ok(!notices.some(notice => notice.date === '2026-11-29'), 'an ordinary "Open 24 hours" cell is not a notice');

  const week = (start, end, saturday) => ({
    label: 'x', start, end,
    hours: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(day => [String(day), day === 5 && start === '2026-11-22' ? null : (day === 6 ? saturday : { open: '00:00', close: '00:00' })])),
  });
  const snapshot = open => ({ library: { libraries: [{ id: 'butler_24', name: 'Butler Library', schedules: [
    week('2026-11-22', '2026-11-28', { open, close: '00:00' }),
    week('2026-11-29', '2026-12-05', { open: '00:00', close: '00:00' }),
  ] }] } });
  const before = checkNotices({ sourceId: 'butler_24', notices, venues: venueDaysFromSnapshot('library', snapshot('00:00')) });
  assert.deepEqual(before.map(notice => notice.date), ['2026-11-28']);
  assert.deepEqual(checkNotices({ sourceId: 'butler_24', notices, venues: venueDaysFromSnapshot('library', snapshot('11:00')) }), []);
});

test('a dated closure is accounted for by a closed day; an open, ordinary day is not', () => {
  const day = (signature, closed, boundaries = []) => ({ signature, closed, boundaries: new Set(boundaries) });
  const venue = days => ({ id: 'v', name: 'Venue', sourceIds: new Set(['s']), days: new Map(days) });
  const closure = { date: '2026-11-26', text: 'closed', closed: true, times: [] };
  assert.equal(accountedFor(venue([['2026-11-26', day('closed', true)]]), closure), true);
  assert.equal(accountedFor(venue([['2026-11-26', day('09-17', false)], ['2026-12-03', day('09-17', false)]]), closure), false);
  // Nothing published for the date: cannot judge, so it is not counted against the parser.
  assert.equal(accountedFor(venue([]), closure), null);
});

test('named venues narrow a notice to the venues it is about', () => {
  const day = signature => ({ signature, closed: false, boundaries: new Set() });
  const regular = new Map([['2026-11-24', day('11-20')], ['2026-12-01', day('11-20')]]);
  const venues = [
    { id: 'gracedodge', name: 'Grace Dodge Dining Hall', sourceIds: new Set(['article']), days: regular },
    { id: 'ferris', name: 'Ferris Booth Commons', sourceIds: new Set(['article']), days: new Map([['2026-11-24', day('x')], ['2026-12-01', day('y')]]) },
  ];
  const notice = { date: '2026-11-24', text: 'Tuesday, November 24: Grace Dodge closes early for a private event', closed: false, times: [], group: ['2026-11-24'] };
  // Ferris differs that day, but the line is about Grace Dodge.
  assert.deepEqual(checkNotices({ sourceId: 'article', notices: [notice], venues }).map(item => item.venues), [['gracedodge']]);
});

test('the notice key is stable across page noise and changes when the notices change', () => {
  const a = [{ date: '2026-11-25', text: 'Close at 2 p.m.' }];
  assert.equal(noticeKey('health', a), noticeKey('health', [{ date: '2026-11-25', text: '  close at  2 p.m. ' }]));
  assert.notEqual(noticeKey('health', a), noticeKey('health', [{ date: '2026-11-26', text: 'Close at 2 p.m.' }]));
  assert.notEqual(noticeKey('health', a), noticeKey('mail', a));
});

test('collectNotices turns the manifest\'s kept pages into unparsed-notice entries', async () => {
  const page = fixture('student-services-health-2026-11-22.html');
  const evidence = parseHealthSource(page);
  const fixed = buildStudentServicesAttempt({ sourceId: 'health', sourceUrl: 'x', generated: GENERATED, evidence }).venues;
  const manifest = {
    category: 'student-services',
    summary: { total: 2, succeeded: 2, failed: 0, fixable: [] },
    sources: [
      { sourceId: 'health', sourceUrl: 'https://www.health.columbia.edu/content/hours-and-locations', result: 'success', pagePath: 'pages/health.html', pageSha256: 'abc' },
      { sourceId: 'mail', result: 'success', pagePath: null },
    ],
  };
  const stale = studentLifeSnapshot('health', withoutExceptions(fixed, ['2026-11-25', '2026-11-26', '2026-11-27']));
  const { entries } = await collectNotices({ manifest, readPage: async () => page, snapshots: stale, now: GENERATED });
  assert.equal(entries.length, 1);
  const [entry] = entries;
  assert.equal(entry.failureCode, 'unparsed-notice');
  assert.equal(entry.evidencePath, 'pages/health.html');
  assert.equal(entry.evidenceSha256, 'abc');
  assert.match(entry.noticeKey, /^[a-f0-9]{64}$/);
  assert.ok(entry.dates.includes('2026-11-26'));
  const updated = withNotices(manifest, entries);
  assert.deepEqual(updated.summary.notices, ['health']);
  assert.deepEqual(updated.sources, manifest.sources, 'source entries are left exactly as the scraper wrote them');

  const clean = await collectNotices({ manifest, readPage: async () => page, snapshots: studentLifeSnapshot('health', fixed), now: GENERATED });
  assert.deepEqual(clean.entries, []);
});

test('the window starts on the New York calendar date', () => {
  assert.equal(easternToday(new Date('2026-11-23T03:30:00Z')), '2026-11-22');
});
