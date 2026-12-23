/**
 * rides-service.js — the rules behind /api/rides.
 *
 * Posting or joining needs a Columbia or Barnard email address. Nothing proves
 * the address belongs to whoever typed it, so the private links (manage a trip,
 * see a request) are never handed to the browser that submitted the form: they
 * are only emailed. Contact details therefore only ever reach a real inbox.
 * A poster sees a rider's contact details as soon as the rider asks; a rider
 * gets the poster's only once accepted. Browsing needs nothing.
 *
 * The service is independent of Vercel, Upstash and Resend: it takes a store,
 * a mailer and a notifier, so the tests run it end to end in memory.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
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

  /* ── Email budget and flood limits ────────────────────────────── */

  const mailDay = () => `mail:${new Date(now()).toISOString().slice(0, 10)}`;

  /** Sends one email if today's budget allows it. `kind` is 'start' (a new post or request) or 'notice'. */
  async function sendMail(kind, to, message, idempotencyKey) {
    const cap = kind === 'start' ? LIMITS.dailyStartEmailCap : LIMITS.dailyEmailCap;
    if (await store.count(mailDay()) >= cap) return { ok: false, reason: 'email_budget' };
    await store.bump(mailDay(), 2 * DAY);
    const result = await mailer.send({ to, message, idempotencyKey });
    return result.ok ? { ok: true } : { ok: false, reason: 'email_failed' };
  }

  /** Returns an error name when this email or network has posted or asked too often. */
  async function startBlocked(emailHash, ip) {
    if (await store.count(mailDay()) >= LIMITS.dailyStartEmailCap) return 'email_budget';
    const hour = Math.floor(now() / (HOUR * 1000));
    if (await store.bump(`start:email:${emailHash}:${hour}`, HOUR) > LIMITS.startsPerEmailPerHour) return 'rate_limited';
    if (await store.bump(`start:network:${networkHashOf(ip)}:${hour}`, HOUR) > LIMITS.startsPerNetworkPerHour) return 'rate_limited';
    return null;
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

  /** What anyone may learn about a trip before proving who they are. */
  async function tripProblem(trip) {
    if (!trip || trip.status !== 'live' || trip.depMs <= now()) return fail(404, 'trip_gone');
    if (await store.spotsTaken(trip.id) >= trip.spots) return fail(409, 'trip_full');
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

  /* ── Posting and asking to join ───────────────────────────────── */

  async function post(body, ip) {
    if (!open) return fail(503, 'disabled');
    const contact = validateContact(body);
    const checked = validateTrip(body, now());
    if (!contact.ok || !checked.ok) return fail(400, 'invalid', { fields: [...(contact.fields || []), ...(checked.fields || [])] });

    const emailHash = emailHashOf(contact.contact.email);
    const blocked = await startBlocked(emailHash, ip);
    if (blocked) return fail(429, blocked);
    if ((await activity(emailHash)).trips >= LIMITS.activeTripsPerEmail) return fail(409, 'trip_limit');

    // The manage link goes to the inbox and nowhere else. If it cannot be sent,
    // nothing is posted: a trip nobody can manage would only collect requests.
    const draft = { id: newId(9), ...checked.trip, ...contact.contact, emailHash };
    const mail = await sendMail('start', draft.email, messages.posted({ trip: draft, manageUrl: links.manage(draft.id) }), `posted-${draft.id}`);
    if (!mail.ok) return fail(503, mail.reason);
    const trip = await createTrip(draft);
    // The browser that posted gets a key that can cancel this trip and do nothing
    // else. It opens no page and shows no requests, so it is safe to hand to
    // someone whose address was never confirmed.
    return reply(200, {
      status: 'posted', email: trip.email, trip: publicTrip(trip, trip.spots),
      cancel: { tripId: trip.id, cancelToken: sign('cancel', trip.id) },
    });
  }

  async function join(body, ip) {
    if (!open) return fail(503, 'disabled');
    const contact = validateContact(body);
    const note = normalizeNote(body.note);
    const fields = [...(contact.fields || []), ...(note === null ? ['note'] : [])];
    if (fields.length) return fail(400, 'invalid', { fields });
    if (!ID.test(body.tripId || '')) return fail(404, 'trip_gone');

    const trip = await store.getTrip(body.tripId);
    const closed = await tripProblem(trip);
    if (closed) return closed;

    const emailHash = emailHashOf(contact.contact.email);
    const blocked = await startBlocked(emailHash, ip);
    if (blocked) return fail(429, blocked);
    const asked = reply(200, { status: 'requested', email: contact.contact.email });
    // Anyone can type any address, so these two cases answer exactly like a new
    // request. Saying otherwise would confirm whose trip this is, or who asked.
    if (trip.emailHash === emailHash) return asked;
    const mine = await activity(emailHash);
    if (mine.requested(trip.id)) return asked;
    if (mine.requests >= LIMITS.openRequestsPerEmail) return fail(409, 'request_limit');

    const draft = { id: newId(6), tripId: trip.id, ...contact.contact, note, emailHash };
    const mail = await sendMail('start', draft.email, messages.requested({
      trip, posterName: trip.name, requestUrl: links.request(trip.id, draft.id),
    }), `requested-${trip.id}-${draft.id}`);
    if (!mail.ok) return fail(503, mail.reason);
    await createRequest(trip, draft);
    return asked;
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

  /** The trip named by a cancel-only key, as handed to the browser that posted it. */
  async function cancellableTrip(body) {
    if (!ready || !ID.test(body.tripId || '') || !matches(body.cancelToken, sign('cancel', body.tripId))) return null;
    return store.getTrip(body.tripId);
  }

  async function cancel(body) {
    const owner = await ownedTrip(body);
    const trip = owner || await cancellableTrip(body);
    if (!trip) return fail(404, 'not_found');
    // A cancel-only key never sees who asked to join, only that the trip is gone.
    const done = () => (owner ? manageView(trip) : reply(200, { trip: { id: trip.id, status: trip.status } }));
    if (trip.status === 'cancelled') return done();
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
    return done();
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
        ...(trip.meet ? [`Meet at: ${trip.meet}`] : []),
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

  const ACTIONS = { post, join, manage, decide, cancel, request: viewRequest, withdraw, report, hide };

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
