/**
 * rides-rules.js — the fixed choices and input checks for Rides.
 *
 * Everything a poster or rider can pick comes from a list here, so the public
 * trip list never carries free text other than a first name and a short note.
 * All trip times are Eastern, like the rest of LionHour.
 */

export const AIRPORTS = Object.freeze({
  JFK: { name: 'JFK', terminals: ['Terminal 1', 'Terminal 4', 'Terminal 5', 'Terminal 6', 'Terminal 8'] },
  LGA: { name: 'LaGuardia', terminals: ['Terminal A', 'Terminal B', 'Terminal C'] },
  EWR: { name: 'Newark', terminals: ['Terminal A', 'Terminal B', 'Terminal C'] },
});

export const DIRECTIONS = Object.freeze(['to_airport', 'from_airport']);
export const CAMPUS_SPOTS = Object.freeze(['116th and Broadway', '116th and Amsterdam', 'Barnard main gate']);
export const BAGS = Object.freeze(['Carry-on only', '1 suitcase', '2 or more suitcases']);
export const FLEX = Object.freeze(['Not flexible', '15 minutes', '30 minutes', '1 hour']);

export const LIMITS = Object.freeze({
  maxSpots: 3,
  maxDaysAhead: 60,
  noteLength: 140,
  nameLength: 30,
  activeTripsPerEmail: 2,
  openRequestsPerEmail: 5,
  codesPerEmailPerHour: 3,
  codesPerNetworkPerHour: 30,
  reportsPerNetworkPerHour: 5,
  codeTries: 5,
  codeTtlSeconds: 600,
  sessionTtlSeconds: 30 * 24 * 60 * 60,
  // Resend's free plan stops at 100 emails a day. New codes pause at 80 so the
  // last 20 stay available for alerts and acceptances.
  dailyEmailCap: 100,
  dailyCodeEmailCap: 80,
});

/** What the page needs to draw its forms. Sent with the public trip list. */
export function publicConfig() {
  return {
    airports: Object.fromEntries(Object.entries(AIRPORTS).map(([id, a]) => [id, { name: a.name, terminals: [...a.terminals] }])),
    campusSpots: [...CAMPUS_SPOTS],
    bags: [...BAGS],
    flex: [...FLEX],
    maxSpots: LIMITS.maxSpots,
    maxDaysAhead: LIMITS.maxDaysAhead,
    noteLength: LIMITS.noteLength,
  };
}

/* ── Eastern time ─────────────────────────────────────────────────── */

const ET_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

function etParts(ms) {
  const parts = Object.fromEntries(ET_PARTS.formatToParts(new Date(ms)).map(p => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** Eastern calendar date (YYYY-MM-DD) at the given instant. */
export function easternDate(ms) {
  return etParts(ms).date;
}

export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The instant an Eastern wall-clock date and time refers to. */
export function easternToUtcMs(date, time) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let guess = wall;
  // Two passes settle the offset even across a daylight-saving change.
  for (let i = 0; i < 2; i++) {
    const seen = etParts(guess);
    const [sy, sm, sd] = seen.date.split('-').map(Number);
    const [sh, smin] = seen.time.split(':').map(Number);
    guess += wall - Date.UTC(sy, sm - 1, sd, sh, smin);
  }
  return guess;
}

/** A trip and everything about it is deleted at the end of the day after it leaves. */
export function tripExpiryMs(date) {
  return easternToUtcMs(addDays(date, 2), '00:00');
}

/* ── Field checks ─────────────────────────────────────────────────── */

const EMAIL = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]+\.)*(?:columbia|barnard)\.edu$/;
const NAME = /^\p{L}[\p{L} .'’-]*$/u;
const PHONE_CHARS = /^[0-9+()\-. ]+$/;
const LINKISH = /https?:|www\.|[a-z0-9-]+\.(?:com|net|org|edu|io|co|ly|me|app|gg|link|xyz|info|biz)\b/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}

export function normalizeName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return name.length >= 1 && name.length <= LIMITS.nameLength && NAME.test(name) ? name : null;
}

export function normalizePhone(value) {
  const phone = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  const digits = phone.replace(/\D/g, '');
  return phone.length <= 24 && PHONE_CHARS.test(phone) && digits.length >= 10 && digits.length <= 15 ? phone : null;
}

/** Optional. Returns '' when empty, null when it must be rejected. */
export function normalizeNote(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') return null;
  const note = value.trim().replace(/\s+/g, ' ');
  if (note.length > LIMITS.noteLength || /[<>]/.test(note) || LINKISH.test(note)) return null;
  return note;
}

function validDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  return addDays(value, 0) === value;
}

/** Checks the name, email and phone both forms ask for. */
export function validateContact(input = {}) {
  const fields = [];
  const name = normalizeName(input.name);
  const email = normalizeEmail(input.email);
  const phone = normalizePhone(input.phone);
  if (!name) fields.push('name');
  if (!email) fields.push('email');
  if (!phone) fields.push('phone');
  return fields.length ? { ok: false, fields } : { ok: true, contact: { name, email, phone } };
}

/** Checks a trip a poster submitted. `nowMs` decides what counts as the future. */
export function validateTrip(input = {}, nowMs) {
  const fields = [];
  const direction = DIRECTIONS.includes(input.direction) ? input.direction : null;
  const airport = Object.hasOwn(AIRPORTS, input.airport) ? input.airport : null;
  if (!direction) fields.push('direction');
  if (!airport) fields.push('airport');

  const meetChoices = direction === 'from_airport' ? (airport ? AIRPORTS[airport].terminals : []) : CAMPUS_SPOTS;
  const meet = meetChoices.includes(input.meet) ? input.meet : null;
  if (!meet) fields.push('meet');

  const spots = Number.isInteger(input.spots) && input.spots >= 1 && input.spots <= LIMITS.maxSpots ? input.spots : null;
  if (!spots) fields.push('spots');
  const bags = BAGS.includes(input.bags) ? input.bags : null;
  if (!bags) fields.push('bags');
  const flex = FLEX.includes(input.flex) ? input.flex : null;
  if (!flex) fields.push('flex');
  const note = normalizeNote(input.note);
  if (note === null) fields.push('note');

  const date = validDate(input.date) ? input.date : null;
  const time = typeof input.time === 'string' && HHMM.test(input.time) ? input.time : null;
  if (!date) fields.push('date');
  if (!time) fields.push('time');
  let depMs = null;
  if (date && time) {
    depMs = easternToUtcMs(date, time);
    const latest = addDays(easternDate(nowMs), LIMITS.maxDaysAhead);
    if (depMs <= nowMs) fields.push('time');
    else if (date > latest) fields.push('date');
  }

  if (fields.length) return { ok: false, fields: [...new Set(fields)] };
  return { ok: true, trip: { direction, airport, meet, spots, bags, flex, note, date, time, depMs, expMs: tripExpiryMs(date) } };
}
