/**
 * Unparsed schedule notices (docs/automated-fix.md §2a, DEC-0104).
 *
 * The autofix only ever saw parser *failures*. Every Thanksgiving 2026 miss was the
 * opposite: the page announced a dated change ("Wednesday, November 25: all departments
 * close at 2 p.m."), the parser read the page "successfully", ignored the line, and the
 * site served an ordinary day. Nothing failed, so nothing was offered to the fixer.
 *
 * This module closes that gap without knowing anything about individual parsers:
 *
 *   1. `findNotices` reads a captured page and returns dated lines that announce a
 *      deviation (closed, closes at 2 p.m., beginning 11 AM, holiday, private event …)
 *      for a date inside the published window.
 *   2. `venueDaysFromSnapshot` reduces what the site is *serving* — the public snapshot,
 *      after every parser, resolver and override — to per-venue, per-date signatures.
 *   3. `checkNotices` asks, for each notice, whether the published day for the venues it
 *      is about shows any trace of it: closed when the notice says closed, a boundary at
 *      the time the notice names, or simply different from the same weekday a week away.
 *      A notice with no trace on any venue it could be about is "unparsed".
 *
 * It is deliberately lenient: one venue showing a trace accounts for the notice, and a
 * date that cannot be compared is skipped. A miss costs a stale day; a false alarm costs
 * a model attempt, so both are bounded, but false alarms are what would make an
 * auto-merging fixer noisy.
 */

import { createHash } from 'node:crypto';

import { load } from 'cheerio';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_PATTERN = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WEEKDAY_PATTERN = '(?:(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\\.?,?\\s+)?';
const DAY_PATTERN = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR_PATTERN = '(?:,?\\s*(\\d{4}))?';

// "Monday, November 23 - Wednesday, November 25", "Nov 26–28", "November 26 through 29"
const MONTH_DAY_RANGE = new RegExp(
  `${WEEKDAY_PATTERN}${MONTH_PATTERN}\\.?\\s+${DAY_PATTERN}${YEAR_PATTERN}`
  + `(?:\\s*(?:-|–|—|to|through|thru|until)\\s*${WEEKDAY_PATTERN}(?:${MONTH_PATTERN}\\.?\\s+)?${DAY_PATTERN}${YEAR_PATTERN})?`,
  'gi',
);
// "11/28", "11/28/2026", "11/28/26"
const NUMERIC_DATE = /(?<![\d/:])(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?![\d/:])/g;
const ISO_DATE = /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g;

/**
 * Words that announce a deviation from the regular schedule. "open" and "hours" alone
 * are not on the list: calendar pages print a dated "Open 24 hours" in every cell.
 */
const DEVIATION = /\b(closed|closure|closing|closes?\s+(?:at|early)|close\s+at|reopen(?:s|ing)?|modified|adjusted|reduced|extended|special\s+hours|early|delayed|late\s+(?:opening|start)|beginning|starting\s+at|opens?\s+at|until|cancel(?:l?ed)?|holiday|observance|break|private\s+event|appointment\s+only|by\s+appointment|no\s+(?:service|drop-?ins?|walk-?ins?)|unavailable|will\s+(?:open|close|be\s+closed))\b/i;
const CLOSED = /\b(closed|closure)\b/i;
// A line that says things go back to normal, or start on a date ("will open on Monday,
// September 14", "Fall hours begin on Tuesday"), names the first ordinary day, not a change.
const RESUMES = /\b(resume|resumes|resuming|regular\s+hours|normal\s+hours|usual\s+hours|(?:will\s+)?re-?open(?:s|ing)?\s+on|will\s+open\s+on|opens\s+on|begins?\s+on|starts?\s+on)\b/i;
const TIME = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?![a-z])|\b(noon|midnight)\b/gi;

const BLOCK_SELECTOR = 'p, li, tr, h1, h2, h3, h4, h5, h6, dt, dd, td, th, caption, blockquote, figcaption, section > div, article > div, div';
const MAX_CHUNK_CHARS = 500;
const LOOKAHEAD_LINES = 2;

function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function normalizeSpace(text) {
  return decodeEntities(text).replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Flatten a JSON payload: each object becomes one line of its own primitive fields. */
function jsonLines(value, lines = []) {
  if (Array.isArray(value)) {
    for (const item of value) jsonLines(item, lines);
    return lines;
  }
  if (value && typeof value === 'object') {
    const own = [];
    for (const [key, item] of Object.entries(value)) {
      if (item && typeof item === 'object') jsonLines(item, lines);
      else if (typeof item === 'string' && /<[a-z][^>]*>/i.test(item)) lines.push(...htmlLines(item));
      else if (item !== null && item !== undefined && item !== '') own.push(`${key}: ${item}`);
    }
    if (own.length) lines.push(normalizeSpace(own.join('; ')));
    return lines;
  }
  if (typeof value === 'string') lines.push(...htmlLines(value));
  return lines;
}

const CELL_TAGS = new Set(['td', 'th', 'li', 'p', 'dt', 'dd']);

/** Element text with a space wherever a block or <br> separates two runs of text. */
function spacedText(node) {
  if (node.type === 'text') return node.data || '';
  if (node.type !== 'tag' && node.type !== 'root') return '';
  if (node.name === 'br') return ' ';
  const inner = (node.children || []).map(spacedText).join('');
  return /^(div|p|li|td|th|tr|dt|dd|h[1-6]|section|article|span|strong|em|b)$/.test(node.name || '') ? ` ${inner} ` : inner;
}

/** Text lines from HTML, one per smallest block element, in document order. */
function htmlLines(html) {
  const $ = load(String(html));
  $('script, style, noscript, template, svg, nav, footer, header, form, iframe').remove();
  const lines = [];
  $(BLOCK_SELECTOR).each((_, element) => {
    const node = $(element);
    const tag = element.tagName;
    // A cell (<td>, <li>, <p> …) is one line even when it wraps a few <div>s — a
    // calendar cell's date and its note belong together. Blocks inside a cell are
    // not lines of their own; other blocks are lines only when they are leaves.
    if (CELL_TAGS.has(tag)) {
      if (node.find('td, th, li, p, dt, dd, table').length) return;
    } else {
      if (node.parents('td, th, li, p, dt, dd').length) return;
      if (tag === 'tr' ? node.find('td, th').length > 0 : node.find(BLOCK_SELECTOR).length > 0) return;
    }
    const text = normalizeSpace(spacedText(element));
    if (text) lines.push(text);
  });
  if (!lines.length) {
    const text = normalizeSpace($.root().text());
    if (text) lines.push(text);
  }
  // Drop lines that are a word-for-word repeat of the one before (nested leaves).
  return lines.filter((line, index) => line !== lines[index - 1]);
}

/**
 * Lines of text from a captured page, in the form the scrapers store them:
 * HTML, JSON (the Dining feed, the Bookstore payload) or plain visible text.
 */
export function pageLines(body, extension = 'html') {
  const text = String(body ?? '');
  const ext = String(extension || '').toLowerCase();
  if (ext === 'json' || /^\s*[[{]/.test(text)) {
    try { return jsonLines(JSON.parse(text)); } catch { /* not JSON after all */ }
  }
  if (ext === 'txt' || !/<[a-z][^>]*>/i.test(text)) {
    return text.split(/\r?\n/).map(normalizeSpace).filter(Boolean);
  }
  return htmlLines(text);
}

function pad(number) {
  return String(number).padStart(2, '0');
}

function isoDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function weekdayOf(iso) {
  return new Date(`${iso}T12:00:00Z`).getUTCDay();
}

function nthWeekday(year, month, weekday, n) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const day = 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
  return isoDate(year, month, day);
}

function lastWeekday(year, month, weekday) {
  const last = new Date(Date.UTC(year, month, 0));
  const day = last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
  return isoDate(year, month, day);
}

/** US and Columbia holidays that pages name instead of dating. */
export function holidayDates(year) {
  const thanksgiving = nthWeekday(year, 11, 4, 4);
  return [
    [/\bnew\s+year'?s\s+eve\b/i, isoDate(year, 12, 31)],
    [/\bnew\s+year'?s(?:\s+day)?\b(?!\s+eve)/i, isoDate(year, 1, 1)],
    [/\b(?:martin\s+luther\s+king|mlk)(?:\s+jr\.?)?(?:'s)?\s+day\b/i, nthWeekday(year, 1, 1, 3)],
    [/\bpresidents'?\s+day\b/i, nthWeekday(year, 2, 1, 3)],
    [/\bmemorial\s+day\b/i, lastWeekday(year, 5, 1)],
    [/\bjuneteenth\b/i, isoDate(year, 6, 19)],
    [/\b(?:independence\s+day|fourth\s+of\s+july|july\s+4th)\b/i, isoDate(year, 7, 4)],
    [/\blabor\s+day\b/i, nthWeekday(year, 9, 1, 1)],
    [/\b(?:indigenous\s+peoples'?|columbus)\s+day\b/i, nthWeekday(year, 10, 1, 2)],
    [/\belection\s+day\b/i, addDays(nthWeekday(year, 11, 1, 1), 1)],
    [/\bveterans'?\s+day\b/i, isoDate(year, 11, 11)],
    [/\b(?:day\s+after\s+thanksgiving|black\s+friday)\b/i, addDays(thanksgiving, 1)],
    // Columbia's Thanksgiving break runs Wednesday through Sunday.
    [/\bthanksgiving\s+(?:break|weekend|recess)\b/i, expandRange(addDays(thanksgiving, -1), addDays(thanksgiving, 3))],
    [/\bthanksgiving(?:\s+day)?\b(?!\s+(?:break|weekend|recess|week))/i, thanksgiving],
    [/\bchristmas\s+eve\b/i, isoDate(year, 12, 24)],
    [/\bchristmas(?:\s+day)?\b(?!\s+eve)/i, isoDate(year, 12, 25)],
  ];
}

function monthNumber(token) {
  const lower = String(token || '').toLowerCase().replace(/\.$/, '');
  const index = MONTHS.findIndex(name => name.startsWith(lower.slice(0, 3)));
  return index === -1 ? null : index + 1;
}

/** Pick the year for a month/day with no year: the one that lands nearest the window. */
function nearestYear(month, day, windowStart) {
  const startYear = Number(windowStart.slice(0, 4));
  const candidates = [startYear - 1, startYear, startYear + 1]
    .map(year => isoDate(year, month, day))
    .filter(Boolean);
  const anchor = Date.parse(`${windowStart}T12:00:00Z`);
  return candidates.sort((a, b) => Math.abs(Date.parse(`${a}T12:00:00Z`) - anchor) - Math.abs(Date.parse(`${b}T12:00:00Z`) - anchor))[0] || null;
}

function normalizeYear(raw) {
  if (!raw) return null;
  const year = Number(raw);
  return raw.length === 2 ? 2000 + year : year;
}

function expandRange(start, end, limit = 31) {
  if (!start) return [];
  if (!end || end < start) return [start];
  const dates = [];
  for (let date = start; date <= end && dates.length < limit; date = addDays(date, 1)) dates.push(date);
  return dates;
}

/** Every calendar date a line names, explicitly or by holiday. */
export function datesInText(text, { windowStart }) {
  const dates = new Set();
  const line = String(text || '');
  for (const match of line.matchAll(MONTH_DAY_RANGE)) {
    const [, month1, day1, year1, month2, day2, year2] = match;
    const startMonth = monthNumber(month1);
    if (!startMonth) continue;
    const start = year1 ? isoDate(Number(year1), startMonth, Number(day1)) : nearestYear(startMonth, Number(day1), windowStart);
    let end = null;
    if (day2) {
      const endMonth = month2 ? monthNumber(month2) : startMonth;
      const endYear = year2 ? Number(year2) : (start ? Number(start.slice(0, 4)) + (endMonth < startMonth ? 1 : 0) : null);
      end = endMonth && endYear ? isoDate(endYear, endMonth, Number(day2)) : null;
    }
    for (const date of expandRange(start, end)) dates.add(date);
  }
  for (const match of line.matchAll(NUMERIC_DATE)) {
    const month = Number(match[1]);
    const day = Number(match[2]);
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    const year = normalizeYear(match[3]);
    const date = year ? isoDate(year, month, day) : nearestYear(month, day, windowStart);
    if (date) dates.add(date);
  }
  for (const match of line.matchAll(ISO_DATE)) {
    const date = isoDate(Number(match[1]), Number(match[2]), Number(match[3]));
    if (date) dates.add(date);
  }
  // A holiday name means the nearest occurrence: within half a year of the window.
  const startYear = Number(windowStart.slice(0, 4));
  const anchor = Date.parse(`${windowStart}T12:00:00Z`);
  for (const year of [startYear - 1, startYear, startYear + 1]) {
    for (const [pattern, value] of holidayDates(year)) {
      if (!value || !pattern.test(line)) continue;
      for (const date of [].concat(value)) {
        if (Math.abs(Date.parse(`${date}T12:00:00Z`) - anchor) <= 183 * 86_400_000) dates.add(date);
      }
    }
  }
  return [...dates].sort();
}

/** "2 p.m." → "14:00"; "noon" → "12:00"; "midnight" → "00:00". */
export function timesInText(text) {
  const times = new Set();
  for (const match of String(text || '').matchAll(TIME)) {
    if (match[4]) {
      times.add(match[4].toLowerCase() === 'noon' ? '12:00' : '00:00');
      continue;
    }
    let hour = Number(match[1]);
    const minute = Number(match[2] || 0);
    if (hour < 1 || hour > 12 || minute > 59) continue;
    const pm = /^p/i.test(match[3]);
    if (pm && hour !== 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
    times.add(`${pad(hour)}:${pad(minute)}`);
  }
  return [...times].sort();
}

/**
 * Dated deviation notices on a page, restricted to [windowStart, windowEnd].
 * A line that names a date but no deviation borrows the next one or two lines
 * (a date heading over its note, a calendar date over its cell note) as long as
 * those lines name no date of their own.
 */
// Sentence ends: ". " before a capital, but not after "a.m."/"p.m." or a short
// abbreviation ("Nov.", "St."). Semicolons stay: "Nov 25: Adjusted hours; close at 2".
const SENTENCE_END = /(?<!\b(?:[ap]\.m|[A-Za-z]{1,4}))\.\s+(?=[A-Z])/;

export function findNotices(lines, { windowStart, windowEnd }) {
  const notices = new Map();
  // One sentence at a time, so "X is temporarily closed. Y will open on Monday,
  // September 14." does not read as "closed on September 14".
  const list = (Array.isArray(lines) ? lines : []).flatMap(line => line.split(SENTENCE_END).map(part => part.trim()).filter(Boolean));
  for (let index = 0; index < list.length; index += 1) {
    const line = list[index];
    if (line.length > MAX_CHUNK_CHARS * 2) continue;
    const dates = datesInText(line, { windowStart }).filter(date => date >= windowStart && date <= windowEnd);
    if (!dates.length) continue;
    let text = line;
    if (!DEVIATION.test(text)) {
      const borrowed = [];
      for (let next = index + 1; next < list.length && next <= index + LOOKAHEAD_LINES; next += 1) {
        if (datesInText(list[next], { windowStart }).length) break;
        borrowed.push(list[next]);
        if (DEVIATION.test(list[next])) break;
      }
      text = [line, ...borrowed].join(' — ');
      if (!DEVIATION.test(text)) continue;
    }
    if (RESUMES.test(text) && !CLOSED.test(text) && !timesInText(text).length) continue;
    text = text.slice(0, MAX_CHUNK_CHARS);
    const closed = CLOSED.test(text) && !/\bclos(?:es|ing|e)\s+(?:at|early)\b/i.test(text);
    const times = timesInText(text);
    for (const date of dates) {
      const key = `${date}|${text.toLowerCase()}`;
      if (!notices.has(key)) notices.set(key, { date, text, closed, times, group: dates });
    }
  }
  return [...notices.values()].sort((a, b) => (a.date === b.date ? a.text.localeCompare(b.text) : a.date.localeCompare(b.date)));
}

// ---------------------------------------------------------------- published snapshot

function intervalsSignature(intervals) {
  return (Array.isArray(intervals) ? intervals : [])
    .map(pair => (Array.isArray(pair) ? `${pair[0]}-${pair[1]}` : String(pair)))
    .join(',');
}

function dayEntry(signature, boundaries, closed) {
  return { signature, boundaries: new Set(boundaries.flatMap(value => (value === '24:00' ? ['24:00', '00:00'] : [value]))), closed };
}

function intervalBoundaries(intervals) {
  return (Array.isArray(intervals) ? intervals : []).flatMap(pair => (Array.isArray(pair) ? pair : []));
}

function datedDay(day) {
  const intervals = Array.isArray(day?.intervals) ? day.intervals : [];
  const status = typeof day?.status === 'string' ? day.status : '';
  const closed = intervals.length === 0 && /closed/i.test(status);
  return dayEntry(`${intervalsSignature(intervals)}|${intervals.length ? '' : status}`, intervalBoundaries(intervals), closed);
}

function studentServicesDay(day) {
  const availabilities = Array.isArray(day?.availabilities) ? day.availabilities : [];
  const signature = availabilities
    .map(item => `${item.type}:${intervalsSignature(item.intervals)}:${item.intervals?.length ? '' : (item.status || '')}`)
    .sort()
    .join('|');
  const boundaries = availabilities.flatMap(item => intervalBoundaries(item.intervals));
  const closed = availabilities.length > 0 && availabilities.every(item => !(item.intervals || []).length && /closed/i.test(item.status || ''));
  return dayEntry(signature, boundaries, closed);
}

function libraryDays(library) {
  const days = new Map();
  for (const schedule of library?.schedules || []) {
    if (!schedule?.start || !schedule?.end) continue;
    for (const date of expandRange(schedule.start, schedule.end, 62)) {
      const interval = schedule.hours?.[String(weekdayOf(date))];
      days.set(date, interval
        ? dayEntry(`${interval.open}-${interval.close}`, [interval.open, interval.close], false)
        : dayEntry('closed', [], true));
    }
  }
  return days;
}

function venue(id, name, sourceIds, days) {
  return { id, name: normalizeSpace(name || id), sourceIds: new Set(sourceIds.filter(Boolean)), days };
}

/**
 * Per-venue, per-date signatures of what the site serves. `snapshots` holds the
 * category's public endpoint(s): `{ library }`, `{ dining, barnardDining }`,
 * `{ recreation }` or `{ studentServices }`.
 */
export function venueDaysFromSnapshot(category, snapshots = {}) {
  if (category === 'library') {
    return (snapshots.library?.libraries || []).map(library => venue(
      library.id, library.name, [library.id, library.holidayUrl ? 'barnard-holiday' : null], libraryDays(library),
    ));
  }
  if (category === 'dining') {
    const columbia = (snapshots.dining?.locations || []).map(location => venue(
      location.id, location.name,
      ['locations-feed', ...(location.days || []).map(day => day.sourceId)],
      new Map((location.days || []).map(day => [day.date, datedDay(day)])),
    ));
    const barnard = (snapshots.barnardDining?.venues || []).map(item => venue(
      item.id, item.name, ['barnard-hours'], new Map((item.days || []).map(day => [day.date, datedDay(day)])),
    ));
    return [...columbia, ...barnard];
  }
  if (category === 'recreation') {
    return (snapshots.recreation?.facilities || []).flatMap(facility => [facility, ...(facility.spaces || [])]).map(entry => venue(
      entry.id, entry.name,
      (entry.days || []).flatMap(day => day.sourceRefs || []),
      new Map((entry.days || []).map(day => [day.date, datedDay(day)])),
    ));
  }
  if (category === 'student-services') {
    return (snapshots.studentServices?.sources || []).flatMap(source => (source.venues || []).map(item => venue(
      item.id, item.name, [source.sourceId],
      new Map((item.days || []).map(day => [day.date, studentServicesDay(day)])),
    )));
  }
  return [];
}

const GENERIC_SUFFIX = /\s+(library|dining hall|dining|hall|commons|center|centre|office|services?|café|cafe)$/i;

function venueNeedles(item) {
  const name = item.name.toLowerCase().replace(/[!’']/g, '');
  const needles = new Set([name]);
  let short = name;
  while (GENERIC_SUFFIX.test(short)) short = short.replace(GENERIC_SUFFIX, '');
  if (short.length >= 5 && short !== name) needles.add(short);
  return [...needles];
}

function mentions(text, item) {
  const haystack = text.toLowerCase().replace(/[!’']/g, '');
  return venueNeedles(item).some(needle => new RegExp(`(^|[^a-z])${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(haystack));
}

/**
 * Does the published day for this venue carry any trace of the notice?
 * true / false, or null when it cannot be judged (no published day).
 */
export function accountedFor(item, notice) {
  const day = item.days.get(notice.date);
  if (!day) return null;
  if (notice.closed && !notice.times.length) return day.closed;
  if (notice.closed && day.closed) return true;
  const peers = [...item.days.entries()]
    .filter(([date]) => date !== notice.date && weekdayOf(date) === weekdayOf(notice.date))
    .map(([, entry]) => entry);
  // The named time has to be new on this date: a 1 p.m. that every Thursday already has
  // (a regular 11–1 walk-in) is not the "close at 1 p.m." the notice announces.
  const newTime = time => day.boundaries.has(time) && (!peers.length || peers.some(peer => !peer.boundaries.has(time)));
  if (notice.times.some(newTime)) return true;
  if (!peers.length) return notice.times.length ? false : null;
  return peers.some(peer => peer.signature !== day.signature);
}

/**
 * Notices from one source page that the published snapshot shows no trace of.
 * Candidate venues are the ones the line names; failing that, every venue the
 * source feeds. One venue showing a trace accounts for the notice.
 */
export function checkNotices({ sourceId, notices, venues }) {
  const fed = venues.filter(item => item.sourceIds.has(sourceId));
  const unaccounted = [];
  // A line naming several dates ("Monday, November 23 – Wednesday, November 25",
  // "Thanksgiving Break") is accounted for when any one of them shows a trace: a
  // break label covers days that legitimately keep their regular hours.
  const accountedLines = new Set();
  for (const notice of notices) {
    const named = venues.filter(item => mentions(notice.text, item));
    // A named venue the source does not feed is still the one the line is about
    // (an article naming John Jay), but prefer the fed ones when both exist.
    const candidates = named.filter(item => item.sourceIds.has(sourceId)).length
      ? named.filter(item => item.sourceIds.has(sourceId))
      : (named.length ? named : fed);
    const verdicts = candidates.map(item => ({ item, verdict: accountedFor(item, notice) }));
    if (verdicts.some(entry => entry.verdict === true)) accountedLines.add(notice.text);
    if (!verdicts.length || verdicts.some(entry => entry.verdict === true)) continue;
    const judged = verdicts.filter(entry => entry.verdict === false);
    if (!judged.length) continue;
    unaccounted.push({
      ...notice,
      venues: judged.map(entry => entry.item.id),
      published: Object.fromEntries(judged.slice(0, 6).map(entry => [entry.item.id, entry.item.days.get(notice.date).signature])),
    });
  }
  return unaccounted.filter(notice => !accountedLines.has(notice.text));
}

/** Stable identity for a set of unparsed notices: same notices → same attempt. */
export function noticeKey(sourceId, notices) {
  const parts = notices.map(notice => `${notice.date}|${normalizeSpace(notice.text).toLowerCase()}`).sort();
  return createHash('sha256').update(`${sourceId}\n${parts.join('\n')}`).digest('hex');
}

/** One line per notice for a manifest `detail`, a prompt, or a Telegram message. */
export function describeNotices(notices, limit = 4) {
  const lines = notices.slice(0, limit).map(notice => {
    const shown = Object.entries(notice.published || {}).slice(0, 2)
      .map(([id, signature]) => `${id} shows ${signature || 'nothing'}`).join('; ');
    return `${notice.date}: "${notice.text.slice(0, 160)}"${shown ? ` — site: ${shown}` : ''}`;
  });
  if (notices.length > limit) lines.push(`… and ${notices.length - limit} more`);
  return lines.join('\n');
}
