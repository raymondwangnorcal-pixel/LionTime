import { load } from 'cheerio';

import { ACCESS_TYPES, STUDENT_SERVICES_SOURCE_URLS } from './student-services-hours-catalog.js';

const DAY_INDEX = Object.freeze({
  Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6,
});

const WEEKDAY_ALT = '(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)';

function text(value) {
  return String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function parseClock(value, closing = false) {
  const match = text(value).match(/^(\d{1,2})(?::(\d{2}))?\s*([AP])\.?\s*M\.?$/i);
  if (!match) throw new Error(`invalid Student Life time: ${value}`);
  const hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  if (hour < 1 || hour > 12 || minute > 59) throw new Error(`invalid Student Life time: ${value}`);
  let result = hour % 12 + (match[3].toUpperCase() === 'P' ? 12 : 0);
  if (closing && result === 0 && minute === 0) return '24:00';
  return `${String(result).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function parseRange(value) {
  const match = text(value).match(/(\d{1,2}(?::\d{2})?\s*(?:[AP]\.?\s*M\.?)?)\s*(?:[-–—]|\bto\b)\s*(\d{1,2}(?::\d{2})?\s*[AP]\.?\s*M\.?)/i);
  if (!match) throw new Error(`invalid Student Life range: ${value}`);
  const closingMeridiem = match[2].match(/([AP])\.?\s*M\.?/i)?.[0];
  const openingText = /[AP]\.?\s*M\.?/i.test(match[1]) ? match[1] : `${match[1]} ${closingMeridiem}`;
  const open = parseClock(openingText);
  const close = parseClock(match[2], true);
  if (close !== '24:00' && close <= open) throw new Error(`Student Life intervals cannot cross midnight: ${value}`);
  return [open, close];
}

function parseCalendarRange(value) {
  const match = text(value).match(/(\d{1,2}(?::\d{2})?\s*[AP]\.?\s*M\.?)\s*[-–—]\s*(\d{1,2}(?::\d{2})?\s*[AP]\.?\s*M\.?)/i);
  if (!match) throw new Error(`invalid Student Life calendar range: ${value}`);
  return [parseClock(match[1]), parseClock(match[2])];
}

function nextDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function previousDate(value) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function dayIndexes(value) {
  const clean = text(value).replace(/\band\b/gi, '&').replace(/,/g, ' & ');
  const result = new Set();
  for (const part of clean.split(/\s*&\s*/).filter(Boolean)) {
    const range = part.split(/\s*[-–—]\s*/);
    if (range.length === 1 && DAY_INDEX[range[0]] !== undefined) result.add(DAY_INDEX[range[0]]);
    else if (range.length === 2 && DAY_INDEX[range[0]] !== undefined && DAY_INDEX[range[1]] !== undefined) {
      for (let day = DAY_INDEX[range[0]]; ; day = (day + 1) % 7) {
        result.add(day);
        if (day === DAY_INDEX[range[1]]) break;
        if (result.size === 7) break;
      }
    } else throw new Error(`invalid Student Life weekday expression: ${value}`);
  }
  return [...result].sort((left, right) => left - right);
}

function evidence({ sourceId, targetId, type, weekdays = [], intervals = [], status = null,
  reason = null, effectiveStart = '2026-01-01', effectiveEnd = '9999-12-31', exactDate = null, suffix = type }) {
  return {
    sourceId, targetId, effectiveStart, effectiveEnd, exactDate, weekdays, type,
    intervals, status, reason, evidenceRef: `${sourceId}:${targetId}:${suffix}`,
  };
}

function schedulesFromContainer($, container, options) {
  const results = [];
  const type = $(container).attr('data-access') || options.type;
  if (!ACCESS_TYPES.includes(type)) throw new Error(`unsupported Student Life access type: ${type}`);
  const effectiveStart = $(container).attr('data-start') || options.effectiveStart || '2026-01-01';
  const effectiveEnd = $(container).attr('data-end') || options.effectiveEnd || '9999-12-31';
  const reason = text($(container).find('h4').first().text()) || options.reason || null;
  $(container).find('p').each((_index, paragraph) => {
    const line = text($(paragraph).text()).replace(/\s+ET$/i, '');
    if (/Available 24\/7/i.test(line)) {
      results.push(evidence({ ...options, type, effectiveStart, effectiveEnd,
        weekdays: [0, 1, 2, 3, 4, 5, 6], intervals: [['00:00', '24:00']], reason,
        suffix: `${type}-daily` }));
      return;
    }
    const match = line.match(/^(.+?):\s*(CLOSED|.+)$/i);
    if (!match || !/(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)/.test(match[1])) return;
    const weekdays = dayIndexes(match[1]);
    const closed = /^closed$/i.test(match[2]);
    results.push(evidence({ ...options, type, effectiveStart, effectiveEnd, weekdays,
      intervals: closed ? [] : [parseRange(match[2])], status: closed ? 'Closed' : null,
      reason,
      suffix: `${type}-${weekdays.join('')}` }));
  });
  return results;
}

const LERNER_MONTH_PATTERN = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
// Lerner's home page now embeds the "Lerner Hall Operating Hours" Google Calendar
// directly (no separate "Building Hours" prose with a Monday-Friday baseline line):
// every visible day shows "All day, <range or CLOSED>, Calendar: <name>, No location,
// <date>". A day tagged "Regular Hours" supplies that weekday's recurring baseline;
// any other day (an abbreviated range or CLOSED) is a dated exception.
const LERNER_CALENDAR_EVENT_PATTERN = new RegExp(
  `All day,\\s*(Closed|\\d{1,2}(?::\\d{2})?\\s*[AP]M\\s*[-–—]\\s*\\d{1,2}(?::\\d{2})?\\s*[AP]M),\\s*Calendar:\\s*([^,]+),\\s*No location,\\s*(${LERNER_MONTH_PATTERN}\\s+\\d{1,2},\\s+\\d{4})`,
  'gi',
);

function parseLernerEmbeddedCalendarPage(content) {
  if (!/Lerner Hall Operating Hours/i.test(content)) {
    throw new Error('Lerner building-hours content is missing');
  }
  const events = [];
  for (const match of content.matchAll(LERNER_CALENDAR_EVENT_PATTERN)) {
    const parsedDate = new Date(`${match[3]} 12:00:00 UTC`);
    if (Number.isNaN(parsedDate.getTime())) continue;
    const closed = /^closed$/i.test(match[1]);
    events.push({
      exactDate: parsedDate.toISOString().slice(0, 10),
      closed,
      calendarName: text(match[2]),
      interval: closed ? null : parseCalendarRange(match[1]),
    });
  }
  if (events.length < 2) throw new Error('Lerner building-hours content is missing');

  const regularByWeekday = new Map();
  for (const event of events) {
    if (event.closed || !/^regular hours$/i.test(event.calendarName)) continue;
    const weekday = weekdayOf(event.exactDate);
    const crossesMidnight = event.interval[1] <= event.interval[0];
    const interval = [event.interval[0], crossesMidnight ? '24:00' : event.interval[1]];
    const existing = regularByWeekday.get(weekday);
    if (existing && (existing[0] !== interval[0] || existing[1] !== interval[1])) {
      throw new Error('Lerner recurring schedule is inconsistent');
    }
    regularByWeekday.set(weekday, interval);
  }
  if (regularByWeekday.size !== 7) throw new Error('Lerner recurring schedule is incomplete');

  const baselineGroups = new Map();
  for (const [weekday, interval] of regularByWeekday) {
    const key = interval.join('-');
    if (!baselineGroups.has(key)) baselineGroups.set(key, { interval, weekdays: [] });
    baselineGroups.get(key).weekdays.push(weekday);
  }
  const baseline = [...baselineGroups.values()].map(({ interval, weekdays }, index) => evidence({
    sourceId: 'lerner', targetId: 'lerner', type: 'open-access',
    weekdays: weekdays.sort((left, right) => left - right), intervals: [interval], suffix: `baseline-${index}`,
  }));

  const exceptions = [];
  for (const event of events) {
    if (!event.closed && /^regular hours$/i.test(event.calendarName)) continue;
    const crossesMidnight = !event.closed && event.interval[1] <= event.interval[0];
    exceptions.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access', exactDate: event.exactDate,
      intervals: event.closed ? [] : [[event.interval[0], crossesMidnight ? '24:00' : event.interval[1]]],
      status: event.closed ? 'Closed' : null, reason: event.calendarName, suffix: `exception-${event.exactDate}` }));
    if (crossesMidnight && event.interval[1] !== '00:00') {
      const spillDate = nextDate(event.exactDate);
      exceptions.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access', exactDate: spillDate,
        intervals: [['00:00', event.interval[1]]], reason: `${event.calendarName} (from prior day)`,
        suffix: `embedded-calendar-spill-${spillDate}` }));
    }
  }
  return [...baseline, ...exceptions];
}

export function parseLernerSource({ homeHtml, calendarHtml, calendarText, calendarUrl }) {
  const $ = load(homeHtml);
  const content = text($('main').text() || $.root().text());
  if (!/Building Hours/i.test(content) || !/Lerner Hall/i.test(content)) {
    return parseLernerEmbeddedCalendarPage(content);
  }
  const hasCalendar = Boolean(calendarUrl);
  let sameOriginEvents = false;
  let embeddedGoogleCalendar = false;
  if (hasCalendar) {
    const officialCalendar = new URL(calendarUrl, STUDENT_SERVICES_SOURCE_URLS.lerner);
    sameOriginEvents = officialCalendar.origin === new URL(STUDENT_SERVICES_SOURCE_URLS.lerner).origin
      && officialCalendar.pathname === '/events';
    embeddedGoogleCalendar = officialCalendar.hostname === 'calendar.google.com'
      && officialCalendar.pathname === '/calendar/embed'
      && officialCalendar.searchParams.get('title') === 'Lerner Hall Operating Hours'
      && officialCalendar.searchParams.getAll('src').length >= 1;
    if (!sameOriginEvents && !embeddedGoogleCalendar) throw new Error('Lerner calendar provenance is invalid');
  }
  const baseline = [];
  for (const match of content.matchAll(/((?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:\s*[-&]\s*(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?)[\s:]+(\d{1,2}(?::\d{2})?\s*[AP]M\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*[AP]M)/gi)) {
    const rangeText = match[2];
    const rangeMatch = text(rangeText).match(/(\d{1,2}(?::\d{2})?\s*(?:[AP]\.?\s*M\.?)?)\s*(?:[-–—]|\bto\b)\s*(\d{1,2}(?::\d{2})?\s*[AP]\.?\s*M\.?)/i);
    if (!rangeMatch) throw new Error(`invalid Lerner baseline range: ${rangeText}`);
    const closingMeridiem = rangeMatch[2].match(/([AP])\.?\s*M\.?/i)?.[0];
    const openingText = /[AP]\.?\s*M\.?/i.test(rangeMatch[1]) ? rangeMatch[1] : `${rangeMatch[1]} ${closingMeridiem}`;
    const open = parseClock(openingText);
    const close = parseClock(rangeMatch[2], true);
    const crossesMidnight = close !== '24:00' && close <= open;
    baseline.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access',
      weekdays: dayIndexes(match[1]), intervals: [[open, crossesMidnight ? '24:00' : close]], suffix: `baseline-${baseline.length}` }));
  }
  if (baseline.length !== 2) throw new Error('Lerner recurring schedule is incomplete');
  const exceptions = [];
  if (!hasCalendar) {
    return baseline;
  }
  if (sameOriginEvents) {
    const calendar$ = load(calendarHtml || '<main></main>');
    calendar$('.hours-event').each((_index, event) => {
      const exactDate = calendar$(event).attr('data-start-date');
      const title = text(calendar$(event).find('h2').first().text());
      const rangeText = text(calendar$(event).find('p').first().text());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(exactDate || '') || !rangeText) return;
      exceptions.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access', exactDate,
        intervals: /closed/i.test(rangeText) ? [] : [parseRange(rangeText)],
        status: /closed/i.test(rangeText) ? 'Closed' : null, reason: title || null, suffix: `exception-${exactDate}` }));
    });
  } else {
    const monthPattern = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
    const eventPattern = new RegExp(`All day,\\s*(Closed|\\d{1,2}(?::\\d{2})?\\s*[AP]M\\s*[-–—]\\s*\\d{1,2}(?::\\d{2})?\\s*[AP]M),\\s*Calendar:\\s*([^,]+),\\s*No location,\\s*(${monthPattern}\\s+\\d{1,2},\\s+\\d{4})`, 'gi');
    for (const match of String(calendarText || '').matchAll(eventPattern)) {
      const parsedDate = new Date(`${match[3]} 12:00:00 UTC`);
      if (Number.isNaN(parsedDate.getTime())) continue;
      const exactDate = parsedDate.toISOString().slice(0, 10);
      const closed = /^closed$/i.test(match[1]);
      const calendarName = text(match[2]);
      const interval = closed ? null : parseCalendarRange(match[1]);
      const crossesMidnight = interval && interval[1] <= interval[0];
      exceptions.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access', exactDate,
        intervals: closed ? [] : [[interval[0], crossesMidnight ? '24:00' : interval[1]]],
        status: closed ? 'Closed' : null, reason: calendarName, suffix: `embedded-calendar-${exactDate}` }));
      if (crossesMidnight && interval[1] !== '00:00') {
        const spillDate = nextDate(exactDate);
        exceptions.push(evidence({ sourceId: 'lerner', targetId: 'lerner', type: 'open-access', exactDate: spillDate,
          intervals: [['00:00', interval[1]]], reason: `${calendarName} (from prior day)`,
          suffix: `embedded-calendar-spill-${spillDate}` }));
      }
    }
    if (exceptions.length < 14) throw new Error('Lerner embedded calendar schedule is incomplete');
  }
  return [...baseline, ...exceptions];
}

export function parseMailSource(html, { now = new Date() } = {}) {
  const $ = load(html);
  const section = $('[data-location="student-mail-center"]');
  if (!section.length) return parseRawMailSource($, { now });
  if (!section.length || !/Wien Hall, Lower Level/i.test(text(section.find('h2').text()))) {
    throw new Error('Student Mail Center section is missing');
  }
  const records = [];
  section.children().each((_index, child) => {
    if (child.tagName === 'h3') return;
    const heading = $(child).prevAll('h3').first();
    if (!heading.length) return;
    const line = text($(child).text());
    const match = line.match(/^(.+?):\s*(CLOSED|.+)$/i);
    if (!match || !/(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)/.test(match[1])) return;
    const weekdays = dayIndexes(match[1]);
    const closed = /^closed$/i.test(match[2]);
    records.push(evidence({ sourceId: 'mail', targetId: 'mail-center', type: 'office-hours',
      effectiveStart: heading.attr('data-start'), effectiveEnd: heading.attr('data-end'), weekdays,
      intervals: closed ? [] : [parseRange(match[2])], status: closed ? 'Closed' : null,
      reason: text(heading.text()),
      suffix: `${heading.attr('data-start')}-${weekdays.join('')}` }));
  });
  section.find('[data-exact-date]').each((_index, closure) => {
    const exactDate = $(closure).attr('data-exact-date');
    records.push(evidence({ sourceId: 'mail', targetId: 'mail-center', type: 'office-hours', exactDate,
      intervals: [], status: 'Closed', reason: text($(closure).text()), suffix: `closure-${exactDate}` }));
  });
  if (records.length < 8) throw new Error('Student Mail Center schedules are incomplete');
  return records;
}

function capturedRange(content, pattern, label) {
  const match = content.match(pattern);
  if (!match?.[1]) throw new Error(`Student Life live range is missing: ${label}`);
  return [parseRange(match[1])];
}

// Each live visit, the page shows only the current and upcoming periods — past ones
// ("Summer Hours", "Check-In Week", "Fall Rush"...) drop off, and the period names
// themselves rotate every semester ("Regular Fall Hours" becomes "Regular Spring
// Hours", "Winter Break Hours" replaces "Summer Hours", and so on). Rather than
// matching each season's literal wording, every <h3> period heading under the
// "Student Mail Center" <h2> is read structurally: its weekday lines (however many
// <p> tags or <br> breaks they are split across) are parsed the same way regardless
// of the period's name, and its effective date range is read from whichever dated
// phrase the heading uses ("Beginning <date>", "<date> - <date>", "(through m/d)"),
// chained so one period's end meets the next period's start.
const TIME_RANGE_TEXT = '\\d{1,2}(?::\\d{2})?\\s*(?:[AP]\\.?\\s*M\\.?)?\\s*(?:[-–—]|\\bto\\b)\\s*\\d{1,2}(?::\\d{2})?\\s*[AP]\\.?\\s*M\\.?';
const MAIL_PERIOD_LINE = new RegExp(`(${WEEKDAY_ALT}(?:\\s*(?:,\\s*(?:and\\s+)?|&|-|–|—|\\band\\b)\\s*${WEEKDAY_ALT})*)\\s*:\\s*(CLOSED|${TIME_RANGE_TEXT})`, 'gi');

function parseRawMailSource($, { now = new Date() } = {}) {
  const content = text($('#main-article').text() || $('main').text());
  const mailHeading = $('h2').filter((_index, el) => /Student Mail Center/i.test(text($(el).text()))).first();
  if (!mailHeading.length || !/Wien Hall, Lower Level/i.test(text(mailHeading.text()))) {
    throw new Error('Student Mail Center live schedule signature is missing');
  }
  const periods = [];
  let current = null;
  mailHeading.nextUntil('h2').each((_index, el) => {
    if (el.tagName === 'h3') {
      current = { label: text($(el).text()), pieces: [] };
      periods.push(current);
    } else if (el.tagName === 'p' && current) {
      current.pieces.push(text($(el).text()));
    }
  });
  if (!periods.length) throw new Error('Student Mail Center live schedule signature is missing');

  const initialYear = now.getUTCFullYear();
  let year = initialYear;
  let lastMonth = null;
  const yearFor = month => {
    if (lastMonth !== null && month < lastMonth) year += 1;
    lastMonth = month;
    return year;
  };
  const isoDateFor = (monthName, day) => {
    const month = MONTHS[monthName.toLowerCase()];
    if (!month) return null;
    return `${yearFor(month)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  const resolved = periods.map(({ label, pieces }) => {
    const reason = text(label.replace(/\s*[:(].*$/, ''));
    const beginMatch = label.match(/\(Beginning\s+([A-Za-z]+)\s+(\d{1,2})\)/i);
    const rangeMatch = label.match(/:\s*([A-Za-z]+)\s+(\d{1,2})\s*[-–—]\s*(?:([A-Za-z]+)\s+)?(\d{1,2})\s*$/i);
    const throughMatch = label.match(/\(through\s+(\d{1,2})\/(\d{1,2})\)/i);
    let startIso = null;
    let endIso = null;
    if (beginMatch) {
      startIso = isoDateFor(beginMatch[1], Number(beginMatch[2]));
    } else if (rangeMatch) {
      startIso = isoDateFor(rangeMatch[1], Number(rangeMatch[2]));
      endIso = isoDateFor(rangeMatch[3] || rangeMatch[1], Number(rangeMatch[4]));
    } else if (throughMatch) {
      const month = Number(throughMatch[1]);
      endIso = `${yearFor(month)}-${String(month).padStart(2, '0')}-${String(Number(throughMatch[2])).padStart(2, '0')}`;
    }
    return { reason, startIso, endIso, text: pieces.join(' ') };
  });
  resolved.forEach((period, index) => {
    if (!period.startIso) {
      period.startIso = index > 0 ? nextDate(resolved[index - 1].endIso) : `${initialYear}-01-01`;
    }
  });
  resolved.forEach((period, index) => {
    if (!period.endIso) {
      const next = resolved[index + 1];
      period.endIso = next ? previousDate(next.startIso) : `${period.startIso.slice(0, 4)}-12-31`;
    }
  });

  const records = [];
  for (const period of resolved) {
    const covered = new Set();
    for (const match of period.text.matchAll(MAIL_PERIOD_LINE)) {
      const weekdays = dayIndexes(match[1]);
      const closed = /^closed$/i.test(match[2]);
      weekdays.forEach(day => covered.add(day));
      records.push(evidence({ sourceId: 'mail', targetId: 'mail-center', type: 'office-hours',
        effectiveStart: period.startIso, effectiveEnd: period.endIso, weekdays,
        intervals: closed ? [] : [parseRange(match[2])], status: closed ? 'Closed' : null,
        reason: period.reason, suffix: `${period.startIso}-${weekdays.join('')}` }));
    }
    // Absence is asserted, not assumed: a period that doesn't account for every
    // weekday (open or explicitly CLOSED) fails loudly rather than leaving the
    // missing days silently unverified.
    if (covered.size !== 7) throw new Error(`Student Life live closure is missing: ${period.reason}`);
  }
  // "Holiday Closings" names the University holidays the package center observes but
  // gives no dates, so each listed holiday is resolved to its calendar date for the
  // current and following year. Until 2026-11-02 the Election Day closure was invisible
  // and the card showed regular hours; before the list existed Labor Day was asserted
  // by hand, which stays as the fallback so an older page shape still closes that day.
  const holidayClosures = parseMailHolidayClosures(content, now);
  if (holidayClosures.length) records.push(...holidayClosures);
  else {
    records.push(evidence({ sourceId: 'mail', targetId: 'mail-center', type: 'office-hours', exactDate: '2026-09-07',
      intervals: [], status: 'Closed', reason: 'Closed for Labor Day', suffix: 'closure-2026-09-07' }));
  }
  return records;
}

function nthWeekdayOfMonth(year, month, weekday, n) {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return new Date(Date.UTC(year, month, 1 + offset + (n - 1) * 7));
}

function lastWeekdayOfMonth(year, month, weekday) {
  const last = new Date(Date.UTC(year, month + 1, 0));
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return new Date(Date.UTC(year, month, last.getUTCDate() - offset));
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

// Columbia Mail names holidays, never dates. Only holidays with an unambiguous rule are
// resolved; an unrecognized line is ignored rather than guessed.
export const MAIL_HOLIDAY_RULES = Object.freeze([
  { pattern: /^New Year'?s Day$/i, label: "New Year's Day", date: year => new Date(Date.UTC(year, 0, 1)) },
  { pattern: /^Martin Luther King,? (?:Jr\.?|Junior) Day$/i, label: 'Martin Luther King, Jr. Day', date: year => nthWeekdayOfMonth(year, 0, 1, 3) },
  { pattern: /^Memorial Day$/i, label: 'Memorial Day', date: year => lastWeekdayOfMonth(year, 4, 1) },
  { pattern: /^Juneteenth$/i, label: 'Juneteenth', date: year => new Date(Date.UTC(year, 5, 19)) },
  { pattern: /^Independence Day$/i, label: 'Independence Day', date: year => new Date(Date.UTC(year, 6, 4)) },
  { pattern: /^Labor Day$/i, label: 'Labor Day', date: year => nthWeekdayOfMonth(year, 8, 1, 1) },
  // The Tuesday after the first Monday of November.
  { pattern: /^Election Day$/i, label: 'Election Day', date: year => new Date(nthWeekdayOfMonth(year, 10, 1, 1).getTime() + 86_400_000) },
  { pattern: /^Thanksgiving(?: Day)?$/i, label: 'Thanksgiving Day', date: year => nthWeekdayOfMonth(year, 10, 4, 4) },
  { pattern: /^(?:The )?day after Thanksgiving$/i, label: 'The day after Thanksgiving', date: year => new Date(nthWeekdayOfMonth(year, 10, 4, 4).getTime() + 86_400_000) },
  { pattern: /^Christmas Eve$/i, label: 'Christmas Eve', date: year => new Date(Date.UTC(year, 11, 24)) },
  { pattern: /^Christmas Day$/i, label: 'Christmas Day', date: year => new Date(Date.UTC(year, 11, 25)) },
  { pattern: /^New Year'?s Eve$/i, label: "New Year's Eve", date: year => new Date(Date.UTC(year, 11, 31)) },
]);

export function parseMailHolidayClosures(content, now = new Date()) {
  const start = content.search(/Holiday Closings/i);
  if (start < 0) return [];
  const section = content.slice(start, start + 1_500);
  if (!/closed in observance of the following University holidays/i.test(section)) return [];
  const listText = section.slice(section.search(/holidays\s*:/i)).replace(/^holidays\s*:/i, '');
  const year = now.getUTCFullYear();
  const records = [];
  const seen = new Set();
  for (const rule of MAIL_HOLIDAY_RULES) {
    const linePattern = new RegExp(rule.pattern.source.replace(/^\^|\$$/g, ''), 'i');
    if (!linePattern.test(listText)) continue;
    for (const candidateYear of [year, year + 1]) {
      const exactDate = isoDate(rule.date(candidateYear));
      if (seen.has(exactDate)) continue;
      seen.add(exactDate);
      records.push(evidence({ sourceId: 'mail', targetId: 'mail-center', type: 'office-hours', exactDate,
        intervals: [], status: 'Closed', reason: `Closed for ${rule.label}`, suffix: `closure-${exactDate}` }));
    }
  }
  return records;
}

const WEEKDAY_LIST = new RegExp(`^${WEEKDAY_ALT}(?:\\s*(?:,|&|-|–|—|and)\\s*${WEEKDAY_ALT})*$`, 'i');
// A comma may be followed by "and" (Oxford comma): "Monday, Tuesday, Thursday, and Friday".
const WEEKDAY_LINE = new RegExp(`^(${WEEKDAY_ALT}(?:\\s*(?:,\\s*(?:and\\s+)?|&|-|–|—|\\band\\b)\\s*${WEEKDAY_ALT})*)\\s*:?\\s*(.+)$`, 'i');
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];

function classifyDrupalLabels(labels, fallback) {
  const dropIn = labels.find(label => /drop-in/i.test(label.text));
  if (dropIn) return /virtual/i.test(dropIn.text) ? 'virtual-only' : 'walk-in';
  if (labels.some(label => label.strong && /^virtual\b/i.test(label.text.trim()))) return 'virtual-only';
  if (labels.some(label => /appointment/i.test(label.text))) return 'appointment-only';
  if (labels.some(label => /after\s*hours|24\/7/i.test(label.text))) return 'phone-support';
  return fallback;
}

function drupalLabel(node) {
  const strong = node.find('strong').first();
  return strong.length ? { text: text(strong.text()), strong: true } : { text: text(node.text()), strong: false };
}

function drupalDlPairs($, dl) {
  const dts = $(dl).children('dt').toArray();
  const dds = $(dl).children('dd').toArray();
  return dts.map((dt, index) => ({ dt: $(dt), dd: $(dds[index]) })).filter(pair => pair.dd.length);
}

function drupalDdLines(dd) {
  const items = dd.find('li');
  if (items.length) {
    const lines = [];
    for (let index = 0; index < items.length; index += 1) lines.push({ text: text(items.eq(index).text()), header: false });
    return lines.filter(line => line.text);
  }
  const html = dd.html() || '';
  return html.split(/<br\s*\/?\s*>/i).map(fragment => {
    const strongMatch = fragment.match(/^\s*<strong>([\s\S]+)<\/strong>\s*$/i);
    const value = text(load(`<div>${fragment}</div>`)('div').text());
    const header = Boolean(strongMatch) && !/\d/.test(value) && !WEEKDAY_LINE.test(value);
    return { text: value, header };
  }).filter(line => line.text);
}

/* Weekday label written directly in a dd ahead of a list of ranges, e.g.
   Immunization's "Monday - Friday: <ul><li>10 a.m. - 12 p.m</li><li>2 - 4 p.m.</li></ul>". */
function drupalListWeekdays(dd) {
  if (!dd.find('li').length) return null;
  const clone = dd.clone();
  clone.find('ul, ol').remove();
  const label = text(clone.text()).replace(/:$/, '').trim();
  if (!label || !WEEKDAY_LIST.test(label)) return null;
  try { return dayIndexes(label); } catch { return null; }
}

function drupalWeekdayRange(line) {
  const match = line.match(WEEKDAY_LINE);
  if (!match) return null;
  let weekdays;
  try { weekdays = dayIndexes(match[1]); } catch { return null; }
  if (/^closed\b/i.test(match[2])) return { weekdays, closed: true };
  try { return { weekdays, interval: parseRange(match[2]) }; } catch { return null; }
}

function drupalRecordsFromDl($, dl, targetId, defaultType, headingLabel = null) {
  const pairs = drupalDlPairs($, dl);
  const hoursIndex = pairs.findIndex(pair => /^hours$/i.test(text(pair.dt.text())));
  if (hoursIndex < 0) return [];
  // Several drop-in programmes share a weekday with different hours (CAPS lists five), and
  // the resolver treats same-type records with different intervals as ambiguous unless
  // they carry distinct reasons — so label each list by its programme, else by its heading.
  const labels = pairs.filter((_pair, index) => index !== hoursIndex)
    .map(pair => ({ ...drupalLabel(pair.dd), text: drupalLabel(pair.dd).text.replace(/:$/, '').trim() }))
    .filter(label => label.text && !WEEKDAY_LIST.test(label.text));
  const afterHoursLabel = labels.find(label => /after\s*hours/i.test(label.text));
  const programme = labels.find(label => label.strong && label !== afterHoursLabel);
  const reason = programme?.text || afterHoursLabel?.text || headingLabel || null;
  const contextLabels = pairs.filter((_pair, index) => index !== hoursIndex)
    .flatMap(pair => [drupalLabel(pair.dt), drupalLabel(pair.dd)]);
  let subType = classifyDrupalLabels(contextLabels, defaultType);
  const lines = drupalDdLines(pairs[hoursIndex].dd);
  const results = [];
  let sawWeekdayLine = false;
  const listWeekdays = drupalListWeekdays(pairs[hoursIndex].dd);
  if (listWeekdays && lines.length && !lines.some(line => WEEKDAY_LINE.test(line.text))) {
    // One record per list so the resolver sees a single multi-interval availability
    // instead of two same-reason records it would reject as ambiguous.
    results.push({ weekdays: listWeekdays, intervals: lines.map(line => parseRange(line.text)), type: subType });
    sawWeekdayLine = true;
    lines.length = 0;
  }
  for (const line of lines) {
    if (/available 24\/7/i.test(line.text)) {
      results.push({ weekdays: ALL_WEEK, interval: ['00:00', '24:00'], type: 'phone-support' });
      sawWeekdayLine = true;
      continue;
    }
    if (line.header) { subType = classifyDrupalLabels([{ text: line.text, strong: true }], subType); continue; }
    const parsed = drupalWeekdayRange(line.text);
    if (!parsed) continue;
    sawWeekdayLine = true;
    results.push(parsed.closed
      ? { weekdays: parsed.weekdays, closed: true, type: subType }
      : { weekdays: parsed.weekdays, interval: parsed.interval, type: subType });
  }
  if (!sawWeekdayLine && hoursIndex > 0) {
    const label = drupalLabel(pairs[hoursIndex - 1].dd).text.replace(/:$/, '').trim();
    const afterHours = /after\s*hours/i.test(label);
    const weekdays = afterHours ? ALL_WEEK : (WEEKDAY_LIST.test(label) ? dayIndexes(label) : null);
    if (weekdays) {
      const type = afterHours ? 'phone-support' : subType;
      for (const line of lines) {
        if (/available 24\/7/i.test(line.text)) { results.push({ weekdays: ALL_WEEK, interval: ['00:00', '24:00'], type: 'phone-support' }); continue; }
        if (/^closed$/i.test(line.text)) { results.push({ weekdays, closed: true, type }); continue; }
        try { results.push({ weekdays, interval: parseRange(line.text), type }); } catch { /* not a range line */ }
      }
    }
  }
  return results.map((record, index) => evidence({ sourceId: 'health', targetId, type: record.type,
    weekdays: record.weekdays, intervals: record.closed ? [] : (record.intervals || [record.interval]),
    status: record.closed ? 'Closed' : null, reason,
    suffix: `${targetId}-${record.type}-${record.weekdays.join('')}-${index}` }));
}

function parseDrupalTableHealthSource($) {
  // The live page carries visually-hidden chrome headings ("Main navigation expanded",
  // "You are here:") ahead of the content, so find the schedule heading rather than
  // trusting document order.
  const heading = $('h2').filter((_index, el) => /Operating Hours/i.test(text($(el).text())));
  if (!heading.length) throw new Error('Health live schedule signature is missing');
  const sections = [
    ['alice-health', /^Alice! Health Promotion$/i, 'office-hours'],
    ['caps', /^Counseling and Psychological Services$/i, 'office-hours'],
    ['disability', /^Disability Services$/i, 'appointment-only'],
    ['medical', /^Medical Services$/i, 'office-hours'],
    ['svr', /^Sexual Violence Response$/i, 'office-hours'],
    ['student-insurance', /^Student Insurance Office$/i, 'appointment-only'],
    ['immunization', /^Immunization Compliance Office$/i, 'virtual-only'],
  ];
  const records = [];
  for (const [targetId, headingPattern, defaultType] of sections) {
    const heading3 = $('h3').filter((_index, el) => headingPattern.test(text($(el).text()))).first();
    if (!heading3.length) throw new Error(`Health service section is missing: ${targetId}`);
    const section = heading3.closest('.paragraph--type--cu-page-slice');
    const nodes = section.find('h4, .table-def-list dl').toArray();
    if (!nodes.some(node => node.tagName === 'dl')) throw new Error(`Health service has no parseable availability: ${targetId}`);
    const before = records.length;
    let headingLabel = null;
    for (const node of nodes) {
      if (node.tagName === 'h4') { headingLabel = text($(node).text()) || null; continue; }
      records.push(...drupalRecordsFromDl($, node, targetId, defaultType, headingLabel));
    }
    if (records.length === before) throw new Error(`Health service has no parseable availability: ${targetId}`);
  }
  return records;
}

export function parseHealthSource(html) {
  const $ = load(html);
  return applyHealthAlerts($, parseHealthSchedule($));
}

function parseHealthSchedule($) {
  if ($('.table-def-list').length) return parseDrupalTableHealthSource($);
  if (!$('[data-service]').length) return parseRawHealthSource($);
  const records = [];
  for (const targetId of ['alice-health', 'caps', 'disability', 'medical', 'svr', 'student-insurance', 'immunization']) {
    const section = $(`[data-service="${targetId}"]`);
    if (!section.length) throw new Error(`Health service section is missing: ${targetId}`);
    if ((targetId === 'disability' || targetId === 'svr') && !/Morningside/i.test(text(section.text()))) {
      throw new Error(`Health service lacks Morningside evidence: ${targetId}`);
    }
    section.find('[data-access]').each((_index, container) => {
      records.push(...schedulesFromContainer($, container, { sourceId: 'health', targetId }));
    });
    if (!records.some(record => record.targetId === targetId)) {
      throw new Error(`Health service has no parseable availability: ${targetId}`);
    }
  }
  return records;
}

function rawHealthAvailability(segment, { targetId, type, weekdays, pattern, reason, start, end, suffix }) {
  return evidence({ sourceId: 'health', targetId, type, weekdays,
    intervals: capturedRange(segment, pattern, suffix || reason), reason,
    effectiveStart: start, effectiveEnd: end, suffix });
}

function parseRawHealthSource($) {
  const content = text($('#main-article').text() || $('main').text());
  if (!/(?:Summer|Fall|Winter|Spring) 20\d{2} Operating Hours/i.test(content)) throw new Error('Health live schedule signature is missing');
  const clock = '\\d{1,2}(?::\\d{2})?\\s*(?:[ap]\\.?\\s*m\\.?)?';
  const fullRange = `(${clock}\\s*(?:[-–—]|to)\\s*\\d{1,2}(?::\\d{2})?\\s*[ap]\\.?\\s*m\\.?)`;
  const rangePattern = (prefix) => new RegExp(`${prefix}\\s*:?\\s*${fullRange}`, 'i');
  const weekdayHoursPrefix = weekdayExpression => `(?:Hours\\s+)?${weekdayExpression}\\s*:?(?:\\s+Hours)?`;
  const lastIndex = pattern => [...content.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))].at(-1)?.index ?? -1;
  const nextIndex = (pattern, from) => {
    const relative = content.slice(from).search(pattern);
    return relative < 0 ? -1 : from + relative;
  };
  const aliceStart = lastIndex(/Alice! Health Promotion/i);
  const capsStart = nextIndex(/Counseling and Psychological Services/i, aliceStart + 1);
  const disabilityStart = nextIndex(/Disability Services/i, capsStart + 1);
  const medicalStart = nextIndex(/Medical Services/i, disabilityStart + 1);
  const svrStart = nextIndex(/Sexual Violence Response/i, medicalStart + 1);
  const insuranceStart = nextIndex(/Student (?:Health )?Insurance Office/i, svrStart + 1);
  const immunizationStart = nextIndex(/Immunization Compliance Office/i, insuranceStart + 1);
  if ([aliceStart, capsStart, disabilityStart, medicalStart, svrStart, insuranceStart, immunizationStart].some(index => index < 0)) {
    throw new Error('Health service live section is missing');
  }
  const alice = content.slice(aliceStart, capsStart);
  const caps = content.slice(capsStart, disabilityStart);
  const disability = content.slice(disabilityStart, medicalStart);
  const medical = content.slice(medicalStart, svrStart);
  const svr = content.slice(svrStart, insuranceStart);
  const insurance = content.slice(insuranceStart, immunizationStart);
  const immunization = content.slice(immunizationStart);
  for (const [name, segment, signature] of [
    ['Alice!', alice, /John Jay Hall \(Floor 3\)/i], ['CAPS', caps, /Lerner Hall, 8th Floor/i],
    ['Disability', disability, /Morningside[\s\S]*Wien Hall, Suite 108A/i], ['Medical', medical, /John Jay Hall[\s\S]{0,80}(?:Floor 4|4th Floor)/i],
    ['SVR', svr, /Morningside[\s\S]*Lerner Hall, Suite 700/i], ['Insurance', insurance, /John Jay Hall \(Floor 3\)/i],
    ['Immunization', immunization, /Virtual appointments/i],
  ]) if (!signature.test(segment)) throw new Error(`Health ${name} live identity is missing`);

  const capsFall = /Starting August 17, 2026/i.test(caps)
    ? caps.slice(caps.search(/Starting August 17, 2026/i))
    : caps;
  // Alice! publishes either one Monday–Friday range (summer) or a Monday–Thursday
  // range plus a separate Friday range (fall). Take whichever shape is present.
  const aliceOffice = rangePattern('Monday\\s*[-–—]\\s*Friday').test(alice)
    ? [rawHealthAvailability(alice, { targetId: 'alice-health', type: 'office-hours', weekdays: [1, 2, 3, 4, 5], pattern: rangePattern('Monday\\s*[-–—]\\s*Friday'), reason: 'Office Hours', suffix: 'office-hours' })]
    : [
      rawHealthAvailability(alice, { targetId: 'alice-health', type: 'office-hours', weekdays: [1, 2, 3, 4], pattern: rangePattern('Monday\\s*[-–—]\\s*Thursday'), reason: 'Office Hours', suffix: 'office-weekdays' }),
      rawHealthAvailability(alice, { targetId: 'alice-health', type: 'office-hours', weekdays: [5], pattern: rangePattern('Friday'), reason: 'Office Hours', suffix: 'office-friday' }),
    ];
  const records = [
    ...aliceOffice,
    rawHealthAvailability(alice, { targetId: 'alice-health', type: 'virtual-only', weekdays: [1, 2, 4, 5], pattern: rangePattern('Monday, Tuesday, Thursday, Friday'), reason: 'Sexual & Reproductive Health Drop-In', suffix: 'virtual-drop-in' }),
    rawHealthAvailability(capsFall, { targetId: 'caps', type: 'office-hours', weekdays: [1, 2, 3, 4], pattern: rangePattern(weekdayHoursPrefix('Monday\\s*[-–—]\\s*Thursday')), reason: 'Main Office', start: '2026-08-17', suffix: 'main-office-weekdays' }),
    rawHealthAvailability(capsFall, { targetId: 'caps', type: 'office-hours', weekdays: [5], pattern: rangePattern(weekdayHoursPrefix('Friday')), reason: 'Main Office', start: '2026-08-17', suffix: 'main-office-friday' }),
    evidence({ sourceId: 'health', targetId: 'caps', type: 'phone-support', weekdays: [0, 1, 2, 3, 4, 5, 6], intervals: [['00:00', '24:00']], reason: 'After Hours', suffix: 'phone-support' }),
    rawHealthAvailability(caps.slice(caps.search(/Urgent Mental Health Concerns/i)), { targetId: 'caps', type: 'walk-in', weekdays: [1, 2, 3, 4], pattern: rangePattern('Monday\\s*[-–—]\\s*Thursday'), reason: 'Urgent Mental Health Concerns Drop-In', start: '2026-09-08', suffix: 'urgent-drop-in' }),
    rawHealthAvailability(disability, { targetId: 'disability', type: 'appointment-only', weekdays: [1, 2, 3, 4, 5], pattern: rangePattern('Monday\\s*[-–—]\\s*Friday'), reason: 'Virtual and in person by appointment only', suffix: 'appointments' }),
    rawHealthAvailability(disability.slice(disability.search(/Virtual Drop-In/i)), { targetId: 'disability', type: 'virtual-only', weekdays: [1], pattern: rangePattern('Monday'), reason: 'Virtual Drop-In', suffix: 'virtual-monday' }),
    rawHealthAvailability(disability.slice(disability.search(/Virtual Drop-In/i)), { targetId: 'disability', type: 'virtual-only', weekdays: [3], pattern: rangePattern('Wednesday'), reason: 'Virtual Drop-In', suffix: 'virtual-wednesday' }),
    rawHealthAvailability(disability.slice(disability.search(/Virtual Drop-In/i)), { targetId: 'disability', type: 'virtual-only', weekdays: [4], pattern: rangePattern('Thursday'), reason: 'Virtual Drop-In', suffix: 'virtual-thursday' }),
    rawHealthAvailability(disability.slice(disability.search(/Virtual Drop-In/i)), { targetId: 'disability', type: 'virtual-only', weekdays: [5], pattern: rangePattern('Friday'), reason: 'Virtual Drop-In', suffix: 'virtual-friday' }),
    rawHealthAvailability(medical, { targetId: 'medical', type: 'office-hours', weekdays: [1, 2, 3, 4], pattern: rangePattern(weekdayHoursPrefix('Monday\\s*[-–—]\\s*Thursday')), reason: 'Office Hours', suffix: 'office-weekdays' }),
    rawHealthAvailability(medical, { targetId: 'medical', type: 'office-hours', weekdays: [5], pattern: rangePattern(weekdayHoursPrefix('Friday')), reason: 'Office Hours', suffix: 'office-friday' }),
    evidence({ sourceId: 'health', targetId: 'medical', type: 'phone-support', weekdays: [0, 1, 2, 3, 4, 5, 6], intervals: [['00:00', '24:00']], reason: 'Afterhours & Urgent Medical Concerns', suffix: 'phone-support' }),
    rawHealthAvailability(svr, { targetId: 'svr', type: 'appointment-only', weekdays: [1, 2, 3, 4, 5], pattern: rangePattern('Office Hours[\\s\\S]*?Monday\\s*[-–—]\\s*Friday'), reason: 'Appointments', suffix: 'appointments' }),
    rawHealthAvailability(svr, { targetId: 'svr', type: 'walk-in', weekdays: [1, 2, 4, 5], pattern: rangePattern('Drop-in Hours[\\s\\S]*?Monday, Tuesday, Thursday, Friday'), reason: 'Drop-In Hours', suffix: 'drop-in' }),
    evidence({ sourceId: 'health', targetId: 'svr', type: 'phone-support', weekdays: [0, 1, 2, 3, 4, 5, 6], intervals: [['00:00', '24:00']], reason: 'After hours', suffix: 'phone-support' }),
    rawHealthAvailability(insurance, { targetId: 'student-insurance', type: 'appointment-only', weekdays: [1, 2, 3, 4, 5], pattern: rangePattern('Appointments[\\s\\S]*?Hours[\\s\\S]*?Monday\\s*[-–—]\\s*Friday'), reason: 'Appointments', suffix: 'appointments' }),
    rawHealthAvailability(insurance.slice(insurance.search(/Drop-ins/i)), { targetId: 'student-insurance', type: 'walk-in', weekdays: [1], pattern: rangePattern('Monday'), reason: 'Drop-ins', suffix: 'drop-in-monday' }),
    rawHealthAvailability(insurance.slice(insurance.search(/Drop-ins/i)), { targetId: 'student-insurance', type: 'walk-in', weekdays: [2], pattern: rangePattern('Tuesday'), reason: 'Drop-ins', suffix: 'drop-in-tuesday' }),
    rawHealthAvailability(insurance.slice(insurance.search(/Drop-ins/i)), { targetId: 'student-insurance', type: 'walk-in', weekdays: [4], pattern: rangePattern('Thursday'), reason: 'Drop-ins', suffix: 'drop-in-thursday' }),
    rawHealthAvailability(insurance.slice(insurance.search(/Drop-ins/i)), { targetId: 'student-insurance', type: 'walk-in', weekdays: [5], pattern: rangePattern('Friday'), reason: 'Drop-ins', suffix: 'drop-in-friday' }),
    rawHealthAvailability(immunization, { targetId: 'immunization', type: 'virtual-only', weekdays: [1, 2, 3, 4, 5], pattern: rangePattern('Monday\\s*[-–—]\\s*Friday'), reason: 'Virtual appointments', suffix: 'virtual-appointments' }),
  ];
  return records;
}

export function parseBookstoreSource(value, { now = new Date() } = {}) {
  if (typeof value === 'string' && !/^\s*[{[]/.test(value)) return parseBookstoreVisibleText(value, now);
  const data = typeof value === 'string' ? JSON.parse(value) : value;
  if (!data || data.store?.name !== 'Columbia University Bookstore' || data.store?.storeId !== '45552') {
    throw new Error('Bookstore store identity is ambiguous');
  }
  const records = [];
  for (const [day, valueText] of Object.entries(data.hours || {})) {
    if (DAY_INDEX[day] === undefined) throw new Error(`unknown Bookstore weekday: ${day}`);
    records.push(evidence({ sourceId: 'bookstore', targetId: 'bookstore', type: 'office-hours',
      weekdays: [DAY_INDEX[day]], intervals: /^closed$/i.test(valueText) ? [] : [parseRange(valueText)],
      status: /^closed$/i.test(valueText) ? 'Closed' : null, suffix: `weekday-${DAY_INDEX[day]}` }));
  }
  if (records.length !== 7) throw new Error('Bookstore schedule must contain seven weekdays');
  return records;
}

function parseBookstoreVisibleText(value, now = new Date()) {
  const content = text(value);
  if (!/Columbia University in the City of New York[\s\S]*2922 Broadway[\s\S]*Lerner Hall\s*\|\s*Lower Level[\s\S]*STORE HOURS/i.test(content)) {
    throw new Error('Bookstore store identity is ambiguous');
  }
  const dayNames = [['Sun', 0], ['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6]];
  const rows = dayNames.map(([day, weekday]) => {
    const match = content.match(new RegExp(`\\b${day}\\s*:\\s*(Closed|\\d{1,2}(?::\\d{2})?\\s*[ap]m\\s*[-–—]\\s*\\d{1,2}(?::\\d{2})?\\s*[ap]m)(\\s*\\*(?=\\s|$))?`, 'i'));
    if (!match) throw new Error(`Bookstore visible hours are incomplete: ${day}`);
    const closed = /^closed$/i.test(match[1]);
    return { weekday, value: closed ? 'closed' : parseRange(match[1]).join('-'), closed,
      intervals: closed ? [] : [parseRange(match[1])], starred: Boolean(match[2]) };
  });
  // Holiday weeks mark the changed days with "*" and a footnote ("*Thanksgiving Break").
  // Those values are this week's only: read as weekly they closed every Thursday for two
  // weeks. They become dated records for this Sunday-to-Saturday week; the weekday's
  // regular value is taken from the unstarred days of the same kind (weekdays or weekend)
  // when they agree, and is otherwise left unasserted rather than guessed.
  const footnote = content.match(/\*\s*([A-Za-z][A-Za-z ]{2,40}?)(?=\s+(?:Visit|EMAIL|$))/)?.[1]?.trim() || 'Holiday hours';
  const today = new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now)}T12:00:00Z`);
  const sunday = new Date(today);
  sunday.setUTCDate(today.getUTCDate() - today.getUTCDay());
  const dateOf = weekday => {
    const date = new Date(sunday);
    date.setUTCDate(sunday.getUTCDate() + weekday);
    return date.toISOString().slice(0, 10);
  };
  const regularFor = row => {
    const group = row.weekday === 0 || row.weekday === 6 ? [0, 6] : [1, 2, 3, 4, 5];
    const values = new Set(rows.filter(other => group.includes(other.weekday) && !other.starred).map(other => other.value));
    if (values.size !== 1) return null;
    return rows.find(other => group.includes(other.weekday) && !other.starred);
  };
  const records = [];
  for (const row of rows) {
    if (!row.starred) {
      records.push(evidence({ sourceId: 'bookstore', targetId: 'bookstore', type: 'office-hours', weekdays: [row.weekday],
        intervals: row.intervals, status: row.closed ? 'Closed' : null, suffix: `visible-weekday-${row.weekday}` }));
      continue;
    }
    const exactDate = dateOf(row.weekday);
    records.push(evidence({ sourceId: 'bookstore', targetId: 'bookstore', type: 'office-hours', exactDate,
      intervals: row.intervals, status: row.closed ? 'Closed' : null, reason: footnote, suffix: `visible-${exactDate}` }));
    const regular = regularFor(row);
    if (regular) {
      records.push(evidence({ sourceId: 'bookstore', targetId: 'bookstore', type: 'office-hours', weekdays: [row.weekday],
        intervals: regular.intervals.map(interval => [...interval]), status: regular.closed ? 'Closed' : null,
        suffix: `visible-weekday-${row.weekday}` }));
    }
  }
  return records;
}

/* Columbia Health posts dated exceptions in an "⚠ Alert ⚠" list above the weekly tables:
 *   Wednesday, November 25: Adjusted hours; all departments close at 2 p.m. ET
 *   Wednesday, November 26-Thursday, November 27: ... all departments at Columbia Health are closed.
 *   Monday, November 23 - Wednesday, November 25: All Alice! Health Promotion services are by appointment only.
 * Until 2026-11-22 the list was ignored, so Thanksgiving showed regular hours. The dates are
 * trusted over the weekday names (the page wrote "Wednesday, November 26" for a Thursday), and
 * the year comes from the "<Term> 20xx Operating Hours" heading. A line that talks about
 * hours but matches no known shape fails the source, so the last good snapshot is kept and
 * the autofix path sees it, rather than serving regular hours on a changed day. */
const MONTHS = Object.freeze({
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
});
const HEALTH_TARGETS = Object.freeze(['alice-health', 'caps', 'disability', 'medical', 'svr', 'student-insurance', 'immunization']);
const HEALTH_SERVICE_NAMES = Object.freeze([
  [/Alice!?\s*Health Promotion/i, 'alice-health'],
  [/Counseling and Psychological Services|\bCPS\b|\bCAPS\b/i, 'caps'],
  [/Disability Services/i, 'disability'],
  [/Medical Services/i, 'medical'],
  [/Sexual Violence Response|\bSVR\b/i, 'svr'],
  [/Student (?:Health )?Insurance/i, 'student-insurance'],
  [/Immunization Compliance/i, 'immunization'],
]);

function alertDates(label, year) {
  const found = [...label.matchAll(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\b/g)]
    .map(match => ({ month: MONTHS[match[1].toLowerCase()], day: Number(match[2]) }))
    .filter(item => item.month && item.day >= 1 && item.day <= 31);
  if (!found.length || found.length > 2) return null;
  const iso = ({ month, day }) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const start = iso(found[0]);
  const end = iso(found.at(-1));
  if (end < start) return null;
  const dates = [];
  for (let date = start; date <= end; date = nextDate(date)) {
    dates.push(date);
    if (dates.length > 31) return null;
  }
  return dates;
}

function healthAlertLines($) {
  const headings = $('h2, h3, h4').filter((_index, el) => /\bAlerts?\b/i.test(text($(el).text()))).toArray();
  return headings.flatMap(heading => $(heading).nextAll('ul').first().find('li').toArray()).map(item => ({
    label: text($(item).find('strong').first().text()).replace(/:\s*$/, ''),
    body: text($(item).text()),
  }));
}

export function parseHealthAlerts($, year) {
  const modifiers = new Map(); // date -> { closed, closeAt, appointmentOnly: Set, unavailable: Map<targetId, [start, end][]> }
  const modifier = date => {
    if (!modifiers.has(date)) {
      modifiers.set(date, { closed: false, closeAt: null, appointmentOnly: new Set(), unavailable: new Map(), locationClosed: new Map() });
    }
    return modifiers.get(date);
  };
  for (const { label, body } of healthAlertLines($)) {
    const dates = label ? alertDates(label, year) : null;
    const rest = label ? body.slice(body.indexOf(label) + label.length) : body;
    const closeAt = rest.match(/(?:all departments|Columbia Health)[^.;]*?\bclose[sd]?\s+at\s+(\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)/i);
    const closed = /(?:all departments|Columbia Health)[^.]*\b(?:are|is|will be)\s+closed\b/i.test(rest);
    const appointment = rest.match(/(?:All\s+)?(.+?)\s+services\s+are\s+by\s+appointment\s+only/i);
    const unavailable = rest.match(/(.+?)\s+is\s+unavailable\s+(\d{1,2}(?::\d{2})?\s*(?:[ap]\.?\s*m\.?)?\s*[-–—]\s*\d{1,2}(?::\d{2})?\s*[ap]\.?\s*m\.?)/i);
    const locationClosed = rest.match(/(.+?)\s+(\S+)\s+location\s+is\s+closed\b/i);
    // An undated line ("SVR at CUIMC is temporarily closed") cannot be placed on a day and
    // concerns locations LionHour does not list; it is left to the reader on the official page.
    if (!dates) continue;
    if (closed) for (const date of dates) modifier(date).closed = true;
    else if (closeAt) {
      const time = parseClock(closeAt[1]);
      for (const date of dates) {
        const current = modifier(date).closeAt;
        modifier(date).closeAt = current && current < time ? current : time;
      }
    } else if (appointment) {
      const target = HEALTH_SERVICE_NAMES.find(([pattern]) => pattern.test(appointment[1]))?.[1];
      if (!target) throw new Error(`Health alert names an unknown service: ${body}`);
      for (const date of dates) modifier(date).appointmentOnly.add(target);
    } else if (unavailable) {
      const target = HEALTH_SERVICE_NAMES.find(([pattern]) => pattern.test(unavailable[1]))?.[1];
      if (!target) throw new Error(`Health alert names an unknown service: ${body}`);
      const window = parseRange(unavailable[2]);
      for (const date of dates) {
        const entry = modifier(date).unavailable;
        if (!entry.has(target)) entry.set(target, []);
        entry.get(target).push(window);
      }
    } else if (locationClosed) {
      const target = HEALTH_SERVICE_NAMES.find(([pattern]) => pattern.test(locationClosed[1]))?.[1];
      if (!target) throw new Error(`Health alert names an unknown service: ${body}`);
      const location = locationClosed[2].toLowerCase();
      for (const date of dates) {
        const entry = modifier(date).locationClosed;
        if (!entry.has(target)) entry.set(target, new Set());
        entry.get(target).add(location);
      }
    } else if (/\b(?:close[sd]?|open|hours)\b/i.test(rest)) {
      throw new Error(`Health alert is not understood: ${body}`);
    }
  }
  return modifiers;
}

function subtractInterval([open, close], [windowStart, windowEnd]) {
  if (windowEnd <= open || windowStart >= close) return [[open, close]];
  const pieces = [];
  if (windowStart > open) pieces.push([open, windowStart]);
  if (windowEnd < close) pieces.push([windowEnd, close]);
  return pieces;
}

function weekdayOf(date) {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

function appliesOn(record, date) {
  if (record.exactDate) return record.exactDate === date;
  return record.effectiveStart <= date && date <= record.effectiveEnd && record.weekdays.includes(weekdayOf(date));
}

function applyHealthAlerts($, records) {
  const heading = text($('h2').filter((_index, el) => /Operating Hours/i.test(text($(el).text()))).first().text())
    || text($('main, #main-article').first().text()).match(/(?:Summer|Fall|Winter|Spring) 20\d{2} Operating Hours/i)?.[0] || '';
  const year = Number(heading.match(/\b(20\d{2})\b/)?.[1]);
  if (!year) return records;
  const modifiers = parseHealthAlerts($, year);
  if (!modifiers.size) return records;
  const extra = [];
  for (const [date, change] of [...modifiers.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    for (const targetId of HEALTH_TARGETS) {
      const base = records.filter(record => record.targetId === targetId && appliesOn(record, date));
      const closedLocations = change.locationClosed.get(targetId);
      const touched = change.closed || change.closeAt || change.appointmentOnly.has(targetId)
        || change.unavailable.has(targetId) || Boolean(closedLocations);
      if (!base.length || !touched) continue;
      const day = [];
      const closedTypes = new Set();
      for (const record of base) {
        const copy = { ...record, intervals: record.intervals.map(interval => [...interval]), exactDate: date,
          weekdays: [], evidenceRef: `${record.evidenceRef}:alert-${date}` };
        // 24/7 phone lines are not part of "departments are closed"; the page keeps listing them.
        if (record.type === 'phone-support') { day.push(copy); continue; }
        if (closedLocations && record.reason && closedLocations.has(record.reason.toLowerCase())) {
          day.push({ ...copy, intervals: [], status: 'Closed', reason: 'Location closed' });
          continue;
        }
        if (change.closed) {
          if (closedTypes.has(record.type)) continue;
          closedTypes.add(record.type);
          day.push({ ...copy, intervals: [], status: 'Closed', reason: 'Closed for University Holiday',
            evidenceRef: `health:${targetId}:alert-${date}-${record.type}` });
          continue;
        }
        if (change.appointmentOnly.has(targetId) && record.type === 'walk-in') continue;
        if (change.closeAt) {
          copy.intervals = copy.intervals
            .filter(([open]) => open < change.closeAt)
            .map(([open, close]) => [open, close < change.closeAt ? close : change.closeAt]);
          if (!copy.intervals.length) {
            if (closedTypes.has(record.type)) continue;
            closedTypes.add(record.type);
            day.push({ ...copy, status: 'Closed', reason: 'Closed early', evidenceRef: `health:${targetId}:alert-${date}-${record.type}` });
            continue;
          }
        }
        if (change.unavailable.has(targetId)) {
          copy.intervals = change.unavailable.get(targetId)
            .reduce((intervals, window) => intervals.flatMap(interval => subtractInterval(interval, window)), copy.intervals);
          if (!copy.intervals.length) {
            if (closedTypes.has(record.type)) continue;
            closedTypes.add(record.type);
            day.push({ ...copy, status: 'Closed', reason: 'Unavailable', evidenceRef: `health:${targetId}:alert-${date}-${record.type}` });
            continue;
          }
        }
        day.push(copy);
      }
      // An exact-date record replaces the whole weekly schedule for that day, so nothing is
      // emitted unless the day still says something; an empty day stays "no evidence".
      if (day.length) extra.push(...day);
    }
  }
  return [...records, ...extra];
}
