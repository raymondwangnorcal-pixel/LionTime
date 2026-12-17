import * as cheerio from 'cheerio';

const TARGET_PATTERNS = Object.freeze([
  [/dodge fitness/i, 'dodge'],
  [/uris pool/i, 'uris-pool'],
  [/blue gym/i, 'blue-gym'],
  [/levien gym/i, 'levien-gymnasium'],
  [/functional fitness studio/i, 'functional-fitness-studio'],
  [/aerobics room 4/i, 'aerobics-room-4'],
  [/squash courts?/i, 'squash-courts'],
  [/fitness center|physical well-being/i, 'barnard-fitness'],
]);
/**
 * `calendarNames` lists every name Columbia has published the calendar under. The name is
 * the last guard that the embed really is this venue's calendar, so an event under any
 * other name still rejects the whole payload — but a rename on Columbia's side must not.
 * On 2026-09-14 "University Hall (Blue) Gym" became "University Hall (Blue) Gym Open
 * Recreation" and Blue Gym sat on "Hours need verification" for a day and a half with
 * every scrape green; the hours audit is what caught it.
 */
const ACTIVITY_CALENDARS = Object.freeze({
  'blue-gym': Object.freeze({
    calendarNames: ['University Hall (Blue) Gym Open Recreation', 'University Hall (Blue) Gym'],
    title: 'Blue Gym',
    suppliesDodgeFallback: true,
  }),
  'levien-gymnasium': Object.freeze({ calendarNames: ['Levien Gymnasium Open Recreation'], title: null, suppliesDodgeFallback: false }),
  'aerobics-room-4': Object.freeze({ calendarNames: ['Aerobics Room 4 Open Recreation'], title: 'Aerobics Room 4 Open Recreation', suppliesDodgeFallback: false }),
  'functional-fitness-studio': Object.freeze({ calendarNames: ['Functional Fitness Studio Open Recreation'], title: 'Functional Fitness Studio Open Recreation', suppliesDodgeFallback: false }),
});

const WEEKDAY_NUMBERS = Object.freeze({
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
});
const WEEKDAYS = Object.keys(WEEKDAY_NUMBERS);
const MONTH_NUMBERS = Object.freeze({
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
});
const TIME_RANGE_EXPRESSION = String.raw`(1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)\s*[-–]\s*(1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)`;
const WEEKDAY_NAME_GROUP = String.raw`(sunday|monday|tuesday|wednesday|thursday|friday|saturday)`;
const SEASONAL_HEADING_EXPRESSION = /\b(?:spring|summer|fall|winter)\s+(?:(?:semester|session)\s+)?(20\d{2})\b/i;
const SEMESTER_SCHEDULE_EXPRESSION = new RegExp(
  String.raw`Dodge Fitness Center\b[^.]{0,160}\b(?:academic\s+)?(?:semester|session)\s+schedule\s+from\s+`
  + WEEKDAY_NAME_GROUP + String.raw`,\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s+(?:through|to|until)\s+`
  + WEEKDAY_NAME_GROUP + String.raw`,\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?`,
  'i',
);
const BARNARD_LIVE_SCHEDULE_START = '2026-09-08';
const BARNARD_STALE_HEADING_NOTE = "Barnard's seasonal heading may be outdated.";

export function parseColumbiaHours(html, { generated } = {}) {
  const $ = cheerio.load(html);
  const seasonalHeading = $('h2').filter((_, element) => /facility hours/i.test($(element).text())).first();
  if (!seasonalHeading.length) return [];

  const schedule = seasonalHeading.closest('.paragraph--type--cu-page-slice, section, .paragraph, div');
  const effectiveRange = seasonalDateRange($, seasonalHeading, schedule)
    || seasonalSemesterDateRange($, seasonalHeading)
    || seasonalTransitionDateRange($, seasonalHeading, generated);
  const seasonalClaims = [
    ...seasonalHeading.nextAll('p').map((_, element) => $(element).text()).get(),
    ...schedule.find('p').map((_, element) => $(element).text()).get(),
  ].join(' ');
  if (!effectiveRange && /\beffective\b/i.test(seasonalClaims)) return [];
  const evidence = [];

  schedule.find('h2, h3, h4').each((_, heading) => {
    const targetId = targetIdForColumbiaScheduleHeading($(heading).text());
    const section = $(heading).closest('.paragraph--type--table, .paragraph--type--cu-tabbed-content-tab, section, .paragraph');
    const weeklyIntervals = weeklyIntervalsFromTable($, section);
    if (!targetId || !hasIntervals(weeklyIntervals)) return;
    if (!effectiveRange) {
      evidence.push(unavailableEvidence({
        targetId,
        sourceId: 'columbiaHours',
        priority: 5,
        unavailableStatus: 'Hours need verification',
        availabilityType: availabilityTypeFor(section.text(), targetId),
      }));
      return;
    }
    evidence.push(createEvidence({
      targetId,
      sourceId: 'columbiaHours',
      priority: 3,
      effectiveRange,
      weeklyIntervals,
      availabilityType: availabilityTypeFor(section.text(), targetId),
    }));
  });

  if (seasonalLabel(seasonalHeading.text())) {
    const activitySection = $('h2').filter((_, element) => /open recreation and activity spaces/i.test($(element).text()))
      .first().closest('section, .paragraph');
    activitySection.find('section, .paragraph--type--cu-tabbed-content-tab').each((_, sectionElement) => {
      const sectionElementQuery = $(sectionElement);
      const targetId = targetIdFor(sectionElementQuery.find('h2, h3').first().text());
      if (!targetId || evidence.some(item => item.targetId === targetId)) return;
      const hasCalendar = sectionElementQuery.find('iframe[src*="calendar.google.com"]').length > 0;
      const bookingOnly = targetId === 'squash-courts' && /booking portal|reservations?/i.test(sectionElementQuery.text());
      if (!hasCalendar && !bookingOnly) return;
      evidence.push(unavailableEvidence({
        targetId,
        sourceId: 'columbiaHours',
        priority: 5,
        unavailableStatus: bookingOnly ? 'Separate hours not published' : 'Hours need verification',
        availabilityType: hasCalendar ? 'open-recreation' : null,
      }));
    });
  }

  evidence.push(...maintenanceEvidence($, seasonalHeading));

  return evidence;
}

export function parseActivityCalendar(payload, { generated } = {}) {
  const definition = ACTIVITY_CALENDARS[payload?.targetId];
  if (!definition || !isOfficialActivityCalendar(payload?.calendarUrl, definition) || !validGeneratedDate(generated)) return [];
  if (!Array.isArray(payload.weeks) || payload.weeks.length < 1 || payload.weeks.length > 3
    || payload.weeks.some(week => typeof week !== 'string' || week.length > 500_000)) return [];

  const windowStart = easternDate(generated);
  const windowEnd = addDays(windowStart, 13);
  const eventsByDate = new Map();
  for (const text of payload.weeks) {
    for (const event of calendarEvents(text)) {
      if (!definition.calendarNames.includes(event.calendarName)) return [];
      if (event.date < windowStart || event.date > windowEnd) continue;
      const key = `${event.date}:${event.interval.join('-')}:${event.title.toLowerCase()}`;
      const events = eventsByDate.get(event.date) || new Map();
      events.set(key, event);
      eventsByDate.set(event.date, events);
    }
  }

  const evidence = [];
  for (const [date, eventMap] of [...eventsByDate.entries()].sort(([left], [right]) => left.localeCompare(right))) {
    const events = [...eventMap.values()];
    const blueIntervals = mergeIntervals(events
      .filter(event => /\bopen\s+rec(?:reation)?\b/i.test(event.title))
      .map(event => event.interval));
    if (blueIntervals.length) {
      evidence.push(createEvidence({
        targetId: payload.targetId,
        sourceId: 'columbiaHours',
        priority: 2,
        effectiveRange: { start: date, end: date },
        dateIntervals: blueIntervals,
        availabilityType: 'open-recreation',
      }));
      if (definition.suppliesDodgeFallback) {
        const eventIntervals = events.map(event => event.interval);
        const envelope = [[
          eventIntervals.map(interval => interval[0]).sort()[0],
          eventIntervals.map(interval => interval[1]).sort().at(-1),
        ]];
        evidence.push(createEvidence({
          targetId: 'dodge',
          sourceId: 'columbiaHours',
          priority: 4,
          effectiveRange: { start: date, end: date },
          dateIntervals: envelope,
          availabilityType: 'facility-hours',
        }));
      }
      continue;
    }
    const closures = events.filter(event => /\bclosed\b|\bclosure\b/i.test(event.title));
    if (!closures.length) continue;
    evidence.push(createEvidence({
      targetId: payload.targetId,
      sourceId: 'columbiaHours',
      priority: 2,
      effectiveRange: { start: date, end: date },
      dateIntervals: [],
      status: closures.some(event => /maintenance/i.test(event.title)) ? 'Closed for maintenance' : 'Closed',
      availabilityType: 'open-recreation',
    }));
  }
  return evidence;
}

export const parseBlueGymCalendar = parseActivityCalendar;

export function parseColumbiaModifications(html) {
  const $ = cheerio.load(html);
  const article = $('article').filter((_, element) => /modified hours\s*&\s*closures/i.test($(element).find('h1').first().text())).first();
  if (!article.length) return [];
  const evidence = [];
  const handledKnownNotices = new Set();

  article.find('h2').each((_, dateHeading) => {
    const effectiveDate = parseSingleDate($(dateHeading).text());
    if (!effectiveDate) return;

    const notices = $(dateHeading).nextUntil('h2').filter('h3, h4').add($(dateHeading).nextUntil('h2').find('h3, h4'));
    notices.each((_, noticeHeading) => {
      const targetId = targetIdFor($(noticeHeading).text());
      const paragraphs = $(noticeHeading).nextUntil('h2, h3, h4').filter('p').add($(noticeHeading).nextUntil('h2, h3, h4').find('p'))
        .map((_, paragraph) => boundedText($(paragraph).text())).get().filter(Boolean);
      const status = statusForModification(paragraphs);
      if (!targetId || !status) return;

      const dateIntervals = dateIntervalsForModification(paragraphs);
      if (!dateIntervals) return;
      handledKnownNotices.add(noticeHeading);
      evidence.push(createEvidence({
        targetId,
        sourceId: 'columbiaModifications',
        priority: 1,
        effectiveRange: { start: effectiveDate, end: effectiveDate },
        dateIntervals,
        status,
        reason: paragraphs.find(paragraph => paragraph !== status && !timeRangeWithinText(paragraph)) || null,
        availabilityType: availabilityTypeFor(paragraphs.join(' '), targetId),
      }));
    });
  });

  article.find('h2').filter((_, heading) => /recurring area closures/i.test($(heading).text())).each((_, heading) => {
    const notices = $(heading).nextUntil('h2').filter('h3, h4').add($(heading).nextUntil('h2').find('h3, h4'));
    notices.each((_, notice) => {
      const noticeText = boundedText($(notice).text());
      const targetId = targetIdFor(noticeText);
      if (!targetId) return;
      const details = $(notice).nextUntil('h2, h3, h4').text();
      if (!/when\b.+\bin session/i.test(`${noticeText || ''} ${details}`)) return;
      handledKnownNotices.add(notice);
      evidence.push(unavailableEvidence({
        targetId,
        sourceId: 'columbiaModifications',
        priority: 1,
        unavailableStatus: 'Hours need verification',
        availabilityType: availabilityTypeFor(`${noticeText || ''} ${details}`, targetId),
      }));
    });
  });

  const hasUnhandledKnownNotice = article.find('h3, h4').toArray().some(notice => (
    targetIdFor($(notice).text()) && !handledKnownNotices.has(notice)
  ));
  if (hasUnhandledKnownNotice) return [];
  // Since late October 2026 the page also carries two bulleted lists that the heading
  // walk above never sees: pool closures for events (one `li` per dated window) and the
  // semester's whole-building closure dates. Either list that cannot be read in full
  // rejects the source, so a half-read list never publishes as "no modifications".
  const poolClosures = parsePoolClosureList($, article);
  const buildingClosures = parseDodgeClosedDatesList($, article);
  if (poolClosures === null || buildingClosures === null) return [];
  return [...evidence, ...poolClosures, ...buildingClosures];
}

const WEEKDAY_PREFIX = new RegExp(`^(${WEEKDAYS.join('|')}),?\\s+`, 'i');

/** "Friday, November 6, 2026:" → "2026-11-06", refusing a weekday that does not match the date. */
function parseWeekdayDate(value, { year = null } = {}) {
  const text = boundedText(value)?.replace(/\s*:\s*$/, '');
  if (!text) return null;
  const weekdayMatch = text.match(WEEKDAY_PREFIX);
  const remainder = weekdayMatch ? text.slice(weekdayMatch[0].length) : text;
  const dated = /\d{4}$/.test(remainder) ? remainder : (year ? `${remainder}, ${year}` : null);
  const date = dated ? parseSingleDate(dated) : null;
  if (!date) return null;
  if (weekdayMatch) {
    const expected = WEEKDAY_NUMBERS[weekdayMatch[1].toLowerCase()];
    if (new Date(`${date}T00:00:00Z`).getUTCDay() !== expected) return null;
  }
  return date;
}

function listItemsAfterHeading($, heading) {
  const list = $(heading).nextAll('ul, ol').first();
  if (!list.length) return null;
  const between = $(heading).nextUntil(list);
  if (between.toArray().some(node => $(node).is('h1, h2, h3, h4') || boundedText($(node).text()))) return null;
  return list.children('li').toArray();
}

function parsePoolClosureList($, article) {
  const headings = article.find('h2, h3').toArray().filter(heading => /^pool closures?\b/i.test(boundedText($(heading).text()) || ''));
  if (!headings.length) return [];
  if (headings.length > 1) return null;
  const items = listItemsAfterHeading($, headings[0]);
  if (!items || !items.length) return null;
  const evidence = [];
  for (const item of items) {
    const own = $(item).clone();
    const nested = own.children('ul, ol').remove();
    const label = boundedText(own.find('strong').first().text());
    const date = parseWeekdayDate(label);
    const summary = boundedText(own.text().replace(label || '', ''));
    const interval = summary ? timeRangeWithinText(summary) : null;
    if (!date || !interval) return null;
    const details = nested.find('li').toArray().map(detail => boundedText($(detail).text())?.replace(/[,;]\s*$/, '')).filter(Boolean);
    evidence.push(createEvidence({
      targetId: 'uris-pool',
      sourceId: 'columbiaModifications',
      priority: 1,
      effectiveRange: { start: date, end: date },
      dateIntervals: [interval],
      status: 'Closed for Athletics event',
      reason: details.length ? boundedText(details.join('; ')) : 'Pool closure',
      availabilityType: 'lap-swim',
    }));
  }
  return evidence;
}

function parseDodgeClosedDatesList($, article) {
  const headings = article.find('h2, h3, p').toArray().filter(heading => (
    /dodge will be closed on the following dates/i.test(boundedText($(heading).text()) || '')
  ));
  if (!headings.length) return [];
  if (headings.length > 1) return null;
  const headingText = boundedText($(headings[0]).text())?.replace(/\s*:\s*$/, '');
  const yearMatch = headingText.match(/\b(20\d{2})\b/);
  if (!yearMatch) return null;
  const semesterYear = Number(yearMatch[1]);
  const items = listItemsAfterHeading($, headings[0]);
  if (!items || !items.length) return null;
  const dates = new Set();
  for (const item of items) {
    const text = boundedText($(item).text());
    if (!text) return null;
    const rangeMatch = text.match(/^(.+?)\s+(?:through|to|-|–)\s+(.+)$/i);
    if (rangeMatch) {
      const start = parseWeekdayDate(rangeMatch[1], { year: semesterYear });
      const end = start && (parseWeekdayDate(rangeMatch[2], { year: semesterYear }) || parseWeekdayDate(rangeMatch[2], { year: semesterYear + 1 }));
      if (!start || !end || end < start) return null;
      for (let cursor = new Date(`${start}T00:00:00Z`); cursor.toISOString().slice(0, 10) <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
        dates.add(cursor.toISOString().slice(0, 10));
      }
      if (dates.size > 60) return null;
      continue;
    }
    const parts = text.split(/\s*(?:&|and)\s*/i);
    for (const part of parts) {
      const date = parseWeekdayDate(part, { year: semesterYear });
      if (!date) return null;
      dates.add(date);
    }
  }
  return [...dates].sort().map(date => createEvidence({
    targetId: 'dodge',
    sourceId: 'columbiaModifications',
    priority: 1,
    effectiveRange: { start: date, end: date },
    dateIntervals: [],
    status: 'Closed',
    reason: headingText,
    availabilityType: 'facility-hours',
  }));
}

export function isSafeEmptyColumbiaModificationsPage(html) {
  const $ = cheerio.load(html);
  const article = $('article').filter((_, element) => /modified hours\s*&\s*closures/i.test($(element).find('h1').first().text())).first();
  if (!article.length) return false;
  if (article.find('h3, h4').toArray().some(notice => targetIdFor($(notice).text()))) return false;
  const recognizedHeadings = article.find('h2').toArray().filter(heading => (
    Boolean(parseSingleDate($(heading).text())) || /recurring area closures/i.test($(heading).text())
  ));
  if (!recognizedHeadings.length) return false;
  let noticeCount = 0;
  for (const heading of recognizedHeadings) {
    const notices = $(heading).nextUntil('h2').filter('h3, h4').add($(heading).nextUntil('h2').find('h3, h4')).toArray();
    if (!notices.length) return false;
    noticeCount += notices.length;
    if (notices.some(notice => targetIdFor($(notice).text()))) return false;
  }
  return noticeCount > 0;
}

export function parseBarnardHours(html, { generated } = {}) {
  const $ = cheerio.load(html);
  const section = $('section[aria-label*="Barnard Fitness Center"]').first();
  if (!section.length) return [];
  const heading = section.find('h1, h2, h3, h4').first().text();

  if (/winter break hours/i.test(boundedText(heading) || '')) {
    return barnardWinterBreakEvidence($, section, generated);
  }

  const weeklyIntervals = {};
  let hasUnparsedWeekdayRow = false;
  section.find('strong').each((_, element) => {
    const label = $(element).text();
    if (!new RegExp(`\\b(?:${WEEKDAYS.join('|')})\\b`, 'i').test(label)) return;
    const days = weekdayNumbers(label);
    const timeText = boundedText($(element).get(0).next?.data?.replace(/^[\s\u00a0]*:[\s\u00a0]*/, ''));
    const intervals = parseBarnardTimeRanges(timeText);
    if (!days || !intervals) {
      hasUnparsedWeekdayRow = true;
      return;
    }
    for (const day of days) weeklyIntervals[day] = [...(weeklyIntervals[day] || []), ...intervals];
  });
  const accessRestrictions = barnardAccessRestrictions(section.text());
  if (
    hasUnparsedWeekdayRow
    || !Array.from({ length: 7 }, (_, day) => weeklyIntervals[day]?.length > 0).every(Boolean)
    || !accessRestrictions.length
  ) return [];

  if (!seasonalLabel(heading)) return [];
  const generatedDate = validGeneratedDate(generated) ? easternDate(generated) : null;
  if (!generatedDate || generatedDate < BARNARD_LIVE_SCHEDULE_START) {
    return [unavailableEvidence({
      targetId: 'barnard-fitness',
      sourceId: 'barnardFitness',
      priority: 3,
      unavailableStatus: 'Hours need verification',
      availabilityType: null,
      accessRestrictions,
    })];
  }

  const approvedStaleHeading = /\bsummer\s+2026\b/i.test(heading);
  if (!approvedStaleHeading && !barnardSeasonHeadingState(heading, generatedDate)) return [];

  const paragraphs = section.find('p').map((_, element) => $(element).text()).get();
  const effectiveCandidates = paragraphs.filter(value => /\beffective\b/i.test(value));
  if (effectiveCandidates.length > 1) return [];
  const effectiveRange = effectiveCandidates.length
    ? parseUnambiguousEffectiveRange(effectiveCandidates[0])
    : null;
  if (effectiveCandidates.length && !effectiveRange) return [];
  if (effectiveRange && (
    generatedDate < effectiveRange.start || generatedDate > effectiveRange.end
  )) {
    return [unavailableEvidence({
      targetId: 'barnard-fitness',
      sourceId: 'barnardFitness',
      priority: 3,
      unavailableStatus: 'Hours need verification',
      availabilityType: null,
      accessRestrictions,
    })];
  }

  const rollingEnd = addDays(generatedDate, 13);
  const liveEnd = effectiveRange && effectiveRange.end < rollingEnd ? effectiveRange.end : rollingEnd;
  const evidence = [createEvidence({
    targetId: 'barnard-fitness',
    sourceId: 'barnardFitness',
    priority: 3,
    effectiveRange: { start: generatedDate, end: liveEnd },
    weeklyIntervals,
    reason: approvedStaleHeading ? BARNARD_STALE_HEADING_NOTE : null,
    availabilityType: 'facility-hours',
    accessRestrictions,
  })];
  if (liveEnd < rollingEnd) {
    evidence.push(unavailableEvidence({
      targetId: 'barnard-fitness',
      sourceId: 'barnardFitness',
      priority: 3,
      effectiveRange: { start: addDays(liveEnd, 1), end: rollingEnd },
      unavailableStatus: 'Hours need verification',
      availabilityType: null,
      accessRestrictions,
    }));
  }
  return evidence;
}

/**
 * Barnard's "Winter Break Hours" notice replaces the regular weekly schedule with a run of
 * date-bounded overrides: a holiday-week range, a closure, a reopening date, then a bulleted
 * list (one `<li>` per window) read the same way parseDodgeClosedDatesList/parsePoolClosureList
 * already read Columbia's bulleted closure lists. Every date is anchored to a weekday named in
 * the prose (validated against the computed date) so the year is derived, never guessed; any
 * date or line that doesn't fit the expected shape rejects the whole notice.
 */
function barnardWinterBreakEvidence($, section, generated) {
  if (!validGeneratedDate(generated)) return [];
  const intro = boundedText(section.find('.f--description .field__item > div').first().text(), 1000);
  if (!intro) return [];

  const rangeMatch = intro.match(new RegExp(
    WEEKDAY_NAME_GROUP + String.raw`,\s*(\d{1,2})\/(\d{1,2})\s+through\s+` + WEEKDAY_NAME_GROUP
    + String.raw`,\s*(\d{1,2})\/(\d{1,2})\s+from\s+(` + TIME_RANGE_EXPRESSION + ')',
    'i',
  ));
  const closureMatch = intro.match(/\bclosed\b[^.]*?\bstarting\s+(\d{1,2})\/(\d{1,2})\b/i);
  const reopenMatch = intro.match(new RegExp(
    String.raw`\breopen\s+on\s+` + WEEKDAY_NAME_GROUP + String.raw`,\s+([A-Za-z]+)\s+(\d{1,2})\b`,
    'i',
  ));
  if (!rangeMatch || !closureMatch || !reopenMatch) return [];

  const baseYear = Number(easternDate(generated).slice(0, 4));
  const rangeStart = numericDate(baseYear, Number(rangeMatch[2]), Number(rangeMatch[3]));
  const rangeEnd = numericDate(baseYear, Number(rangeMatch[5]), Number(rangeMatch[6]));
  const rangeInterval = parseTimeRange(rangeMatch[7]);
  if (!rangeStart || !rangeEnd || rangeEnd < rangeStart || !rangeInterval) return [];
  if (weekdayForDate(rangeStart) !== rangeMatch[1].toLowerCase()) return [];
  if (weekdayForDate(rangeEnd) !== rangeMatch[4].toLowerCase()) return [];

  const closureStart = numericDate(baseYear, Number(closureMatch[1]), Number(closureMatch[2]));
  if (!closureStart || closureStart !== addDays(rangeEnd, 1)) return [];

  const reopenMonth = monthNumber(reopenMatch[2]);
  const reopenYear = reopenMonth && reopenMonth < Number(closureMatch[1]) ? baseYear + 1 : baseYear;
  const reopenDate = numericDate(reopenYear, reopenMonth, Number(reopenMatch[3]));
  if (!reopenDate || reopenDate <= closureStart || weekdayForDate(reopenDate) !== reopenMatch[1].toLowerCase()) return [];
  if (rangeLengthInDays(closureStart, reopenDate) > 60) return [];

  const evidence = [];
  for (let date = rangeStart; date <= rangeEnd; date = addDays(date, 1)) {
    evidence.push(createEvidence({
      targetId: 'barnard-fitness',
      sourceId: 'barnardFitness',
      priority: 2,
      effectiveRange: { start: date, end: date },
      dateIntervals: [rangeInterval],
      availabilityType: 'facility-hours',
      reason: 'Winter Break hours',
    }));
  }
  for (let date = closureStart; date < reopenDate; date = addDays(date, 1)) {
    evidence.push(createEvidence({
      targetId: 'barnard-fitness',
      sourceId: 'barnardFitness',
      priority: 2,
      effectiveRange: { start: date, end: date },
      dateIntervals: [],
      status: 'Closed',
      availabilityType: 'facility-hours',
      reason: 'Winter Break',
    }));
  }

  const items = section.find('ul li').toArray();
  const itemYear = Number(reopenDate.slice(0, 4));
  for (const item of items) {
    const own = $(item);
    const label = boundedText(own.find('strong').first().text());
    const labelMatch = label?.match(/^([A-Za-z]+)\s+(\d{1,2})(?:\s*[–-]\s*([A-Za-z]+)\s+(\d{1,2}))?:$/);
    if (!labelMatch) return [];
    const startMonth = monthNumber(labelMatch[1]);
    const endMonth = labelMatch[3] ? monthNumber(labelMatch[3]) : startMonth;
    const itemStart = numericDate(itemYear, startMonth, Number(labelMatch[2]));
    const itemEnd = numericDate(itemYear, endMonth, Number(labelMatch[4] || labelMatch[2]));
    if (!itemStart || !itemEnd || itemEnd < itemStart) return [];

    const rest = boundedText(own.text().replace(label || '', ''), 200);
    let itemIntervals = [];
    let itemStatus = null;
    let itemUnavailable = false;
    if (/^closed$/i.test(rest || '')) {
      itemStatus = 'Closed';
    } else if (/^reopening\b.*\bhours$/i.test(rest || '')) {
      itemUnavailable = true;
    } else {
      const interval = rest ? timeRangeWithinText(rest) : null;
      if (!interval) return [];
      itemIntervals = [interval];
    }

    for (let date = itemStart; date <= itemEnd; date = addDays(date, 1)) {
      evidence.push(itemUnavailable
        ? unavailableEvidence({
          targetId: 'barnard-fitness',
          sourceId: 'barnardFitness',
          priority: 2,
          effectiveRange: { start: date, end: date },
          unavailableStatus: 'Hours need verification',
          availabilityType: null,
        })
        : createEvidence({
          targetId: 'barnard-fitness',
          sourceId: 'barnardFitness',
          priority: 2,
          effectiveRange: { start: date, end: date },
          dateIntervals: itemIntervals,
          status: itemStatus,
          availabilityType: itemStatus ? null : 'facility-hours',
          reason: 'Winter Break hours',
        }));
    }
  }

  return evidence;
}

function createEvidence({
  targetId,
  sourceId,
  priority,
  effectiveRange = {},
  weeklyIntervals = null,
  dateIntervals = null,
  status = null,
  reason = null,
  availabilityType,
  accessRestrictions = [],
  unavailableStatus = null,
}) {
  return {
    targetId,
    sourceId,
    evidenceRef: `${sourceId}:${targetId}`,
    priority,
    effectiveStart: effectiveRange.start || null,
    effectiveEnd: effectiveRange.end || null,
    weeklyIntervals,
    dateIntervals,
    status,
    reason,
    availabilityType,
    accessRestrictions,
    sourceUpdatedAt: null,
    unavailableStatus,
  };
}

function unavailableEvidence(options) {
  return createEvidence({
    ...options,
    weeklyIntervals: null,
    dateIntervals: null,
  });
}

function seasonalLabel(value) {
  return SEASONAL_HEADING_EXPRESSION.test(boundedText(value) || '');
}

function seasonalHeadingYear(value) {
  const match = boundedText(value)?.match(SEASONAL_HEADING_EXPRESSION);
  return match ? Number(match[1]) : null;
}

function barnardSeasonHeadingState(value, generatedDate) {
  const match = boundedText(value)?.match(/\b(spring|summer|fall|winter)\s+(20\d{2})\b/i);
  if (!match || match[2] !== generatedDate.slice(0, 4)) return null;
  const season = match[1].toLowerCase();
  const month = Number(generatedDate.slice(5, 7));
  const accepted = month <= 2
    ? ['winter', 'spring']
    : month <= 4
      ? ['winter', 'spring']
      : month <= 8
        ? ['spring', 'summer']
        : month <= 11
          ? ['summer', 'fall']
          : ['fall', 'winter'];
  return accepted.includes(season);
}

function maintenanceEvidence($, seasonalHeading) {
  const yearMatch = boundedText(seasonalHeading.text())?.match(/\b(20\d{2})\b/);
  if (!yearMatch) return [];
  const year = Number(yearMatch[1]);
  const candidates = [...new Set($('p').map((_, paragraph) => boundedText($(paragraph).text(), 500)).get()
    .filter(text => /Dodge Fitness Center.+closed.+annual maintenance week/i.test(text || ''))
    .filter(text => /from\s+\d{1,2}\/\d{1,2}\s+through\s+\d{1,2}\/\d{1,2}/i.test(text || ''))
    .filter(text => /reopen\s+on\s+(?:Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),/i.test(text || '')))];
  if (candidates.length !== 1) return [];
  const text = candidates[0];
  const range = text.match(/from\s+(\d{1,2})\/(\d{1,2})\s+through\s+(\d{1,2})\/(\d{1,2})/i);
  const reopening = text.match(/reopen\s+on\s+(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),\s+([A-Za-z]+)\s+(\d{1,2})\s+at\s+(\d{1,2})(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)/i);
  if (!range || !reopening) return [];

  const start = numericDate(year, Number(range[1]), Number(range[2]));
  const rangeEnd = numericDate(year, Number(range[3]), Number(range[4]));
  const reopenMonth = monthNumber(reopening[2]);
  const reopenDate = numericDate(year, reopenMonth, Number(reopening[3]));
  const reopenTime = to24Hour(reopening[4], reopening[5], reopening[6]);
  if (!start || !rangeEnd || !reopenDate || rangeEnd !== reopenDate || start > reopenDate) return [];
  const span = rangeLengthInDays(start, reopenDate);
  if (span < 0 || span > 31 || weekdayForDate(reopenDate) !== reopening[1].toLowerCase()) return [];
  if (reopenTime <= '00:00' || reopenTime >= '24:00') return [];

  const evidence = [];
  for (let offset = 0; offset <= span; offset += 1) {
    const date = addDays(start, offset);
    evidence.push(createEvidence({
      targetId: 'dodge',
      sourceId: 'columbiaHours',
      priority: 1,
      effectiveRange: { start: date, end: date },
      dateIntervals: date === reopenDate ? [['00:00', reopenTime]] : [],
      status: 'Closed for maintenance',
      reason: 'Annual maintenance week',
      availabilityType: 'facility-hours',
    }));
  }
  return evidence;
}

function numericDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)
    || month < 1 || month > 12 || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

function addDays(value, count) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

function rangeLengthInDays(start, end) {
  return Math.round((new Date(`${end}T12:00:00Z`) - new Date(`${start}T12:00:00Z`)) / 86_400_000);
}

function weekdayForDate(value) {
  return WEEKDAYS[new Date(`${value}T12:00:00Z`).getUTCDay()];
}

function weeklyIntervalsFromTable($, section) {
  const weeklyIntervals = {};
  let previousDays = null;
  section.find('table tr').each((_, row) => {
    const cells = [];
    $(row).find('th, td').each((_, cell) => cells.push($(cell).text()));
    const dayCell = cells[0] || '';
    const days = isBlankCell(dayCell) ? previousDays : weekdayNumbers(dayCell);
    const interval = parseTimeRange(cells[1]);
    if (!days || !interval) {
      if (!isBlankCell(dayCell)) previousDays = null;
      return;
    }
    previousDays = days;
    for (const day of days) weeklyIntervals[day] = [...(weeklyIntervals[day] || []), interval];
  });
  return weeklyIntervals;
}

function targetIdFor(heading) {
  const text = boundedText(heading);
  return TARGET_PATTERNS.find(([pattern]) => pattern.test(text || ''))?.[1] || null;
}

function targetIdForColumbiaScheduleHeading(heading) {
  const boundedHeading = boundedText(heading);
  if (/^(?:summer|fall|spring|winter)\s+(?:(?:semester|session)\s+)?building hours$/i.test(boundedHeading || '')) {
    return 'dodge';
  }
  return targetIdFor(boundedHeading);
}

function seasonalDateRange($, seasonalHeading, schedule) {
  const labels = [
    ...seasonalHeading.nextAll('p').map((_, element) => $(element).text()).get(),
    ...schedule.find('p').map((_, element) => $(element).text()).get(),
  ];
  return labels.map(parseDateRange).find(Boolean) || null;
}

/**
 * Fall 2026 wording: the seasonal paragraph dropped the "effective <Month D, YYYY> through
 * <Month D, YYYY>" form that parseDateRange needs, for
 *
 *   "Dodge Fitness Center will operate on an academic semester schedule from
 *    Saturday, September 5 through Wednesday, December 23."
 *
 * — no year, and every date carries its weekday. Without a bounded range the parser
 * refuses to publish seasonal times (by design), which is what left Uris Pool reading
 * "Hours need verification" for the whole Fall term.
 *
 * The year comes from the seasonal heading ("Fall Semester 2026"), an end before the
 * start rolls into the next year (a winter term), and BOTH weekday names must agree with
 * the dates they imply — so a misparse fails closed instead of quietly widening the range.
 * The sentence lives outside the schedule container, so this scans the document like
 * seasonalTransitionDateRange does, and refuses anything but a single unambiguous match.
 */
function seasonalSemesterDateRange($, seasonalHeading) {
  const year = seasonalHeadingYear(seasonalHeading.text());
  if (!year) return null;
  const paragraphs = $('p').map((_, element) => boundedText($(element).text(), 500)).get().filter(Boolean);
  const matches = paragraphs
    .map(text => text.match(SEMESTER_SCHEDULE_EXPRESSION))
    .filter(Boolean);
  if (matches.length !== 1) return null;

  const [, startWeekday, startMonth, startDay, endWeekday, endMonth, endDay] = matches[0];
  const start = numericDate(year, monthNumber(startMonth), Number(startDay));
  if (!start) return null;
  const end = numericDate(year, monthNumber(endMonth), Number(endDay));
  const bounded = end && end >= start
    ? end
    : numericDate(year + 1, monthNumber(endMonth), Number(endDay));
  if (!bounded || bounded < start) return null;
  if (weekdayForDate(start) !== startWeekday.toLowerCase()) return null;
  if (weekdayForDate(bounded) !== endWeekday.toLowerCase()) return null;
  return { start, end: bounded };
}

function seasonalTransitionDateRange($, seasonalHeading, generated) {
  if (!validGeneratedDate(generated)) return null;
  const yearMatch = boundedText(seasonalHeading.text())?.match(/\bSummer\s+(20\d{2})\b/i);
  if (!yearMatch) return null;
  const year = Number(yearMatch[1]);
  const paragraphs = $('p').map((_, element) => boundedText($(element).text(), 500)).get().filter(Boolean);
  const currentMatches = paragraphs.map(text => text.match(
    /Dodge Fitness Center\b[^.]{0,160}\bSummer(?: session)? schedule\b[^.]{0,80}\bthrough\s+(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)\b/i,
  )).filter(Boolean);
  const nextMatches = paragraphs.map(text => text.match(
    /\bOn\s+(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),\s+([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th),?\s+we will resume Fall Semester operating hours\b/i,
  )).filter(Boolean);
  if (currentMatches.length !== 1 || nextMatches.length !== 1) return null;

  const current = currentMatches[0];
  const next = nextMatches[0];
  const end = numericDate(year, monthNumber(current[2]), Number(current[3]));
  const nextStart = numericDate(year, monthNumber(next[2]), Number(next[3]));
  const start = easternDate(generated);
  if (!end || !nextStart || addDays(end, 1) !== nextStart || start > end
    || start.slice(0, 4) !== String(year)
    || weekdayForDate(end) !== current[1].toLowerCase()
    || weekdayForDate(nextStart) !== next[1].toLowerCase()) return null;
  return { start, end };
}

function isOfficialActivityCalendar(value, definition) {
  try {
    const url = new URL(value);
    const titles = url.searchParams.getAll('title');
    const validTitle = definition.title === null
      ? titles.length === 0
      : titles.length === 1 && titles[0] === definition.title;
    return validTitle
      && url.protocol === 'https:'
      && url.hostname === 'calendar.google.com'
      && url.pathname === '/calendar/embed'
      && url.searchParams.getAll('src').length === 1
      && Boolean(url.searchParams.get('src'))
      && url.searchParams.getAll('ctz').length === 1
      && url.searchParams.get('ctz') === 'America/New_York';
  } catch {
    return false;
  }
}

function calendarEvents(text) {
  const events = [];
  const pattern = /(?:^|\n)\s*((?:1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:am|pm))\s+to\s+((?:1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:am|pm)),\s*([^,\n]+),\s*Calendar:\s*([^,\n]+),\s*(?:No location|[^,\n]*),\s*([A-Za-z]+\s+\d{1,2},\s+\d{4})\s*(?=\n|$)/gi;
  for (const match of text.matchAll(pattern)) {
    const date = parseSingleDate(match[5]);
    const interval = parseTimeRange(`${match[1]} - ${match[2]}`);
    const title = boundedText(match[3]);
    const calendarName = boundedText(match[4]);
    if (date && interval && title && calendarName) events.push({ date, interval, title, calendarName });
  }
  // Google labels an event that ends at midnight with both dates instead:
  // "November 10, 2026 at 11pm to November 11, 2026 at 12am, Open Recreation, Calendar: …,
  // No location," — note the trailing comma and no closing date. The same-day pattern
  // above never matches it, so until 2026-11-10 every late Blue Gym session was dropped.
  // Only a run into exactly 12am the next day is accepted, recorded as 24:00 on its start
  // date; any other multi-day span stays unparsed rather than guessed.
  const overnight = /(?:^|\n)\s*([A-Za-z]+\s+\d{1,2},\s+\d{4})\s+at\s+((?:1[0-2]|[1-9])(?::[0-5]\d)?\s*(?:am|pm))\s+to\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})\s+at\s+12(?::00)?\s*am,\s*([^,\n]+),\s*Calendar:\s*([^,\n]+),\s*(?:No location|[^,\n]*),?\s*(?=\n|$)/gi;
  for (const match of text.matchAll(overnight)) {
    const date = parseSingleDate(match[1]);
    const endDate = parseSingleDate(match[3]);
    const interval = parseTimeRange(`${match[2]} - 12am`);
    const title = boundedText(match[4]);
    const calendarName = boundedText(match[5]);
    if (date && endDate === addDays(date, 1) && interval && title && calendarName) {
      events.push({ date, interval, title, calendarName });
    }
  }
  return events;
}

function mergeIntervals(intervals) {
  const ordered = intervals.map(interval => [...interval]).sort(([left], [right]) => left.localeCompare(right));
  const merged = [];
  for (const interval of ordered) {
    const previous = merged.at(-1);
    if (previous && interval[0] <= previous[1]) previous[1] = previous[1] > interval[1] ? previous[1] : interval[1];
    else merged.push(interval);
  }
  return merged;
}

function validGeneratedDate(value) {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function easternDate(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function boundedText(value, limit = 200) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text || text.length > limit || /[<>\u0000-\u001f]/.test(text)) return null;
  return text;
}

function maintenanceStatus(text) {
  return /maintenance|construction|repair/i.test(text || '') ? 'Closed for maintenance' : null;
}

function statusForModification(paragraphs) {
  const text = paragraphs.join(' ');
  if (maintenanceStatus(text)) return 'Closed for maintenance';
  if (/closed for athletics event/i.test(text)) return 'Closed for Athletics event';
  if (/reservation required/i.test(text)) return 'Reservation required';
  return null;
}

function dateIntervalsForModification(paragraphs) {
  const temporalParagraphs = paragraphs.filter(hasTemporalCandidate);
  if (!temporalParagraphs.length) return [];
  const intervals = temporalParagraphs.map(timeRangeWithinText);
  if (intervals.length !== 1 || intervals.some(interval => !interval)) return null;
  return intervals;
}

function hasTemporalCandidate(value) {
  const text = boundedText(value);
  return Boolean(text && (
    /\b(?:from|between)\b[^.!?]{0,120}\b(?:to|until|through)\b/i.test(text)
    || /\b(?:a\.?m\.?|p\.?m\.?)\b/i.test(text)
    || /\b(?:noon|midnight)\b/i.test(text)
    || /\b\d{1,2}:\d{2}\b/.test(text)
    || /\b\d{1,2}(?::\d{2})?\s*[-–]\s*\d{1,2}(?::\d{2})?\b/.test(text)
  ));
}

function availabilityTypeFor(text, targetId) {
  if (/reservation required/i.test(text || '')) return 'reservation-required';
  if (/lap swim/i.test(text || '') || targetId === 'uris-pool') return 'lap-swim';
  if (/open recreation/i.test(text || '') || targetId.endsWith('gymnasium') || targetId === 'blue-gym') return 'open-recreation';
  return 'facility-hours';
}

function barnardAccessRestrictions(text) {
  const restrictions = [];
  if (/open to\s+Barnard students,?\s+faculty,?\s+and\s+staff/i.test(text || '')) {
    restrictions.push('Barnard students, faculty, and staff');
  }
  if (/barnard id required/i.test(text || '')) restrictions.push('Barnard ID required');
  return restrictions;
}

function isBlankCell(value) {
  return String(value || '').replace(/\u00a0/g, ' ').trim() === '';
}

function weekdayNumbers(value) {
  const text = boundedText(value)?.toLowerCase().replace(/&/g, 'and');
  if (!text) return null;
  const matches = [...text.matchAll(new RegExp(`\\b(${WEEKDAYS.join('|')})\\b`, 'g'))].map(match => match[1]);
  if (!matches.length) return null;
  if (matches.length === 1) return [WEEKDAY_NUMBERS[matches[0]]];
  if (/[-–]|through/.test(text)) {
    const start = WEEKDAYS.indexOf(matches[0]);
    const end = WEEKDAYS.indexOf(matches[1]);
    if (start > end) return null;
    return WEEKDAYS.slice(start, end + 1).map(day => WEEKDAY_NUMBERS[day]);
  }
  return [...new Set(matches.map(day => WEEKDAY_NUMBERS[day]))];
}

function parseTimeRange(value) {
  const text = boundedText(value);
  const match = text?.match(/^(1[0-2]|[1-9])(?::([0-5]\d))?\s*(?:a\.?m\.?|p\.?m\.?)\s*[-–]\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)$/i);
  if (!match) return null;

  const startMeridiem = text.match(/^(?:1[0-2]|[1-9])(?::[0-5]\d)?\s*(a\.?m\.?|p\.?m\.?)/i)?.[1];
  const interval = [to24Hour(match[1], match[2], startMeridiem), to24Hour(match[3], match[4], match[5])];
  // A closing time written as "12 AM" is the end of that day, which the schema spells
  // 24:00 (lib/recreation-hours-schema.js CLOSE_TIME). Fall 2026 is the first Columbia
  // schedule to close at midnight — Dodge does so Sunday through Thursday — and without
  // this the row parsed as 06:00–00:00, failed the start < end check, and was dropped.
  if (interval[1] === '00:00' && interval[0] !== '00:00') interval[1] = '24:00';
  return interval[0] < interval[1] ? interval : null;
}

/* Barnard writes split shifts as "7-9:50am / 2:30-9pm" and shares one
   meridiem across a range. Returns every interval on the row, in order,
   or null if any piece fails to parse. */
function parseBarnardTimeRanges(value) {
  const text = boundedText(value);
  if (!text) return null;
  const pieces = text.split(/\s*(?:\/|,|&|\band\b)\s*/i).filter(Boolean);
  if (!pieces.length) return null;
  const intervals = [];
  for (const piece of pieces) {
    const interval = parseTimeRange(piece) ?? parseSharedMeridiemRange(piece);
    if (!interval) return null;
    intervals.push(interval);
  }
  for (let i = 1; i < intervals.length; i++) {
    if (intervals[i][0] < intervals[i - 1][1]) return null; // overlapping or out of order
  }
  return intervals;
}

/* "7-9:50am" → the start borrows the end's meridiem; "11-1pm" → flips it
   when borrowing would put the start after the end. */
function parseSharedMeridiemRange(value) {
  const text = boundedText(value);
  const match = text?.match(/^(1[0-2]|[1-9])(?::([0-5]\d))?\s*[-–]\s*(1[0-2]|[1-9])(?::([0-5]\d))?\s*(a\.?m\.?|p\.?m\.?)$/i);
  if (!match) return null;
  const end = to24Hour(match[3], match[4], match[5]);
  const endIsPm = /^p/i.test(match[5]);
  const sameMeridiem = to24Hour(match[1], match[2], match[5]);
  if (sameMeridiem < end) return [sameMeridiem, end];
  const flipped = to24Hour(match[1], match[2], endIsPm ? 'am' : 'pm');
  return flipped < end ? [flipped, end] : null;
}

function timeRangeWithinText(value) {
  const text = boundedText(value);
  if (!text) return null;
  const matches = [...text.matchAll(new RegExp(TIME_RANGE_EXPRESSION, 'gi'))];
  if (matches.length !== 1) return null;
  const [match] = matches;
  const interval = parseTimeRange(match[0]);
  if (!interval) return null;
  const remainingText = `${text.slice(0, match.index)}${text.slice(match.index + match[0].length)}`;
  return hasTemporalCandidate(remainingText) ? null : interval;
}

function to24Hour(hour, minute, meridiem) {
  const normalizedMeridiem = meridiem.replace(/\./g, '').toLowerCase();
  let numericHour = Number(hour);
  if (normalizedMeridiem === 'am' && numericHour === 12) numericHour = 0;
  if (normalizedMeridiem === 'pm' && numericHour !== 12) numericHour += 12;
  return `${String(numericHour).padStart(2, '0')}:${minute || '00'}`;
}

function parseDateRange(value) {
  const text = boundedText(value, 500);
  const match = text?.match(/effective\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})\s+(?:through|to|-)\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/i);
  if (!match) return null;
  const start = parseSingleDate(match[1]);
  const end = parseSingleDate(match[2]);
  return start && end && start <= end ? { start, end } : null;
}

function parseUnambiguousEffectiveRange(value) {
  const text = boundedText(value, 500);
  if (!text) return null;
  const pattern = /effective\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})\s+(?:through|to|-)\s+([A-Za-z]+\s+\d{1,2},\s+\d{4})/gi;
  const matches = [...text.matchAll(pattern)];
  if (matches.length !== 1) return null;
  const match = matches[0];
  const remaining = `${text.slice(0, match.index)}${text.slice(match.index + match[0].length)}`;
  if (/\beffective\b/i.test(remaining)) return null;
  const start = parseSingleDate(match[1]);
  const end = parseSingleDate(match[2]);
  return start && end && start <= end ? { start, end } : null;
}

function parseSingleDate(value) {
  const text = boundedText(value);
  const match = text?.match(/^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/);
  if (!match) return null;
  const month = monthNumber(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (!month || day < 1) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime())
    || date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) return null;
  return date.toISOString().slice(0, 10);
}

function monthNumber(month) {
  const key = month.toLowerCase();
  if (MONTH_NUMBERS[key]) return MONTH_NUMBERS[key];
  const matches = Object.keys(MONTH_NUMBERS).filter(name => name.startsWith(key));
  return matches.length === 1 ? MONTH_NUMBERS[matches[0]] : null;
}

function hasIntervals(intervals) {
  return Object.values(intervals).some(dayIntervals => dayIntervals.length > 0);
}
