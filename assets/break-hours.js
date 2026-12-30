/* Dated hours for a break, used only while a venue has no live hours.
 *
 * The weekly hours embedded in index.html are the regular term schedule. When a
 * live feed is down during a break, that schedule is wrong for almost every
 * venue: dining halls that are shut show as open, and Butler shows 24 hours.
 * This file holds what each official page published for the break, by date.
 *
 * apply() writes the next seven days of it onto each venue before the live
 * feeds load. A live feed that succeeds replaces `venue.hours` and so replaces
 * this; index.html only trusts `venue.breakHours` while `venue.hours` is still
 * the object written here. Once the last date below has passed, nothing matches
 * and the page behaves exactly as it did before.
 *
 * Every entry was read from the official page named in SOURCES on the `checked`
 * date. Where a page gave no hours for a date, the entry says so ("Hours need
 * verification") instead of guessing. Update or delete this table each break.
 */
(function exposeBreakHours(global) {
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const VERIFY = 'Hours need verification';
  const CLOSED_BREAK = 'Closed for winter break';
  const CLOSED_HOLIDAY = 'Closed for holiday';

  const CHECKED = '2026-12-30';
  const LABEL = 'Winter break hours';

  const SOURCES = Object.freeze({
    library: 'https://hours.library.columbia.edu/',
    barnardLibrary: 'https://library.barnard.edu/visit/hours',
    dining: 'https://dining.columbia.edu/news/winter-break-2026-operating-hours',
    barnardDining: 'https://dineoncampus.com/barnard/hours-of-operation',
    recreation: 'https://perec.columbia.edu/hours-operation',
    barnardFitness: 'https://barnard.edu/lefrak-center/physical-well-being',
    lerner: 'https://lernerhall.columbia.edu/',
    mail: 'https://mailservices.columbia.edu/content/locations-hours',
    health: 'https://www.health.columbia.edu/content/hours-and-locations',
    bookstore: 'https://columbia.bncollege.com/',
  });

  /* Rule helpers. A rule covers from..to inclusive; the first matching rule wins.
     `hours` applies to every day in the range; `week` is keyed by weekday
     (0 = Sunday) and a weekday it leaves out is closed. */
  const closed = (from, to, status = CLOSED_BREAK) => ({ from, to, hours: [], status });
  const open = (from, to, hours) => ({ from, to, hours, status: null });
  const weekly = (from, to, week) => ({ from, to, week, status: null });
  const verify = (from, to) => ({ from, to, hours: [], status: VERIFY });
  const weekdays = hours => ({ 1: hours, 2: hours, 3: hours, 4: hours, 5: hours });
  const everyDay = hours => ({ 0: hours, 6: hours, ...weekdays(hours) });

  const NINE_TO_FIVE = [['09:00', '17:00']];
  /* Lehman, Uris, Avery and Math publish the same intersession calendar. */
  const departmentalLibrary = () => [
    closed('2026-12-24', '2027-01-03'),
    weekly('2027-01-04', '2027-01-17', weekdays(NINE_TO_FIVE)),
    closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
  ];
  /* Columbia Health closes as a whole from December 24 through January 1, and
     every unit is closed on the weekend that follows on its regular schedule
     too. Its page says nothing about Martin Luther King Jr. Day (January 18). */
  const healthOffice = (...between) => [
    closed('2026-12-24', '2027-01-03'),
    ...between,
    verify('2027-01-18', '2027-01-18'),
  ];
  /* Columbia Dining: closed until normal hours resume on January 19. */
  const closedUntilSpring = () => [closed('2026-12-23', '2027-01-18')];
  /* Joe Coffee's pages and Brewpunk list regular hours only, with no word on the break. */
  const unpublished = () => [verify('2026-12-24', '2027-01-18')];
  const BREAK_MEALS = [['11:00', '14:30'], ['16:00', '19:00']];

  const RULES = Object.freeze({
    /* ── Libraries ── */
    butler: [
      open('2026-12-28', '2026-12-30', NINE_TO_FIVE),
      closed('2026-12-31', '2027-01-03'),
      weekly('2027-01-04', '2027-01-17', {
        1: [['09:00', '21:00']], 2: [['09:00', '21:00']], 3: [['09:00', '21:00']], 4: [['09:00', '21:00']],
        5: [['09:00', '19:00']], 6: [['11:00', '18:00']],
      }),
      closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
      // Round-the-clock hours start again at 9 AM on the first day of classes.
      open('2027-01-19', '2027-01-19', [['09:00', '24:00']]),
    ],
    /* The Science & Engineering Library's calendar reads "Closed for renovation"
       on every date published so far, through February 6. */
    noco: [closed('2026-12-24', '2027-02-06', 'Closed for renovation')],
    lehman: departmentalLibrary(),
    uris: departmentalLibrary(),
    avery: departmentalLibrary(),
    math: departmentalLibrary(),
    milstein: [
      closed('2026-12-24', '2027-01-03'),
      weekly('2027-01-04', '2027-01-17', weekdays([['10:00', '18:00']])),
      closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
    ],

    /* ── Columbia Dining ── Break meals are for dining plan holders, by swipe. */
    johnjay: [
      closed('2026-12-23', '2026-12-25'),
      open('2026-12-26', '2026-12-31', BREAK_MEALS),
      closed('2027-01-01', '2027-01-01', CLOSED_HOLIDAY),
      open('2027-01-02', '2027-01-10', BREAK_MEALS),
      closed('2027-01-11', '2027-01-18'),
    ],
    jjs: [
      closed('2026-12-23', '2027-01-10'),
      open('2027-01-11', '2027-01-18', [['11:00', '19:00']]),
    ],
    ferris: [
      closed('2026-12-24', '2027-01-14'),
      open('2027-01-15', '2027-01-18', [['11:00', '19:00']]),
    ],
    chefmikes: closedUntilSpring(),
    chefdons: closedUntilSpring(),
    gracedodge: closedUntilSpring(),
    johnnys: closedUntilSpring(),
    facshack: closedUntilSpring(),
    facultyhouse: closedUntilSpring(),
    'facultyhouse-4': closedUntilSpring(),

    /* ── Barnard Dining ── Dine On Campus lists every location closed each day. */
    hewitt: [closed('2026-12-24', '2027-01-18')],
    'diana-center-cafe': [closed('2026-12-24', '2027-01-18')],
    'barnard-bubble-tea-sushi': [closed('2026-12-24', '2027-01-18')],
    'lizs-place': [closed('2026-12-24', '2027-01-18')],
    /* Cafe East keeps Lerner's building hours and publishes none of its own for the break. */
    'cafe-east': [closed('2026-12-24', '2027-01-03'), verify('2027-01-04', '2027-01-18')],

    /* ── Cafes ── Columbia Dining's cafes return to normal hours on January 19. */
    'bj-butler': [
      closed('2026-12-24', '2027-01-03'),
      weekly('2027-01-04', '2027-01-17', weekdays([['08:00', '14:00']])),
      closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
    ],
    'bj-everett': [
      closed('2026-12-24', '2027-01-03'),
      weekly('2027-01-04', '2027-01-17', weekdays([['08:00', '15:00']])),
      closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
    ],
    'bj-mudd': closedUntilSpring(),
    'bj-uris': closedUntilSpring(),
    'lenfest-cafe': closedUntilSpring(),
    'joe-noco': unpublished(),
    'joe-journalism': unpublished(),
    'joe-dodge': unpublished(),
    brewpunk: unpublished(),

    /* ── Fitness ── */
    dodge: [
      closed('2026-12-24', '2027-01-01'),
      weekly('2027-01-02', '2027-01-18', {
        0: [['08:00', '20:00']], 6: [['08:00', '20:00']], ...weekdays([['06:00', '22:00']]),
      }),
    ],
    'uris-pool': [
      closed('2026-12-24', '2027-01-10'),
      weekly('2027-01-11', '2027-01-18', {
        0: [['13:00', '17:00']], 6: [['13:00', '17:00']],
        ...weekdays([['12:00', '14:00'], ['19:00', '21:30']]),
      }),
    ],
    'barnard-fitness': [
      closed('2026-12-24', '2027-01-03'),
      weekly('2027-01-04', '2027-01-08', everyDay([['10:00', '16:00']])),
      weekly('2027-01-09', '2027-01-10', everyDay([['10:00', '14:30']])),
      weekly('2027-01-11', '2027-01-17', everyDay([['10:00', '16:00']])),
      closed('2027-01-18', '2027-01-18', 'Closed'),
    ],

    /* ── Student life and services ── */
    lerner: [
      closed('2026-12-24', '2027-01-03'),
      weekly('2027-01-04', '2027-01-17', {
        0: [['09:00', '17:00']], 6: [['09:00', '17:00']], ...weekdays([['08:00', '20:00']]),
      }),
      verify('2027-01-18', '2027-01-18'),
    ],
    /* The bookstore publishes one week at a time. */
    bookstore: [
      open('2026-12-28', '2026-12-30', NINE_TO_FIVE),
      open('2026-12-31', '2026-12-31', [['09:00', '16:00']]),
      closed('2027-01-01', '2027-01-01', CLOSED_HOLIDAY),
      open('2027-01-02', '2027-01-03', [['11:00', '17:00']]),
      verify('2027-01-04', '2027-01-18'),
    ],
    'mail-center': [
      closed('2026-12-24', '2026-12-25', CLOSED_HOLIDAY),
      closed('2026-12-31', '2027-01-01', CLOSED_HOLIDAY),
      closed('2027-01-18', '2027-01-18', CLOSED_HOLIDAY),
      weekly('2026-12-21', '2027-01-17', weekdays([['10:00', '18:00']])),
    ],
    'alice-health': healthOffice(),
    medical: healthOffice(weekly('2027-01-04', '2027-01-17', weekdays(NINE_TO_FIVE))),
    caps: healthOffice(weekly('2027-01-04', '2027-01-10', weekdays(NINE_TO_FIVE))),
    disability: healthOffice(),
    svr: healthOffice(),
    'student-insurance': healthOffice(),
    immunization: healthOffice(),
  });

  function addDays(date, count) {
    const value = new Date(`${date}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + count);
    return value.toISOString().slice(0, 10);
  }
  const weekdayOf = date => new Date(`${date}T12:00:00Z`).getUTCDay();
  const copy = intervals => intervals.map(interval => [interval[0], interval[1]]);

  /* What the table says for one venue on one date, or null when it says nothing. */
  function resolve(id, date, rules = RULES) {
    if (!ISO_DATE.test(date || '')) return null;
    const rule = (rules[id] || []).find(item => date >= item.from && date <= item.to);
    if (!rule) return null;
    const intervals = rule.week ? rule.week[weekdayOf(date)] || [] : rule.hours;
    // A weekday a weekly rule leaves out is an ordinary closed day, not a notice.
    const status = rule.week && !intervals.length ? null : rule.status;
    return { intervals: copy(intervals), status: status || null };
  }

  /* The last date any rule covers: after it the whole table is inert. */
  function lastDate(rules = RULES) {
    return Object.values(rules).flat().reduce((latest, rule) => (rule.to > latest ? rule.to : latest), '');
  }

  /**
   * Writes the table's hours for today through today+6 onto each venue it covers.
   * Days the table says nothing about keep the venue's regular weekly hours.
   * Returns the ids it changed.
   */
  function apply(venues, today, rules = RULES) {
    if (!Array.isArray(venues) || !ISO_DATE.test(today || '')) return [];
    const changed = [];
    const yesterday = addDays(today, -1);
    for (const venue of venues) {
      if (!venue || !rules[venue.id]) continue;
      // Re-applying on a later day starts again from the regular schedule.
      const regular = inForce(venue) && !venue.breakHours.partial ? venue.breakHours.regular : venue.hours || {};
      const hours = { ...regular };
      const statuses = {};
      let covered = 0;
      for (let offset = 0; offset < 7; offset += 1) {
        const date = addDays(today, offset);
        const found = resolve(venue.id, date, rules);
        if (!found) continue;
        const dow = weekdayOf(date);
        hours[dow] = found.intervals;
        statuses[dow] = found.status;
        covered += 1;
      }
      const prior = resolve(venue.id, yesterday, rules);
      if (!covered && !prior) continue;
      // The weekday slot before today now holds next week's hours, so say what
      // yesterday really was: the table's answer, or else the regular schedule.
      const priorDow = weekdayOf(yesterday);
      const regularPrior = Array.isArray(regular[priorDow]) ? regular[priorDow] : [];
      venue.previousDayHours = { dow: priorDow, intervals: prior ? prior.intervals : copy(regularPrior) };
      if (!covered) continue;
      venue.hours = hours;
      // index.html reads these only while venue.hours is still this object.
      venue.breakHours = { hours, statuses, regular, label: LABEL, checked: CHECKED };
      changed.push(venue.id);
    }
    return changed;
  }

  /* True while this venue is still showing what apply() wrote. */
  function inForce(venue) {
    return Boolean(venue && venue.breakHours && venue.hours === venue.breakHours.hours);
  }

  /* For a page left open past midnight: move the venues still on this table to
     the new day, and leave alone any that a live feed has since taken over. */
  function refresh(venues, today, rules = RULES) {
    if (!Array.isArray(venues)) return [];
    return apply(venues.filter(venue => inForce(venue) && !venue.breakHours.partial), today, rules);
  }

  /* The library feed publishes one Sunday-to-Saturday week, and the page reuses
     that week's weekdays for the days after Saturday. During a break next week
     is rarely a repeat of this one, so once live library hours are on, this
     writes the table's hours over the days that fall after this Saturday.
     Days in the current week stay exactly as the live feed gave them. */
  function extendPastWeek(venues, today, rules = RULES) {
    if (!Array.isArray(venues) || !ISO_DATE.test(today || '')) return [];
    const saturday = addDays(today, 6 - weekdayOf(today));
    const changed = [];
    for (const venue of venues) {
      if (!venue || !rules[venue.id] || !venue.hours || inForce(venue)) continue;
      const statuses = {};
      for (let offset = 1; offset < 7; offset += 1) {
        const date = addDays(today, offset);
        if (date <= saturday) continue;
        const found = resolve(venue.id, date, rules);
        if (!found) continue;
        const dow = weekdayOf(date);
        venue.hours[dow] = found.intervals;
        statuses[dow] = found.status;
      }
      if (!Object.keys(statuses).length) continue;
      venue.breakHours = { hours: venue.hours, statuses, regular: venue.breakHours?.regular || {}, label: LABEL, checked: CHECKED, partial: true };
      changed.push(venue.id);
    }
    return changed;
  }

  /* The status text for a weekday: a closure or "Hours need verification" string,
     null for a day with nothing to add, or undefined when the table does not
     cover that day or a live feed took over. */
  function statusFor(venue, dow) {
    if (!inForce(venue)) return undefined;
    const day = ((dow % 7) + 7) % 7;
    return Object.prototype.hasOwnProperty.call(venue.breakHours.statuses, day) ? venue.breakHours.statuses[day] : undefined;
  }

  /* "winter break hours, checked Dec 30" for a category's status line, or '' when none of its venues use the table. */
  function summary(venues, categories) {
    const using = (venues || []).filter(venue => inForce(venue) && !venue.breakHours.partial
      && [venue.cat, ...(venue.alsoIn || [])].some(cat => categories.includes(cat)));
    if (!using.length) return '';
    const checked = new Date(`${CHECKED}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    return `${LABEL.toLowerCase()}, checked ${checked}`;
  }

  global.LionHourBreakHours = { apply, refresh, extendPastWeek, resolve, statusFor, inForce, summary, lastDate, RULES, SOURCES, CHECKED, LABEL, VERIFY };
})(globalThis);
