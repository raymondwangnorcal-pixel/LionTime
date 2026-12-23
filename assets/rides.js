/* rides.js — the Rides page at lionhour.com/rides.
 *
 * Everything on the page comes from /api/rides. Browsing needs nothing; posting
 * or joining asks for a Columbia or Barnard email address, with no code.
 * Private links (manage a trip, see a request) only ever arrive by email. Once
 * one has been opened here, this browser keeps it so the person can get back
 * without digging out the email.
 */
(function ridesPage() {
  'use strict';

  const API = '/api/rides';
  const app = document.getElementById('rides-app');
  if (!app) return;

  /* ── Small helpers ───────────────────────────────── */

  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const BACK = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 8H3M7.5 3.5L3 8l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const STAR = ' <span class="req" aria-hidden="true">*</span>';
  const NEXT = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M8.5 3.5L13 8l-4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const PERSON = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="4.4" r="2.6" fill="currentColor"></circle><path d="M1.8 12.6c0-2.9 2.3-4.6 5.2-4.6s5.2 1.7 5.2 4.6z" fill="currentColor"></path></svg>';
  const TICK = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  /* A plane seen from above, tilted up for leaving and down for arriving. */
  const plane = degrees => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${degrees}deg)"><path fill="currentColor" d="M3 12c0-.83.67-1.5 1.5-1.5h4.9L6.6 4h2.3l5 6.5h4.4c1.5 0 2.7.67 2.7 1.5s-1.2 1.5-2.7 1.5h-4.4l-5 6.5H6.6l2.8-6.5H4.5C3.67 13.5 3 12.83 3 12z"></path></svg>`;
  /* What people call each airport, shown under its code. */
  const AIRPORT_NAMES = { JFK: 'Kennedy', LGA: 'LaGuardia', EWR: 'Newark' };

  function time12(time) {
    const [h, m] = time.split(':').map(Number);
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  }
  function dayTitle(date) {
    const [y, m, d] = date.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d)));
  }
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /* The day and time right now in New York, in the same shapes the form uses. */
  const EASTERN_CLOCK = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function easternNow() {
    const part = Object.fromEntries(EASTERN_CLOCK.formatToParts(new Date()).map(p => [p.type, p.value]));
    return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
  }

  /* Storage can be unavailable (private mode, blocked). Everything still works without it. */
  const saved = {
    get(name, fallback) {
      try { const raw = localStorage.getItem(`lionhour:rides:${name}`); return raw ? JSON.parse(raw) : fallback; } catch (_) { return fallback; }
    },
    set(name, value) {
      try { localStorage.setItem(`lionhour:rides:${name}`, JSON.stringify(value)); } catch (_) { /* ok */ }
    },
  };

  async function call(action, payload) {
    try {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const body = await response.json().catch(() => ({ error: 'server_error' }));
      return { ok: response.ok, body };
    } catch (_) {
      return { ok: false, body: { error: 'network' } };
    }
  }

  const PROBLEMS = {
    network: "We couldn't reach LionHour. Check your connection and try again.",
    server_error: 'Something went wrong on our side. Try again in a minute.',
    disabled: "Rides isn't open yet.",
    rate_limited: 'Too many posts and requests have come from here in the last hour. Try again in an hour.',
    email_budget: "We've sent all the emails we can today. Try again this evening after 7 PM Eastern.",
    email_failed: "We couldn't send your email, so nothing was saved. Check the address and try again.",
    trip_limit: 'You already have 2 upcoming trips posted. Cancel one to post another.',
    request_limit: 'You already have 5 open requests. Withdraw one to ask again.',
    trip_full: 'This trip just filled up.',
    trip_gone: 'This trip is no longer listed.',
    trip_closed: 'This trip has already left or been cancelled.',
    not_pending: 'That request has already been answered or withdrawn.',
    not_found: "This link doesn't work any more. The trip may have passed.",
    report_rate: "You've sent several reports. Try again later.",
  };
  const problem = body => PROBLEMS[body && body.error] || PROBLEMS.server_error;

  /* ── State ───────────────────────────────────────── */

  const me = saved.get('me', {});
  const state = {
    view: 'loading',
    data: null,
    direction: 'to_airport',
    airport: 'All',
    notice: null,
    busy: false,
    error: null,
    invalid: [],
    joinId: null,
    ask: { name: me.name || '', email: me.email || '', phone: me.phone || '', note: '' },
    form: { direction: '', airport: '', date: '', time: '', meet: '', spots: 2, note: '', name: me.name || '', email: me.email || '', phone: me.phone || '' },
    step: 1,
    manage: null,
    request: null,
    hide: null,
    confirming: null,
    reported: {},
  };

  try { localStorage.removeItem('lionhour:rides:session'); } catch (_) { /* ok */ }
  function rememberMe(contact) { saved.set('me', { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() }); }

  /* What this browser posted, asked for or cancelled. None of these opens a
     private page. A posted trip carries a key that can cancel it and nothing
     else, so its poster can take it down without waiting for the email. */
  const marks = kind => saved.get(kind, []).filter(m => m && m.depMs > Date.now());
  const mark = (kind, trip, extra = {}) => saved.set(kind, [...marks(kind).filter(m => m.tripId !== trip.id), { tripId: trip.id, depMs: trip.depMs, ...extra }]);
  const marked = (kind, tripId) => marks(kind).find(m => m.tripId === tripId);
  const unmark = (kind, tripId) => saved.set(kind, marks(kind).filter(m => m.tripId !== tripId));

  /* Grants are the private links for this browser's own trips and requests. */
  function grants(kind) {
    const list = saved.get(kind, []).filter(g => g && g.depMs > Date.now() - 36 * 3600 * 1000);
    return list;
  }
  function keepGrant(kind, grant) {
    const key = g => g.tripId + (g.requestId || '');
    saved.set(kind, [...grants(kind).filter(g => key(g) !== key(grant)), grant]);
  }
  const dropGrant = (kind, tripId) => saved.set(kind, grants(kind).filter(g => g.tripId !== tripId));
  const myTrip = tripId => grants('trips').find(g => g.tripId === tripId);
  const myRequest = tripId => grants('requests').find(g => g.tripId === tripId);

  const airportName = id => (state.data && state.data.config.airports[id] ? state.data.config.airports[id].name : id);
  const headline = trip => `${time12(trip.time)} ${trip.direction === 'from_airport' ? 'from' : 'to'} ${airportName(trip.airport)}`;
  const spotsLabel = n => (n < 1 ? 'Full' : `${plural(n, 'spot')} left`);

  /* ── Views ───────────────────────────────────────── */

  function tripCard(trip) {
    const fromAirport = trip.direction === 'from_airport';
    return `<section class="chosen" aria-label="Trip details">
      <div class="chosen-head">
        <div><small>${fromAirport ? `${esc(airportName(trip.airport))} to` : 'Columbia to'}</small><strong>${fromAirport ? 'Columbia' : esc(trip.airport)}</strong></div>
        <div class="when"><small>${esc(dayTitle(trip.date))}</small><strong>${esc(time12(trip.time))}</strong></div>
      </div>
      <dl class="facts">
        ${trip.meet ? `<dt>Meet at</dt><dd class="strong">${esc(trip.meet)}${fromAirport ? `, ${esc(airportName(trip.airport))}` : ''}</dd>` : ''}
        <dt>Open</dt><dd>${esc(spotsLabel(trip.spotsLeft))}</dd>
        <dt>Note</dt><dd>${esc(trip.note || 'None')}</dd>
      </dl>
    </section>`;
  }

  /* `look` is true for a form choice, 'seg' for a two-way switch, 'chips' for a row of filters. */
  function pills(group, name, options, current, look) {
    const square = look === true;
    const row = look === 'seg' || look === 'chips' ? ` ${look}` : '';
    return `<div class="pills${row}" role="group" aria-label="${esc(group)}">${options.map(o => `<button type="button" class="pill${square ? ' square' : ''}" data-pick="${esc(name)}" data-value="${esc(o.value)}" aria-pressed="${String(o.value) === String(current)}">${esc(o.label)}</button>`).join('')}</div>`;
  }

  function field(group, name, label, attrs, required) {
    const bad = state.invalid.includes(name);
    return `<label><span>${esc(label)}${required ? STAR : ''}</span><input data-group="${group}" data-field="${name}" value="${esc(state[group][name])}" ${required ? 'required' : ''} ${bad ? 'aria-invalid="true"' : ''} ${attrs}></label>`;
  }

  function contactFields(group) {
    return field(group, 'name', 'First name', 'type="text" autocomplete="given-name" maxlength="30"', true)
      + field(group, 'email', 'Columbia or Barnard email', 'type="email" autocomplete="email" inputmode="email" maxlength="254"', true)
      + field(group, 'phone', 'Phone', 'type="tel" autocomplete="tel" maxlength="24"', true);
  }

  const errorLine = () => (state.error ? `<p class="error" role="alert">${esc(state.error)}</p>` : '');

  function viewList() {
    const data = state.data;
    const tripById = id => data.trips.find(t => t.id === id);
    // The public list is cached for half a minute, so a trip cancelled here is hidden at once.
    const trips = data.trips.filter(t => t.direction === state.direction && (state.airport === 'All' || t.airport === state.airport) && !marked('cancelled', t.id));
    const days = [];
    for (const trip of trips) {
      let day = days.find(d => d.date === trip.date);
      if (!day) days.push(day = { date: trip.date, trips: [] });
      day.trips.push(trip);
    }
    const toAirport = state.direction === 'to_airport';

    /* "Yours" is the one place to act on your own trips and requests, whichever
       way the list below is filtered. A trip shows there once: opened from its
       emailed link (it can show requests), or just posted here (it can only cancel). */
    const myTrips = [
      ...grants('trips').map(g => ({ tripId: g.tripId, label: g.label, open: true, cancel: Boolean(tripById(g.tripId)) })),
      ...marks('posted').filter(m => m.label && !myTrip(m.tripId) && !marked('cancelled', m.tripId) && tripById(m.tripId))
        .map(m => ({ tripId: m.tripId, label: m.label, open: false, cancel: Boolean(m.cancelToken) })),
    ];
    const myRequests = [
      ...grants('requests').map(g => ({ tripId: g.tripId, label: g.label, open: true })),
      ...marks('asked').filter(m => m.label && !myRequest(m.tripId) && tripById(m.tripId)).map(m => ({ tripId: m.tripId, label: m.label, open: false })),
    ];
    const item = (label, detail, actions) => {
      const [what, ...when] = String(label).split(', ');
      return `<div class="mine-item"><div class="mine-text"><strong>${esc(what)}</strong><span class="muted">${esc(when.join(', '))} · ${detail}</span></div>${actions ? `<div class="mine-actions">${actions}</div>` : ''}</div>`;
    };
    const yoursTitle = [
      myTrips.length ? (myTrips.length === 1 ? 'Your trip' : 'Your trips') : '',
      myRequests.length ? (myRequests.length === 1 ? 'request' : 'requests') : '',
    ].filter(Boolean).join(' and ').replace(/^request/, 'Your request');
    const yours = myTrips.length || myRequests.length ? `<section class="card mine" aria-label="Your trips and requests">
        <h2><span class="dot">${PERSON}</span>${yoursTitle}</h2>
        ${myTrips.map(t => (state.confirming === `cancel:${t.tripId}`
          ? `<div class="mine-item confirm"><p><strong>Cancel your ${esc(t.label)} trip?</strong> Anyone who asked to join gets an email.</p>${errorLine()}<div class="pair"><button type="button" class="btn" data-act="cancel-mine" data-trip="${esc(t.tripId)}" ${state.busy ? 'disabled' : ''}>Yes, cancel it</button><button type="button" class="btn plain" data-act="confirm-no">Keep it</button></div></div>`
          : item(t.label, t.open ? 'Posted by you' : 'Requests come by email', [
            t.open ? `<button type="button" class="btn ghost" data-act="open-manage" data-trip="${esc(t.tripId)}">See requests</button>` : '',
            t.cancel ? `<button type="button" class="btn plain" data-act="confirm" data-what="cancel:${esc(t.tripId)}" aria-label="Cancel your ${esc(t.label)} trip">Cancel trip</button>` : '',
          ].join('')))).join('')}
        ${myRequests.map(r => item(r.label, r.open ? 'You asked to join' : 'We emailed you a link to your request',
          r.open ? `<button type="button" class="btn ghost" data-act="open-request" data-trip="${esc(r.tripId)}">See request</button>` : '')).join('')}
      </section>` : '';

    const dayBlocks = days.map(day => `<section class="day">
        <div class="day-head"><h2>${esc(dayTitle(day.date))}</h2><span>${plural(day.trips.length, 'trip')}</span></div>
        ${day.trips.map(trip => {
          const mineRow = myTrip(trip.id) || marked('posted', trip.id);
          const asked = myRequest(trip.id) || marked('asked', trip.id);
          const full = trip.spotsLeft < 1;
          const badges = `${mineRow ? '<span class="badge info">Your trip</span>' : ''}${asked ? '<span class="badge info">Requested</span>' : ''}<span class="badge${full ? ' quiet' : ''}">${esc(spotsLabel(trip.spotsLeft))}</span>`;
          const action = !mineRow && !asked && data.enabled && !full
            ? `<button type="button" class="btn" data-act="join" data-trip="${esc(trip.id)}" aria-label="Ask to join ${esc(trip.name)}'s ${esc(headline(trip))} ride">Ask to join</button>` : '';
          return `<article class="trip">
            <div class="trip-main">
              <h3>${esc(headline(trip))}</h3>
              <p>${mineRow ? 'Posted by you' : `Posted by ${esc(trip.name)}`}${trip.meet ? ` · Meet at ${esc(trip.meet)}` : ''}</p>
            </div>
            <div class="trip-side"><div class="badges">${badges}</div>${action}</div>
          </article>`;
        }).join('')}
      </section>`).join('');

    return `<div class="stack">
      <div class="row page-head">
        <div style="flex:1 1 200px">
          <h1 tabindex="-1">Share an Uber</h1>
          <p class="sub">${toAirport ? 'Find someone leaving campus<br>at the same time you are.' : 'Find someone heading back<br>to campus when you land.'}</p>
        </div>
        ${data.enabled ? '<button type="button" class="btn" data-act="post">Post a trip</button>' : ''}
      </div>
      ${data.enabled ? '' : '<p class="notice info" role="status"><strong>Rides isn\'t open yet.</strong> Check back soon.</p>'}
      ${state.notice ? `<p class="notice" role="status">${state.notice}</p>` : ''}
      ${yours}
      <div class="filters">
        ${pills('Direction', 'direction', [{ value: 'to_airport', label: 'To the airport' }, { value: 'from_airport', label: 'From the airport' }], state.direction, 'seg')}
        ${pills('Airport', 'airport', [{ value: 'All', label: 'All airports' }, ...Object.entries(data.config.airports).map(([id, a]) => ({ value: id, label: a.name }))], state.airport, 'chips')}
      </div>
      ${dayBlocks || `<p class="empty">No trips ${toAirport ? 'to' : 'from'} ${state.airport === 'All' ? 'the airports' : esc(airportName(state.airport))} yet.${data.enabled ? ' Post yours and others can ask to join.' : ''}</p>`}
      <p class="muted">Posting or joining takes a Columbia or Barnard email address. LionHour doesn't confirm who anyone is, so meet in a public place and don't send money before the ride. All times are Eastern.</p>
    </div>`;
  }

  function viewJoin() {
    const trip = state.data.trips.find(t => t.id === state.joinId);
    if (!trip) return viewGone('This trip is no longer listed.');
    return `<form class="stack" data-form="join" novalidate>
      <a class="link" href="/rides" data-act="list">${BACK}Choose a different trip</a>
      <h1 tabindex="-1">Ask to join ${esc(trip.name)}'s ride</h1>
      ${tripCard(trip)}
      <section class="card">
        <h2>Your details</h2>
        <p class="muted"><span class="req">*</span> Required</p>
        ${contactFields('ask')}
        ${field('ask', 'note', `Note to ${trip.name} (optional)`, `type="text" maxlength="${state.data.config.noteLength}" placeholder="Terminal, bags, anything they should know"`, false)}
        <p class="muted">${esc(trip.name)} will see your name, email and phone when you ask. If you're accepted, we'll email you ${esc(trip.name)}'s contact details, so use an address you can open.</p>
        ${errorLine()}
        <button type="submit" class="btn big" ${state.busy ? 'disabled' : ''}>Ask to join ${esc(trip.name)}'s ride</button>
      </section>
      <button type="button" class="link quiet" data-act="report" data-trip="${esc(trip.id)}">${state.reported[trip.id] ? "Reported. Thanks, we'll take a look." : 'Report this post'}</button>
    </form>`;
  }

  /* A day or time that has already passed can't be posted. The server refuses it
     too; this catches it while the person is still filling in the form. */
  function whenProblem(form) {
    if (!form.date || form.date < '1000') return null; // still typing the year
    const now = easternNow();
    if (form.date < now.date) return { field: 'date', message: 'That day has already passed. Pick today or a later day.' };
    if (state.data.lastDate && form.date > state.data.lastDate) return { field: 'date', message: `Pick a day within the next ${state.data.config.maxDaysAhead} days.` };
    if (form.date === now.date && form.time && form.time <= now.time) return { field: 'time', message: 'That time has already passed today. Pick a later time.' };
    return null;
  }

  /* Updates the day and time fields in place, so typing a date is never interrupted. */
  function showWhenProblem() {
    const line = app.querySelector('[data-when-problem]');
    if (!line) return;
    const found = whenProblem(state.form);
    line.textContent = found ? found.message : '';
    line.hidden = !found;
    const now = easternNow();
    for (const name of ['date', 'time']) {
      const input = app.querySelector(`[data-group="form"][data-field="${name}"]`);
      if (!input) continue;
      if (found && found.field === name) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      if (name === 'time') { if (state.form.date === now.date) input.min = now.time; else input.removeAttribute('min'); }
    }
  }

  const STEPS = ['Where to?', 'When?', 'Your details'];

  function viewPost() {
    const config = state.data.config;
    const form = state.form;
    // Nothing is picked for the person: the later screens need both choices from the first.
    if (!form.direction || !config.airports[form.airport]) state.step = 1;
    const step = state.step;
    const fromAirport = form.direction === 'from_airport';
    const back = step === 1
      ? `<a class="link" href="/rides" data-act="list">${BACK}Back to trips</a>`
      : `<button type="button" class="link" data-act="post-step" data-step="${step - 1}">${BACK}Back</button>`;
    const head = `${back}
      <div>
        <h1 tabindex="-1">Post a trip</h1>
        <ol class="steps" aria-label="Step ${step} of 3">${STEPS.map((label, i) => `<li${i + 1 === step ? ' aria-current="step"' : ''}${i + 1 < step ? ' class="done"' : ''}><span>${i + 1 < step ? TICK : i + 1}</span>${esc(label)}</li>`).join('')}</ol>
      </div>`;
    // Back sits opposite the button that moves forward, on every screen.
    const foot = forward => `<div class="form-foot"><button type="button" class="btn big plain" ${step === 1 ? 'data-act="list"' : `data-act="post-step" data-step="${step - 1}"`}>${BACK}Back</button>${forward}</div>`;
    const choice = (name, value, inner) => `<button type="button" class="choice" data-pick="form.${name}" data-value="${esc(value)}" aria-pressed="${String(form[name]) === String(value)}">${inner}<span class="tick">${TICK}</span></button>`;
    const route = `${fromAirport ? `${esc(airportName(form.airport))} to Columbia` : `Columbia to ${esc(airportName(form.airport))}`}`;

    if (step === 1) {
      return `<form class="stack" data-form="post" novalidate>
        ${head}
        <section class="card">
          <div class="field"><span>Direction${STAR}</span>
            <div class="choices two-up${state.invalid.includes('direction') ? ' needs-pick' : ''}" role="group" aria-label="Direction">
              ${choice('direction', 'to_airport', `<span class="icon">${plane(-35)}</span><strong>To the airport</strong><small>Leaving campus</small>`)}
              ${choice('direction', 'from_airport', `<span class="icon">${plane(35)}</span><strong>From the airport</strong><small>Heading back to campus</small>`)}
            </div>
          </div>
          <div class="field"><span>Airport${STAR}</span>
            <div class="choices three-up${state.invalid.includes('airport') ? ' needs-pick' : ''}" role="group" aria-label="Airport">
              ${Object.entries(config.airports).map(([id, a]) => choice('airport', id, `<span class="iata">${esc(id)}</span><small>${esc(AIRPORT_NAMES[id] || a.name)}</small>`)).join('')}
            </div>
          </div>
          <p class="muted legend"><span class="req">*</span> Required</p>
        </section>
        ${errorLine()}
        ${foot(`<button type="submit" class="btn big">Next${NEXT}</button>`)}
      </form>`;
    }

    if (step === 2) {
      const now = easternNow();
      const firstDay = now.date > state.data.today ? now.date : state.data.today;
      const found = whenProblem(form);
      const wrong = name => (found && found.field === name && !state.invalid.includes(name) ? 'aria-invalid="true"' : '');
      const terminal = fromAirport ? `<label><span>Terminal${STAR}</span><select data-group="form" data-field="meet" required ${state.invalid.includes('meet') ? 'aria-invalid="true"' : ''}>
          <option value="">Choose…</option>${config.airports[form.airport].terminals.map(o => `<option value="${esc(o)}" ${form.meet === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : '';
      return `<form class="stack" data-form="post" novalidate>
        ${head}
        <p class="sub route">${route}</p>
        <section class="card">
          <div class="two">
            ${field('form', 'date', 'Day', `type="date" min="${esc(firstDay)}" max="${esc(state.data.lastDate)}" ${wrong('date')}`, true)}
            ${field('form', 'time', fromAirport ? 'Ready to leave at' : 'Leave campus at', `type="time" ${form.date === now.date ? `min="${esc(now.time)}"` : ''} ${wrong('time')}`, true)}
          </div>
          <p class="error" role="alert" data-when-problem ${found ? '' : 'hidden'}>${found ? esc(found.message) : ''}</p>
          ${terminal}
          <div class="field"><span>Open spots${STAR}</span>${pills('Open spots', 'form.spots', Array.from({ length: config.maxSpots }, (_, i) => ({ value: i + 1, label: String(i + 1) })), form.spots, true)}</div>
          ${field('form', 'note', 'Note (optional)', `type="text" maxlength="${config.noteLength}" placeholder="${fromAirport ? 'Flight lands at, where you\'ll wait' : 'Where to meet, your bags'}"`, false)}
          <p class="muted"><span class="req">*</span> Required. All times are Eastern.</p>
        </section>
        ${errorLine()}
        ${foot(`<button type="submit" class="btn big">Next${NEXT}</button>`)}
      </form>`;
    }

    return `<form class="stack" data-form="post" novalidate>
      ${head}
      <p class="sub route">${route}<br>${form.date ? esc(dayTitle(form.date)) : ''}${form.time ? `, ${esc(time12(form.time))}` : ''} · ${plural(Number(form.spots), 'open spot')}</p>
      <section class="card">
        ${contactFields('form')}
        <p class="muted"><span class="req">*</span> Required. Your first name is public. Your email and phone go only to riders you accept.</p>
        <p class="muted">We'll email you a private link. It's the only way to see who asks to join and to accept them, so use an address you can open.</p>
      </section>
      ${errorLine()}
      ${foot(`<button type="submit" class="btn big" ${state.busy ? 'disabled' : ''}>Post trip</button>`)}
    </form>`;
  }

  function viewManage() {
    const { trip, requests } = state.manage.data;
    const fromAirport = trip.direction === 'from_airport';
    const live = trip.status === 'live' && trip.depMs > Date.now();
    const closed = trip.status === 'cancelled' ? 'You cancelled this trip.'
      : trip.status === 'hidden' ? 'LionHour hid this trip after a report. Use Feedback at the top of the page if you think that was a mistake.'
        : !live ? 'This trip has left.' : '';
    const rows = requests.map(r => {
      const contact = r.email ? `<span class="contact"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a><a href="tel:${esc(r.phone.replace(/[^0-9+]/g, ''))}">${esc(r.phone)}</a></span>` : '';
      let tail = '';
      if (r.status === 'pending' && live) {
        tail = trip.spotsLeft > 0
          ? `<div class="pair"><button type="button" class="btn" data-act="decide" data-decision="accept" data-request="${esc(r.id)}" ${state.busy ? 'disabled' : ''}>Accept</button><button type="button" class="btn plain" data-act="decide" data-decision="decline" data-request="${esc(r.id)}" ${state.busy ? 'disabled' : ''}>Decline</button></div>`
          : `<div class="pair"><span class="muted" style="align-self:center">Your car is full</span><button type="button" class="btn plain" data-act="decide" data-decision="decline" data-request="${esc(r.id)}" ${state.busy ? 'disabled' : ''}>Decline</button></div>`;
      } else if (r.status === 'accepted') {
        const unsent = state.manage.unsent === r.id ? ` We couldn't email ${esc(r.name)}, so reach out to them yourself.` : ` ${esc(r.name)} now has your contact details too.`;
        tail = `<div class="notice"><strong>Accepted.</strong>${unsent}</div>`;
      } else {
        tail = `<span class="muted">${{ declined: 'Declined', withdrawn: 'Withdrew their request', cancelled: 'Trip cancelled', pending: 'Not answered' }[r.status] || ''}</span>`;
      }
      return `<div class="request"><div><strong>${esc(r.name)}</strong>${r.note ? `<span class="muted" style="display:block">${esc(r.note)}</span>` : ''}${contact}</div>${tail}</div>`;
    }).join('');

    return `<div class="stack">
      <a class="link" href="/rides" data-act="list">${BACK}Back to trips</a>
      <div>
        <h1 tabindex="-1">Your trip ${fromAirport ? 'from' : 'to'} ${esc(airportName(trip.airport))}</h1>
        <p class="sub">${esc(dayTitle(trip.date))}, ${fromAirport ? 'ready' : 'leaves'} ${esc(time12(trip.time))} ${fromAirport ? 'at' : 'from'} ${esc(trip.meet)}</p>
        ${closed ? '' : `<p style="margin-top:6px;font-weight:700;color:var(--columbia-blue)">${trip.spotsLeft < 1 ? 'Car is full' : esc(spotsLabel(trip.spotsLeft))}</p>`}
      </div>
      ${closed ? `<p class="notice quiet" role="status">${esc(closed)}</p>` : ''}
      ${errorLine()}
      <section class="day">
        <div class="day-head"><h2>Requests</h2><span>${requests.length}</span></div>
        ${rows || '<p class="empty">No requests yet. We\'ll email you when someone asks.</p>'}
      </section>
      ${trip.status !== 'live' || !live ? '' : state.confirming === 'cancel'
        ? `<div class="card"><p><strong>Cancel this trip?</strong> Everyone who asked or was accepted gets an email.</p><div class="pair"><button type="button" class="btn" data-act="cancel-yes" ${state.busy ? 'disabled' : ''}>Yes, cancel it</button><button type="button" class="btn plain" data-act="confirm-no">Keep it</button></div></div>`
        : '<button type="button" class="link danger" data-act="confirm" data-what="cancel">Cancel this trip</button>'}
    </div>`;
  }

  function viewRequest() {
    const { status, trip, poster } = state.request.data;
    const box = {
      pending: `<p class="notice info" role="status"><strong>Waiting for ${esc(trip.name)}.</strong> They can see your details. We'll email you when they answer.</p>`,
      accepted: poster ? `<div class="notice" role="status"><strong>You're in.</strong> Reach ${esc(poster.name)} to sort out the details:<span class="contact" style="margin-top:6px;display:block"><a href="mailto:${esc(poster.email)}">${esc(poster.email)}</a><a href="tel:${esc(poster.phone.replace(/[^0-9+]/g, ''))}">${esc(poster.phone)}</a></span></div>` : '',
      declined: `<p class="notice quiet" role="status">${esc(trip.name)} couldn't fit you in this trip.</p>`,
      withdrawn: '<p class="notice quiet" role="status">You withdrew this request.</p>',
      cancelled: `<p class="notice quiet" role="status">${esc(trip.name)} cancelled this trip.</p>`,
    }[status] || '';
    const open = status === 'pending' || status === 'accepted';
    return `<div class="stack">
      <a class="link" href="/rides" data-act="list">${BACK}Back to trips</a>
      <h1 tabindex="-1">Your request to join ${esc(trip.name)}'s ride</h1>
      ${tripCard(trip)}
      ${box}
      ${errorLine()}
      ${!open ? '' : state.confirming === 'withdraw'
        ? `<div class="card"><p><strong>Withdraw your request?</strong> ${status === 'accepted' ? `Your spot opens up and ${esc(trip.name)} gets an email.` : ''}</p><div class="pair"><button type="button" class="btn" data-act="withdraw-yes" ${state.busy ? 'disabled' : ''}>Yes, withdraw</button><button type="button" class="btn plain" data-act="confirm-no">Keep it</button></div></div>`
        : '<button type="button" class="link danger" data-act="confirm" data-what="withdraw">Withdraw my request</button>'}
    </div>`;
  }

  function viewHide() {
    const trip = state.hide.data.trip;
    return `<div class="stack">
      <a class="link" href="/rides" data-act="list">${BACK}Back to trips</a>
      <h1 tabindex="-1">${trip.status === 'hidden' ? 'This trip is hidden' : 'Hide this reported trip?'}</h1>
      <p class="sub">Posted by ${esc(trip.name)}. This is what everyone could see.</p>
      ${tripCard(trip)}
      ${errorLine()}
      ${trip.status === 'live' ? `<button type="button" class="btn big" data-act="hide-yes" ${state.busy ? 'disabled' : ''}>Hide trip</button>` : `<p class="notice quiet" role="status">${trip.status === 'hidden' ? 'It no longer appears in the list and nobody new can ask to join.' : 'This trip is no longer live.'}</p>`}
    </div>`;
  }

  function viewGone(message) {
    return `<div class="stack"><a class="link" href="/rides" data-act="list">${BACK}Back to trips</a><p class="empty">${esc(message)}</p></div>`;
  }

  const VIEWS = { list: viewList, join: viewJoin, post: viewPost, manage: viewManage, request: viewRequest, hide: viewHide };

  function render(focusHeading) {
    if (state.view === 'loading') { app.innerHTML = '<p class="empty">Loading trips…</p>'; return; }
    if (state.view === 'failed') { app.innerHTML = `<div class="stack"><p class="empty">${esc(PROBLEMS.network)}</p><button type="button" class="btn" data-act="reload" style="align-self:center">Try again</button></div>`; return; }
    if (state.view === 'gone') { app.innerHTML = viewGone(state.error || PROBLEMS.not_found); return; }
    app.innerHTML = VIEWS[state.view]();
    if (focusHeading) {
      window.scrollTo(0, 0);
      const heading = app.querySelector('h1');
      if (heading) heading.focus({ preventScroll: true });
    }
  }

  function go(view, changes) {
    Object.assign(state, { error: null, invalid: [], busy: false, confirming: null }, changes, { view });
    render(true);
  }

  /* ── Actions ─────────────────────────────────────── */

  async function loadList() {
    try {
      const response = await fetch(API, { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('bad status');
      state.data = await response.json();
      return true;
    } catch (_) {
      return false;
    }
  }

  const FIELD_HELP = {
    name: 'Use your first name, letters only.',
    email: 'Use an email ending in columbia.edu or barnard.edu.',
    phone: 'Add a phone number with area code.',
    note: 'Keep the note under 140 characters, with no links.',
    date: 'Pick a day from today to 60 days ahead.',
    time: 'That time has already passed. Pick a later time.',
  };

  function showFieldProblems(body) {
    state.invalid = Array.isArray(body.fields) ? body.fields : [];
    if (body.error !== 'invalid') { state.error = problem(body); return; }
    const help = [...new Set(state.invalid.map(name => FIELD_HELP[name] || 'Fill in every field marked with a red asterisk.'))];
    state.error = help.join(' ');
  }

  const EMAIL_OK = /^[a-z0-9._%+-]{1,64}@(?:[a-z0-9-]+\.)*(?:columbia|barnard)\.edu$/;
  const SLOW_MAIL = 'It can take a few minutes to arrive, so check spam too.';

  function afterPosted(body) {
    const trip = body.trip;
    mark('posted', trip, body.cancel ? { cancelToken: body.cancel.cancelToken, label: `${headline(trip)}, ${dayTitle(trip.date)}` } : {});
    if (!state.data.trips.some(t => t.id === trip.id)) state.data.trips.push(trip);
    state.data.trips.sort((a, b) => a.depMs - b.depMs);
    state.form = { ...state.form, direction: '', airport: '', date: '', time: '', meet: '', note: '' };
    go('list', {
      step: 1, direction: trip.direction, airport: 'All',
      notice: `<strong>Your trip is posted.</strong> We emailed a private link to ${esc(body.email)}. Open it to see who asks to join and to accept them. ${SLOW_MAIL}`,
    });
  }

  function afterRequested(body, trip) {
    mark('asked', trip, { label: `${headline(trip)}, ${dayTitle(trip.date)}` });
    state.ask.note = '';
    go('list', {
      direction: trip.direction,
      notice: `<strong>Request sent.</strong> ${esc(trip.name)} can now see your name, email and phone. We emailed ${esc(body.email)} a link to check on your request or withdraw it, and we'll email again if ${esc(trip.name)} accepts. ${SLOW_MAIL}`,
    });
  }

  /* Which screen of Post a trip holds each field, so a problem lands on the right one. */
  const STEP_OF = { direction: 1, airport: 1, date: 2, time: 2, meet: 2, spots: 2, note: 2, name: 3, email: 3, phone: 3 };

  async function submitPost() {
    const form = state.form;
    if (state.step === 1) {
      const missing = ['direction', 'airport'].filter(name => !form[name]);
      if (missing.length) {
        state.invalid = missing;
        state.error = missing.length === 2 ? 'Choose a direction and an airport.' : missing[0] === 'direction' ? 'Choose a direction.' : 'Choose an airport.';
        return render();
      }
      return go('post', { step: 2 });
    }

    if (state.step === 2) {
      const needed = form.direction === 'from_airport' ? ['date', 'time', 'meet'] : ['date', 'time'];
      const missing = needed.filter(name => !String(form[name]).trim());
      if (missing.length) {
        state.invalid = missing;
        state.error = 'Fill in every field marked with a red asterisk.';
        return render();
      }
      const found = whenProblem(form);
      if (found) {
        state.invalid = []; state.error = null; render();
        const input = app.querySelector(`[data-group="form"][data-field="${found.field}"]`);
        if (input) input.focus();
        return;
      }
      return go('post', { step: 3 });
    }

    const missing = ['name', 'email', 'phone'].filter(name => !String(form[name]).trim());
    if (missing.length) {
      state.invalid = missing;
      state.error = 'Fill in every field marked with a red asterisk.';
      return render();
    }
    if (!EMAIL_OK.test(form.email.trim().toLowerCase())) {
      state.invalid = ['email'];
      state.error = FIELD_HELP.email;
      return render();
    }
    if (whenProblem(form)) return go('post', { step: 2 }); // the time passed while they were typing
    state.busy = true; state.error = null; state.invalid = []; render();
    rememberMe(form);
    const { ok, body } = await call('post', { ...form, spots: Number(form.spots) });
    state.busy = false;
    if (ok && body.status === 'posted') return afterPosted(body);
    showFieldProblems(body);
    const step = Math.min(3, ...state.invalid.map(name => STEP_OF[name] || 3));
    if (step !== state.step) return go('post', { step, error: state.error, invalid: state.invalid });
    render();
  }

  async function submitJoin() {
    const ask = state.ask;
    const trip = state.data.trips.find(t => t.id === state.joinId);
    const missing = ['name', 'email', 'phone'].filter(name => !String(ask[name]).trim());
    if (missing.length) {
      state.invalid = missing;
      state.error = 'Add your first name, an email ending in columbia.edu or barnard.edu, and a phone number with area code.';
      return render();
    }
    if (!EMAIL_OK.test(ask.email.trim().toLowerCase())) {
      state.invalid = ['email'];
      state.error = FIELD_HELP.email;
      return render();
    }
    state.busy = true; state.error = null; state.invalid = []; render();
    rememberMe(ask);
    const { ok, body } = await call('join', { tripId: state.joinId, ...ask });
    state.busy = false;
    if (ok && body.status === 'requested') return afterRequested(body, trip);
    showFieldProblems(body);
    render();
  }

  async function openManage(grant) {
    const { ok, body } = await call('manage', grant);
    if (!ok) return go('gone', { error: problem(body) });
    go('manage', { manage: { grant, data: body, unsent: null } });
  }

  async function openRequest(grant) {
    const { ok, body } = await call('request', grant);
    if (!ok) return go('gone', { error: problem(body) });
    // Once the rider has seen a final answer, the list stops showing "Requested".
    if (body.status !== 'pending' && body.status !== 'accepted') dropGrant('requests', grant.tripId);
    go('request', { request: { grant, data: body } });
  }

  async function act(name, el) {
    if (name === 'reload') return start();
    if (name === 'list') return go('list', { notice: null });
    if (name === 'post') return go('post', { notice: null, step: 1 });
    if (name === 'post-step') return go('post', { step: Number(el.dataset.step) });
    if (name === 'join') return go('join', { joinId: el.dataset.trip, notice: null });
    if (name === 'open-manage') return myTrip(el.dataset.trip) ? openManage(myTrip(el.dataset.trip)) : go('list');
    if (name === 'open-request') return myRequest(el.dataset.trip) ? openRequest(myRequest(el.dataset.trip)) : go('list');
    if (name === 'confirm') { state.confirming = el.dataset.what; return render(); }
    if (name === 'confirm-no') { state.confirming = null; return render(); }

    if (name === 'report') {
      const { ok, body } = await call('report', { tripId: el.dataset.trip });
      if (ok) state.reported[el.dataset.trip] = true; else state.error = problem(body);
      return render();
    }
    if (name === 'decide') {
      state.busy = true; state.error = null; render();
      const { ok, body } = await call('decide', { ...state.manage.grant, requestId: el.dataset.request, decision: el.dataset.decision });
      state.busy = false;
      if (ok) {
        state.manage.data = body;
        state.manage.unsent = el.dataset.decision === 'accept' && body.emailed === false ? el.dataset.request : null;
      } else state.error = problem(body);
      return render();
    }
    if (name === 'cancel-mine') {
      const tripId = el.dataset.trip;
      const own = myTrip(tripId);
      const posted = marked('posted', tripId);
      const key = own ? { tripId, token: own.token } : { tripId, cancelToken: posted && posted.cancelToken };
      state.busy = true; state.error = null; render();
      const { ok, body } = await call('cancel', key);
      state.busy = false;
      if (!ok) { state.error = problem(body); return render(); }
      const trip = state.data.trips.find(t => t.id === tripId);
      if (trip) mark('cancelled', trip);
      state.data.trips = state.data.trips.filter(t => t.id !== tripId);
      dropGrant('trips', tripId);
      unmark('posted', tripId);
      return go('list', { notice: '<strong>Your trip is cancelled.</strong> It is off the list, and anyone who asked to join gets an email.' });
    }
    if (name === 'cancel-yes') {
      state.busy = true; render();
      const { ok, body } = await call('cancel', state.manage.grant);
      state.busy = false; state.confirming = null;
      if (ok) {
        state.manage.data = body;
        const gone = state.data.trips.find(t => t.id === body.trip.id);
        if (gone) mark('cancelled', gone);
        state.data.trips = state.data.trips.filter(t => t.id !== body.trip.id);
        dropGrant('trips', body.trip.id);
        unmark('posted', body.trip.id);
      } else state.error = problem(body);
      return render();
    }
    if (name === 'withdraw-yes') {
      state.busy = true; render();
      const { ok, body } = await call('withdraw', state.request.grant);
      state.busy = false; state.confirming = null;
      if (ok) { state.request.data = body; dropGrant('requests', state.request.grant.tripId); } else state.error = problem(body);
      return render();
    }
    if (name === 'hide-yes') {
      state.busy = true; render();
      const { ok, body } = await call('hide', { ...state.hide.grant, confirm: true });
      state.busy = false;
      if (ok) { state.hide.data = body; state.data.trips = state.data.trips.filter(t => t.id !== body.trip.id); } else state.error = problem(body);
      return render();
    }
  }

  /* ── Events ──────────────────────────────────────── */

  app.addEventListener('click', event => {
    const pick = event.target.closest('[data-pick]');
    if (pick) {
      const [group, name] = pick.dataset.pick.includes('.') ? pick.dataset.pick.split('.') : [null, pick.dataset.pick];
      const value = name === 'spots' ? Number(pick.dataset.value) : pick.dataset.value;
      if (group) {
        state[group][name] = value;
        // A different airport or direction has different meeting points.
        if (name === 'airport' || name === 'direction') {
          state.form.meet = '';
          state.invalid = state.invalid.filter(field => field !== name);
          if (!state.invalid.length) state.error = null;
          else if (state.view === 'post' && state.step === 1) state.error = state.invalid[0] === 'direction' ? 'Choose a direction.' : 'Choose an airport.';
        }
      } else {
        state[name] = value;
        state.notice = null;
      }
      render();
      const again = app.querySelector(`[data-pick="${pick.dataset.pick}"][data-value="${pick.dataset.value}"]`);
      if (again) again.focus();
      return;
    }
    const actor = event.target.closest('[data-act]');
    if (actor) {
      event.preventDefault();
      act(actor.dataset.act, actor);
    }
  });

  app.addEventListener('input', event => {
    const input = event.target.closest('[data-field]');
    if (!input) return;
    state[input.dataset.group][input.dataset.field] = input.value;
    if (input.dataset.group === 'form' && (input.dataset.field === 'date' || input.dataset.field === 'time')) showWhenProblem();
  });

  app.addEventListener('submit', event => {
    event.preventDefault();
    if (state.busy) return;
    const kind = event.target.dataset.form;
    if (kind === 'post') submitPost();
    else if (kind === 'join') submitJoin();
  });

  /* ── Start ───────────────────────────────────────── */

  /* The sponsor banner is read from the home page, so there is only one place to change it. */
  async function showAd() {
    const target = document.getElementById('rides-ad');
    if (!target) return;
    // The header holds the banner's space from the start. With no banner to show, give it back.
    const giveUp = () => { target.hidden = true; target.parentElement.classList.add('no-ad'); };
    try {
      const html = await (await fetch('/', { headers: { Accept: 'text/html' } })).text();
      const slot = new DOMParser().parseFromString(html, 'text/html').querySelector('.desktop-ad-slot a');
      const image = slot && slot.querySelector('img');
      if (!slot || !image || !/^https:\/\//.test(slot.getAttribute('href') || '')) return giveUp();
      const link = document.createElement('a');
      link.href = slot.getAttribute('href');
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.setAttribute('aria-label', slot.getAttribute('aria-label') || 'Sponsor');
      const img = document.createElement('img');
      img.src = `/${String(image.getAttribute('src') || '').replace(/^\//, '')}`;
      img.alt = image.getAttribute('alt') || '';
      img.width = 728; img.height = 90;
      link.append(img);
      target.append(link);
    } catch (_) { giveUp(); /* the page works without the banner */ }
  }

  async function start() {
    state.view = 'loading';
    render();
    if (!await loadList()) { state.view = 'failed'; return render(); }

    const link = String(window.__ridesLink || '');
    window.__ridesLink = '';
    const [kind, rest] = link.split('=');
    const parts = (rest || '').split('.');
    if (kind === 'manage' && parts.length === 2) {
      const grant = { tripId: parts[0], token: parts[1] };
      const { ok, body } = await call('manage', grant);
      if (!ok) return go('gone', { error: problem(body) });
      if (body.trip.status === 'live') keepGrant('trips', { ...grant, depMs: body.trip.depMs, label: `${headline(body.trip)}, ${dayTitle(body.trip.date)}` });
      return go('manage', { manage: { grant, data: body, unsent: null } });
    }
    if (kind === 'request' && parts.length === 3) {
      const grant = { tripId: parts[0], requestId: parts[1], token: parts[2] };
      const { ok, body } = await call('request', grant);
      if (!ok) return go('gone', { error: problem(body) });
      if (body.status === 'pending' || body.status === 'accepted') keepGrant('requests', { ...grant, depMs: body.trip.depMs, label: `${headline(body.trip)}, ${dayTitle(body.trip.date)}` });
      return go('request', { request: { grant, data: body } });
    }
    if (kind === 'hide' && parts.length === 2) {
      const grant = { tripId: parts[0], token: parts[1] };
      const { ok, body } = await call('hide', grant);
      if (!ok) return go('gone', { error: problem(body) });
      return go('hide', { hide: { grant, data: body } });
    }
    go('list');
  }

  /* A private link opened while the page is already showing only changes the hash. */
  window.addEventListener('hashchange', () => {
    if (location.hash.length < 2) return;
    window.__ridesLink = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    start();
  });

  showAd();
  start();
}());
