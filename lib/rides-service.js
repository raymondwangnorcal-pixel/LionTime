/**
 * rides-service.js — the rules behind /api/rides.
 *
 * Posting or joining needs a one-time code sent to a Columbia or Barnard email.
 * A poster sees a rider's contact details as soon as the rider asks; a rider
 * gets the poster's only once accepted. Browsing needs nothing.
 *
 * The service is independent of Vercel, Upstash and Resend: it takes a store,
 * a mailer and a notifier, so the tests run it end to end in memory.
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { LIMITS, easternDate, addDays, normalizeNote, publicConfig, validateContact, validateTrip } from './rides-rules.js';
import { messages, tripLine } from './rides-email.js';
import { publicTrip } from './rides-store.js';

const ID = /^[A-Za-z0-9_-]{6,32}$/;
const HOUR = 3600;
const DAY = 86400;

const NO_STORE = { 'Cache-Control': 'no-store' };
const LIST_CACHE = { 'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60' };

const reply = (status, body, headers = NO_STORE) => ({ status, headers, body });
const fail = (status, error, extra = {}) => reply(status, { error, ...extra });

export function createRidesService({
  store,
  mailer,
  notifier = { configured: false, send: async () => false },
  secret,
  enabled = false,
  origin = 'https://lionhour.com',
  now = () => Date.now(),
  logger = console,
}) {
  const ready = Boolean(secret);
  const open = Boolean(enabled && ready && mailer?.configured);

  /* ── Secrets derived from RIDES_SECRET ────────────────────────── */

  const hmac = (...parts) => createHmac('sha256', secret).update(parts.join(':')).digest();
  /** Private links carry a signature instead of a stored secret, so nothing needs looking up. */
  const sign = (kind, ...parts) => hmac('link', kind, ...parts).toString('base64url').slice(0, 32);
  const emailHashOf = email => hmac('email', email).toString('hex').slice(0, 32);
  const networkHashOf = ip => hmac('network', ip || 'unknown').toString('hex').slice(0, 24);
  const codeHashOf = (pendingId, code) => hmac('code', pendingId, code).toString('hex');
  const newId = bytes => randomBytes(bytes).toString('base64url');

  function matches(given, expected) {
    const a = Buffer.from(typeof given === 'string' ? given : '');
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  const links = {
    list: () => `${origin}/rides`,
    manage: tripId => `${origin}/rides#manage=${tripId}.${sign('manage', tripId)}`,
    request: (tripId, requestId) => `${origin}/rides#request=${tripId}.${requestId}.${sign('request', tripId, requestId)}`,
    hide: tripId => `${origin}/rides#hide=${tripId}.${sign('hide', tripId)}`,
  };

  /* ── Email budget and code limits ─────────────────────────────── */

  const mailDay = () => `mail:${new Date(now()).toISOString().slice(0, 10)}`;

  /** Sends one email if today's budget allows it. `kind` is 'code' or 'notice'. */
  async function sendMail(kind, to, message, idempotencyKey) {
    const cap = kind === 'code' ? LIMITS.dailyCodeEmailCap : LIMITS.dailyEmailCap;
    if (await store.count(mailDay()) >= cap) return { ok: false, reason: 'email_budget' };
    await store.bump(mailDay(), 2 * DAY);
    const result = await mailer.send({ to, message, idempotencyKey });
    return result.ok ? { ok: true } : { ok: false, reason: 'email_failed' };
  }

  /** Returns an error name when this email or network has asked for too many codes. */
  async function codeBlocked(emailHash, ip) {
    if (await store.count(mailDay()) >= LIMITS.dailyCodeEmailCap) return 'email_budget';
    const hour = Math.floor(now() / (HOUR * 1000));
    if (await store.bump(`code:email:${emailHash}:${hour}`, HOUR) > LIMITS.codesPerEmailPerHour) return 'code_rate';
    if (await store.bump(`code:network:${networkHashOf(ip)}:${hour}`, HOUR) > LIMITS.codesPerNetworkPerHour) return 'code_rate';
    return null;
  }

  const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

  async function hasSession(token, emailHash) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 64) return false;
    const stored = await store.getSession(createHash('sha256').update(token).digest('hex'));
    return Boolean(stored) && stored === emailHash;
  }

  async function startSession(emailHash) {
    const token = newId(24);
    await store.saveSession(createHash('sha256').update(token).digest('hex'), emailHash, LIMITS.sessionTtlSeconds);
    return token;
  }

  /* ── Per-email limits ─────────────────────────────────────────── */

  /** Counts this email's upcoming trips and open requests, clearing out past ones. */
  async function activity(emailHash) {
    const index = await store.getIndex(emailHash);
    const stale = Object.entries(index).filter(([, entry]) => !(entry.depMs > now())).map(([field]) => field);
    if (stale.length) await store.removeIndex(emailHash, ...stale);
    const live = Object.keys(index).filter(field => !stale.includes(field));
    return {
      trips: live.filter(field => field.startsWith('t:')).length,
      // A declined or withdrawn request no longer counts, but still blocks asking the same trip twice.
      requests: live.filter(field => field.startsWith('r:') && !index[field].closed).length,
      requested: tripId => live.includes(`r:${tripId}`),
    };
  }

  /* ── Creating trips and requests ──────────────────────────────── */

  async function createTrip(draft) {
    const trip = { ...draft, status: 'live', createdAt: now() };
    await store.saveTrip(trip, now());
    await store.setIndex(trip.emailHash, `t:${trip.id}`, { depMs: trip.depMs, expMs: trip.expMs }, now());
    return trip;
  }

  const manageGrant = trip => ({ tripId: trip.id, token: sign('manage', trip.id) });
  const requestGrant = request => ({ tripId: request.tripId, requestId: request.id, token: sign('request', request.tripId, request.id) });

  /** What anyone may learn about a trip before proving who they are. */
  async function tripProblem(trip) {
    if (!trip || trip.status !== 'live' || trip.depMs <= now()) return fail(404, 'trip_gone');
    if (await store.spotsTaken(trip.id) >= trip.spots) return fail(409, 'trip_full');
    return null;
  }

  /**
   * Checks that depend on the email address. They run only once the email is
   * confirmed, so nobody can test a guessed address against a trip or its poster.
   */
  async function joinProblem(trip, emailHash) {
    const closed = await tripProblem(trip);
    if (closed) return closed;
    if (trip.emailHash === emailHash) return fail(409, 'own_trip');
    const mine = await activity(emailHash);
    if (mine.requested(trip.id)) return fail(409, 'already_requested');
    if (mine.requests >= LIMITS.openRequestsPerEmail) return fail(409, 'request_limit');
    return null;
  }

  const closeRequestIndex = (trip, request) => store.setIndex(
    request.emailHash, `r:${trip.id}`, { requestId: request.id, depMs: trip.depMs, expMs: trip.expMs, closed: true }, now(),
  );

  async function createRequest(trip, draft) {
    const request = { ...draft, status: 'pending', createdAt: now() };
    await store.saveRequest(trip, request, now());
    await store.setIndex(request.emailHash, `r:${trip.id}`, { requestId: request.id, depMs: trip.depMs, expMs: trip.expMs }, now());
    const mail = await sendMail('notice', trip.email, messages.newRequest({
      trip, riderName: request.name, manageUrl: links.manage(trip.id),
    }), `request-${trip.id}-${request.id}`);
    return { request, posterEmailed: mail.ok };
  }

  /* ── Starting a post or a join ────────────────────────────────── */

  async function holdForCode({ kind, draft, emailHash, ip, buildMessage }) {
    const blocked = await codeBlocked(emailHash, ip);
    if (blocked) return fail(429, blocked);
    const id = newId(12);
    const code = newCode();
    const pending = { id, kind, draft, emailHash, codeHashes: [codeHashOf(id, code)], tries: 0, expMs: now() + LIMITS.codeTtlSeconds * 1000 };
    await store.savePending(pending, now());
    const mail = await sendMail('code', draft.email, buildMessage(code), `code-${id}-0`);
    if (!mail.ok) {
      await store.deletePending(id);
      return fail(503, mail.reason);
    }
    return reply(200, { status: 'verify', pendingId: id, email: draft.email });
  }

  async function startPost(body, ip) {
    if (!open) return fail(503, 'disabled');
    const contact = validateContact(body);
    const checked = validateTrip(body, now());
    if (!contact.ok || !checked.ok) return fail(400, 'invalid', { fields: [...(contact.fields || []), ...(checked.fields || [])] });

    const emailHash = emailHashOf(contact.contact.email);
    const draft = { id: newId(9), ...checked.trip, ...contact.contact, emailHash };
    if (await hasSession(body.session, emailHash)) {
      if ((await activity(emailHash)).trips >= LIMITS.activeTripsPerEmail) return fail(409, 'trip_limit');
      const trip = await createTrip(draft);
      const mail = await sendMail('notice', trip.email, messages.posted({ trip, manageUrl: links.manage(trip.id) }), `posted-${trip.id}`);
      return reply(200, { status: 'posted', trip: publicTrip(trip, trip.spots), manage: manageGrant(trip), emailed: mail.ok });
    }
    return holdForCode({
      kind: 'post', draft, emailHash, ip,
      buildMessage: code => messages.postCode({ code, trip: draft, manageUrl: links.manage(draft.id) }),
    });
  }

  async function startJoin(body, ip) {
    if (!open) return fail(503, 'disabled');
    const contact = validateContact(body);
    const note = normalizeNote(body.note);
    const fields = [...(contact.fields || []), ...(note === null ? ['note'] : [])];
    if (fields.length) return fail(400, 'invalid', { fields });
    if (!ID.test(body.tripId || '')) return fail(404, 'trip_gone');

    const emailHash = emailHashOf(contact.contact.email);
    const trip = await store.getTrip(body.tripId);
    const closed = await tripProblem(trip);
    if (closed) return closed;

    const draft = { id: newId(6), tripId: trip.id, ...contact.contact, note, emailHash };
    if (await hasSession(body.session, emailHash)) {
      const problem = await joinProblem(trip, emailHash);
      if (problem) return problem;
      const { request, posterEmailed } = await createRequest(trip, draft);
      return reply(200, { status: 'requested', request: requestGrant(request), posterEmailed });
    }
    return holdForCode({
      kind: 'join', draft, emailHash, ip,
      buildMessage: code => messages.joinCode({
        code, trip, posterName: trip.name, requestUrl: links.request(trip.id, draft.id),
      }),
    });
  }

  /* ── Confirming a code ────────────────────────────────────────── */

  async function verify(body) {
    if (!open) return fail(503, 'disabled');
    if (!ID.test(body.pendingId || '')) return fail(410, 'code_expired');
    const pending = await store.getPending(body.pendingId);
    if (!pending || pending.expMs <= now()) return fail(410, 'code_expired');

    const code = typeof body.code === 'string' ? body.code.replace(/\D/g, '') : '';
    /* Any code sent for this post or request still works: school mail can be slow,
       and an earlier email often lands after someone has asked for a new code. */
    const sent = pending.codeHashes || [pending.codeHash];
    const given = codeHashOf(pending.id, code);
    if (!sent.some(hash => matches(given, hash))) {
      pending.tries += 1;
      if (pending.tries >= LIMITS.codeTries) {
        await store.deletePending(pending.id);
        return fail(429, 'too_many_tries');
      }
      await store.savePending(pending, now());
      return fail(400, 'wrong_code', { triesLeft: LIMITS.codeTries - pending.tries });
    }

    await store.deletePending(pending.id);
    const session = await startSession(pending.emailHash);

    if (pending.kind === 'post') {
      if ((await activity(pending.emailHash)).trips >= LIMITS.activeTripsPerEmail) return fail(409, 'trip_limit', { session });
      if (pending.draft.depMs <= now()) return fail(409, 'trip_gone', { session });
      const trip = await createTrip(pending.draft);
      return reply(200, { status: 'posted', session, trip: publicTrip(trip, trip.spots), manage: manageGrant(trip) });
    }

    const trip = await store.getTrip(pending.draft.tripId);
    const problem = await joinProblem(trip, pending.emailHash);
    if (problem) return reply(problem.status, { ...problem.body, session });
    const { request, posterEmailed } = await createRequest(trip, pending.draft);
    return reply(200, { status: 'requested', session, request: requestGrant(request), posterEmailed });
  }

  async function resend(body, ip) {
    if (!open) return fail(503, 'disabled');
    if (!ID.test(body.pendingId || '')) return fail(410, 'code_expired');
    const pending = await store.getPending(body.pendingId);
    if (!pending || pending.expMs <= now()) return fail(410, 'code_expired');
    const blocked = await codeBlocked(pending.emailHash, ip);
    if (blocked) return fail(429, blocked);

    const code = newCode();
    pending.codeHashes = [...(pending.codeHashes || [pending.codeHash]), codeHashOf(pending.id, code)];
    delete pending.codeHash;
    pending.sends = (pending.sends || 0) + 1;
    pending.expMs = now() + LIMITS.codeTtlSeconds * 1000;
    await store.savePending(pending, now());
    let message;
    if (pending.kind === 'post') {
      message = messages.postCode({ code, trip: pending.draft, manageUrl: links.manage(pending.draft.id) });
    } else {
      const trip = await store.getTrip(pending.draft.tripId);
      if (!trip) return fail(404, 'trip_gone');
      message = messages.joinCode({ code, trip, posterName: trip.name, requestUrl: links.request(trip.id, pending.draft.id) });
    }
    const mail = await sendMail('code', pending.draft.email, message, `code-${pending.id}-${pending.sends}`);
    return mail.ok ? reply(200, { status: 'verify', pendingId: pending.id, email: pending.draft.email }) : fail(503, mail.reason);
  }

  /* ── The poster's private page ────────────────────────────────── */

  async function ownedTrip(body) {
    if (!ready || !ID.test(body.tripId || '') || !matches(body.token, sign('manage', body.tripId))) return null;
    return store.getTrip(body.tripId);
  }

  async function manageView(trip, extra = {}) {
    const requests = await store.listRequests(trip.id);
    const taken = await store.spotsTaken(trip.id);
    return reply(200, {
      trip: { ...publicTrip(trip, Math.max(0, trip.spots - taken)), status: trip.status },
      requests: requests.map(request => ({
        id: request.id,
        name: request.name,
        note: request.note,
        status: request.status,
        // Contact details stay visible only while they are useful to the poster.
        ...(request.status === 'pending' || request.status === 'accepted' ? { email: request.email, phone: request.phone } : {}),
      })),
      ...extra,
    });
  }

  async function manage(body) {
    const trip = await ownedTrip(body);
    return trip ? manageView(trip) : fail(404, 'not_found');
  }

  async function decide(body) {
    const trip = await ownedTrip(body);
    if (!trip) return fail(404, 'not_found');
    if (trip.status !== 'live' || trip.depMs <= now()) return fail(409, 'trip_closed');
    if (!ID.test(body.requestId || '')) return fail(409, 'not_pending');
    const request = await store.getRequest(trip.id, body.requestId);
    if (!request || request.status !== 'pending') return fail(409, 'not_pending');

    if (body.decision === 'accept') {
      if (!await store.reserveSpot(trip, now())) return fail(409, 'trip_full');
      request.status = 'accepted';
      await store.saveRequest(trip, request, now());
      await store.saveTrip(trip, now());
      const mail = await sendMail('notice', request.email, messages.accepted({
        trip, poster: { name: trip.name, email: trip.email, phone: trip.phone }, requestUrl: links.request(trip.id, request.id),
      }), `accepted-${trip.id}-${request.id}`);
      return manageView(trip, { emailed: mail.ok });
    }
    if (body.decision === 'decline') {
      request.status = 'declined';
      await store.saveRequest(trip, request, now());
      await closeRequestIndex(trip, request);
      const mail = await sendMail('notice', request.email, messages.declined({
        trip, posterName: trip.name, listUrl: links.list(),
      }), `declined-${trip.id}-${request.id}`);
      return manageView(trip, { emailed: mail.ok });
    }
    return fail(400, 'invalid', { fields: ['decision'] });
  }

  async function cancel(body) {
    const trip = await ownedTrip(body);
    if (!trip) return fail(404, 'not_found');
    if (trip.status === 'cancelled') return manageView(trip);
    trip.status = 'cancelled';
    await store.saveTrip(trip, now());
    await store.removeIndex(trip.emailHash, `t:${trip.id}`);
    for (const request of await store.listRequests(trip.id)) {
      if (request.status !== 'pending' && request.status !== 'accepted') continue;
      request.status = 'cancelled';
      await store.saveRequest(trip, request, now());
      await store.removeIndex(request.emailHash, `r:${trip.id}`);
      await sendMail('notice', request.email, messages.cancelled({
        trip, posterName: trip.name, listUrl: links.list(),
      }), `cancelled-${trip.id}-${request.id}`);
    }
    return manageView(trip);
  }

  /* ── The rider's private page ─────────────────────────────────── */

  async function ownedRequest(body) {
    if (!ready || !ID.test(body.tripId || '') || !ID.test(body.requestId || '')) return null;
    if (!matches(body.token, sign('request', body.tripId, body.requestId))) return null;
    const trip = await store.getTrip(body.tripId);
    const request = trip && await store.getRequest(trip.id, body.requestId);
    return request ? { trip, request } : null;
  }

  async function requestView({ trip, request }) {
    const taken = await store.spotsTaken(trip.id);
    return reply(200, {
      status: request.status,
      trip: { ...publicTrip(trip, Math.max(0, trip.spots - taken)), status: trip.status },
      poster: request.status === 'accepted' ? { name: trip.name, email: trip.email, phone: trip.phone } : null,
    });
  }

  async function viewRequest(body) {
    const owned = await ownedRequest(body);
    return owned ? requestView(owned) : fail(404, 'not_found');
  }

  async function withdraw(body) {
    const owned = await ownedRequest(body);
    if (!owned) return fail(404, 'not_found');
    const { trip, request } = owned;
    if (request.status !== 'pending' && request.status !== 'accepted') return requestView(owned);
    const wasAccepted = request.status === 'accepted';
    request.status = 'withdrawn';
    await store.saveRequest(trip, request, now());
    await closeRequestIndex(trip, request);
    if (wasAccepted) {
      await store.releaseSpot(trip);
      if (trip.status === 'live' && trip.depMs > now()) await store.saveTrip(trip, now());
      await sendMail('notice', trip.email, messages.withdrawn({
        trip, riderName: request.name, manageUrl: links.manage(trip.id),
      }), `withdrawn-${trip.id}-${request.id}`);
    }
    return requestView(owned);
  }

  /* ── Reports ──────────────────────────────────────────────────── */

  async function report(body, ip) {
    if (!ready || !ID.test(body.tripId || '')) return fail(404, 'trip_gone');
    const trip = await store.getTrip(body.tripId);
    if (!trip || trip.status !== 'live') return fail(404, 'trip_gone');
    const network = networkHashOf(ip);
    const hour = Math.floor(now() / (HOUR * 1000));
    if (await store.bump(`report:network:${network}:${hour}`, HOUR) > LIMITS.reportsPerNetworkPerHour) return fail(429, 'report_rate');
    if (await store.markOnce(`report:${trip.id}:${network}`, DAY)) {
      // The alert names the trip, never a person or their contact details.
      const delivered = await notifier.send([
        'LionHour Rides: a trip was reported',
        `Trip ${trip.id}: ${tripLine(trip)}`,
        `Meet at: ${trip.meet}`,
        trip.note ? 'The trip has a note.' : 'The trip has no note.',
        `Review and hide it: ${links.hide(trip.id)}`,
      ].join('\n'));
      if (!delivered) logger.error('Rides report could not be delivered', { tripId: trip.id });
    }
    return reply(200, { status: 'reported' });
  }

  async function hide(body) {
    if (!ready || !ID.test(body.tripId || '') || !matches(body.token, sign('hide', body.tripId))) return fail(404, 'not_found');
    const trip = await store.getTrip(body.tripId);
    if (!trip) return fail(404, 'not_found');
    if (body.confirm === true && trip.status === 'live') {
      trip.status = 'hidden';
      await store.saveTrip(trip, now());
      await store.removeIndex(trip.emailHash, `t:${trip.id}`);
    }
    const taken = await store.spotsTaken(trip.id);
    // The reviewer sees what the public saw, so they can judge the report.
    return reply(200, { trip: { ...publicTrip(trip, Math.max(0, trip.spots - taken)), status: trip.status } });
  }

  /* ── The public list ──────────────────────────────────────────── */

  async function list() {
    const today = easternDate(now());
    const base = { enabled: open, config: publicConfig(), today, lastDate: addDays(today, LIMITS.maxDaysAhead) };
    if (!ready) return reply(200, { ...base, trips: [] }, LIST_CACHE);
    const trips = (await store.listPublic(now())).sort((a, b) => a.depMs - b.depMs);
    return reply(200, { ...base, trips }, LIST_CACHE);
  }

  const ACTIONS = { post: startPost, join: startJoin, verify, resend, manage, decide, cancel, request: viewRequest, withdraw, report, hide };

  return {
    links,
    async handle({ method, body, ip }) {
      try {
        if (method === 'GET') return await list();
        if (method !== 'POST') return reply(405, { error: 'method_not_allowed' }, { ...NO_STORE, Allow: 'GET, POST' });
        const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
        const action = Object.hasOwn(ACTIONS, input.action) ? ACTIONS[input.action] : null;
        if (!action) return fail(400, 'unknown_action');
        return await action(input, ip);
      } catch (error) {
        logger.error('Rides request failed', { name: error?.name, message: error?.message });
        return fail(500, 'server_error');
      }
    },
  };
}
