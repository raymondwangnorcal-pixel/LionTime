import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import vm from 'node:vm';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('assets/break-hours.js', root), 'utf8');
const indexHtml = readFileSync(new URL('index.html', root), 'utf8');
const sandbox = {};
vm.runInNewContext(source, sandbox);
const api = sandbox.LionHourBreakHours;
const plain = value => JSON.parse(JSON.stringify(value));

/** The ids in index.html's VENUES catalog, in order. */
const catalogIds = [...indexHtml.matchAll(/^  \{ id:'([a-z0-9-]+)', name:/gm)].map(match => match[1]);

const RULES = {
  hall: [
    { from: '2026-12-24', to: '2026-12-25', hours: [], status: 'Closed for winter break' },
    { from: '2026-12-26', to: '2026-12-31', hours: [['11:00', '14:30'], ['16:00', '19:00']], status: null },
    { from: '2027-01-04', to: '2027-01-10', week: { 1: [['09:00', '17:00']], 2: [['09:00', '17:00']] }, status: null },
  ],
  cafe: [{ from: '2026-12-24', to: '2027-01-18', hours: [], status: 'Hours need verification' }],
};
const regularWeek = () => ({
  0: [['10:00', '20:00']], 1: [['08:00', '22:00']], 2: [['08:00', '22:00']], 3: [['08:00', '22:00']],
  4: [['08:00', '22:00']], 5: [['08:00', '22:00']], 6: [['10:00', '20:00']],
});

test('every break rule names a real venue, with well-formed dates and times', () => {
  assert.equal(catalogIds.length, 44);
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/;
  const date = /^\d{4}-\d{2}-\d{2}$/;
  for (const [id, rules] of Object.entries(api.RULES)) {
    assert.ok(catalogIds.includes(id), `${id} is in the VENUES catalog`);
    assert.ok(rules.length > 0, `${id} has rules`);
    for (const rule of rules) {
      assert.match(rule.from, date);
      assert.match(rule.to, date);
      assert.ok(rule.from <= rule.to, `${id}: ${rule.from} is not after ${rule.to}`);
      const sets = rule.week ? Object.values(rule.week) : [rule.hours];
      for (const intervals of sets) {
        for (const [start, end] of intervals) {
          assert.match(start, time, `${id} ${rule.from}`);
          assert.match(end, time, `${id} ${rule.from}`);
          assert.ok(start < end, `${id} ${rule.from}: ${start} is before ${end}`);
        }
      }
      // A day with no hours must say why; a day with hours carries no closure text.
      if (!rule.week && !rule.hours.length) assert.ok(/^closed\b/i.test(rule.status) || rule.status === api.VERIFY, `${id} ${rule.from}`);
      if (rule.week || rule.hours.length) assert.equal(rule.status, null, `${id} ${rule.from}`);
    }
  }
  // Every venue on the site has an answer for the break.
  assert.deepEqual(catalogIds.filter(id => !api.RULES[id]), []);
});

test('the winter 2026-27 table matches what the official pages published', () => {
  const at = (id, day) => plain(api.resolve(id, day));
  // Columbia Dining: John Jay serves brunch and dinner over the break, closed New Year's Day.
  assert.deepEqual(at('johnjay', '2026-12-30'), { intervals: [['11:00', '14:30'], ['16:00', '19:00']], status: null });
  assert.deepEqual(at('johnjay', '2027-01-01'), { intervals: [], status: 'Closed for holiday' });
  assert.deepEqual(at('johnjay', '2027-01-12'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('jjs', '2027-01-10'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('jjs', '2027-01-11'), { intervals: [['11:00', '19:00']], status: null });
  assert.deepEqual(at('ferris', '2027-01-14'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('ferris', '2027-01-15'), { intervals: [['11:00', '19:00']], status: null });
  assert.equal(api.resolve('johnjay', '2027-01-19'), null, 'normal hours resume January 19');
  // Libraries.
  assert.deepEqual(at('butler', '2026-12-30'), { intervals: [['09:00', '17:00']], status: null });
  assert.deepEqual(at('butler', '2026-12-31'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('butler', '2027-01-08'), { intervals: [['09:00', '19:00']], status: null });
  assert.deepEqual(at('butler', '2027-01-10'), { intervals: [], status: null }, 'a Sunday inside a weekly rule is an ordinary closed day');
  assert.deepEqual(at('butler', '2027-01-19'), { intervals: [['09:00', '24:00']], status: null });
  assert.deepEqual(at('lehman', '2027-01-04'), { intervals: [['09:00', '17:00']], status: null });
  assert.deepEqual(at('noco', '2027-01-20'), { intervals: [], status: 'Closed for renovation' });
  assert.deepEqual(at('milstein', '2027-01-05'), { intervals: [['10:00', '18:00']], status: null });
  // Fitness.
  assert.deepEqual(at('dodge', '2027-01-01'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('dodge', '2027-01-02'), { intervals: [['08:00', '20:00']], status: null });
  assert.deepEqual(at('dodge', '2027-01-04'), { intervals: [['06:00', '22:00']], status: null });
  assert.deepEqual(at('uris-pool', '2027-01-10'), { intervals: [], status: 'Closed for winter break' });
  assert.deepEqual(at('barnard-fitness', '2027-01-09'), { intervals: [['10:00', '14:30']], status: null });
  // Student life: the mail center's holiday closures win over its weekday break hours.
  assert.deepEqual(at('mail-center', '2026-12-30'), { intervals: [['10:00', '18:00']], status: null });
  assert.deepEqual(at('mail-center', '2026-12-31'), { intervals: [], status: 'Closed for holiday' });
  assert.deepEqual(at('lerner', '2027-01-09'), { intervals: [['09:00', '17:00']], status: null });
  assert.deepEqual(at('medical', '2026-12-30'), { intervals: [], status: 'Closed for winter break' });
  // Nothing is invented where the official page publishes no break hours.
  for (const id of ['joe-noco', 'joe-journalism', 'joe-dodge', 'brewpunk']) {
    assert.deepEqual(at(id, '2027-01-05'), { intervals: [], status: 'Hours need verification' });
  }
  assert.deepEqual(at('bookstore', '2027-01-06'), { intervals: [], status: 'Hours need verification' });
  assert.deepEqual(at('cafe-east', '2027-01-06'), { intervals: [], status: 'Hours need verification' });
});

test('apply writes seven dated days and keeps regular hours outside the table', () => {
  const hall = { id: 'hall', cat: 'dining', hours: regularWeek() };
  const other = { id: 'other', cat: 'dining', hours: regularWeek() };
  // Wednesday December 30: Wed and Thu have break hours; Fri-Sun fall in a gap; Mon and Tue are in the weekly rule.
  assert.deepEqual(plain(api.apply([hall, other], '2026-12-30', RULES)), ['hall']);
  assert.deepEqual(plain(hall.hours), {
    0: [['10:00', '20:00']], 1: [['09:00', '17:00']], 2: [['09:00', '17:00']],
    3: [['11:00', '14:30'], ['16:00', '19:00']], 4: [['11:00', '14:30'], ['16:00', '19:00']],
    5: [['08:00', '22:00']], 6: [['10:00', '20:00']],
  });
  assert.deepEqual(plain(hall.previousDayHours), { dow: 2, intervals: [['11:00', '14:30'], ['16:00', '19:00']] });
  assert.equal(api.inForce(hall), true);
  assert.equal(api.statusFor(hall, 3), null, 'an open break day has no closure text');
  assert.equal(api.statusFor(hall, 5), undefined, 'a day outside the table defers to the venue');
  assert.deepEqual(plain(other.hours), regularWeek(), 'a venue with no rules is untouched');
  assert.equal(api.statusFor(other, 3), undefined);
});

test('closure and verification text come from the table while it is in force', () => {
  const hall = { id: 'hall', cat: 'dining', hours: regularWeek() };
  const cafe = { id: 'cafe', cat: 'cafe', hours: regularWeek() };
  api.apply([hall, cafe], '2026-12-24', RULES);
  assert.deepEqual(plain(hall.hours[4]), []);
  assert.equal(api.statusFor(hall, 4), 'Closed for winter break');
  assert.equal(api.statusFor(cafe, 4), 'Hours need verification');
  assert.equal(api.summary([hall, cafe], ['dining']), 'winter break hours, checked Dec 30');
  assert.equal(api.summary([hall, cafe], ['fitness']), '');
  // Yesterday (December 23) is before the table, so it stays the regular Wednesday.
  assert.deepEqual(plain(hall.previousDayHours), { dow: 3, intervals: [['08:00', '22:00']] });
});

test('live hours take over: the table stops answering once venue.hours is replaced', () => {
  const hall = { id: 'hall', cat: 'dining', hours: regularWeek() };
  api.apply([hall], '2026-12-24', RULES);
  Object.assign(hall, { hours: { 4: [['07:00', '21:00']] }, sourceStatuses: { 4: null } });
  assert.equal(api.inForce(hall), false);
  assert.equal(api.statusFor(hall, 4), undefined);
  assert.equal(api.summary([hall], ['dining']), '');
  // A page left open past midnight does not put break hours back over live ones.
  assert.deepEqual(plain(api.refresh([hall], '2026-12-25', RULES)), []);
  assert.deepEqual(plain(hall.hours), { 4: [['07:00', '21:00']] });
});

test('refresh moves a venue still on the table to the next day from its regular hours', () => {
  const hall = { id: 'hall', cat: 'dining', hours: regularWeek() };
  api.apply([hall], '2026-12-30', RULES);
  assert.deepEqual(plain(api.refresh([hall], '2026-12-31', RULES)), ['hall']);
  // Thursday is the last dated break day; Wednesday is now January 6, outside the weekly rule's Mon/Tue, so closed.
  assert.deepEqual(plain(hall.hours[4]), [['11:00', '14:30'], ['16:00', '19:00']]);
  assert.deepEqual(plain(hall.hours[3]), []);
  assert.deepEqual(plain(hall.hours[5]), [['08:00', '22:00']], 'January 1 is in a gap, so the regular Friday shows');
});

test('after the last date the table does nothing, except to say yesterday was a break day', () => {
  const hall = { id: 'hall', cat: 'dining', hours: regularWeek() };
  assert.deepEqual(plain(api.apply([hall], '2027-01-11', RULES)), []);
  assert.deepEqual(plain(hall.hours), regularWeek());
  assert.equal(hall.breakHours, undefined);
  // January 10 is a Sunday the weekly rule leaves out: closed, not the regular Sunday 10-8.
  assert.deepEqual(plain(hall.previousDayHours), { dow: 0, intervals: [] });

  const later = { id: 'hall', cat: 'dining', hours: regularWeek() };
  assert.deepEqual(plain(api.apply([later], '2027-03-02', RULES)), []);
  assert.equal(later.previousDayHours, undefined);
  assert.ok(api.lastDate() >= '2027-01-18');
});

test('extendPastWeek fills only the days after this Saturday on a live library week', () => {
  const live = { 0: null, 1: [['09:00', '17:00']], 2: [['09:00', '17:00']], 3: [['09:00', '17:00']], 4: null, 5: null, 6: null };
  const butler = { id: 'butler', cat: 'library', hours: { ...live }, sourceStatuses: null };
  // Thursday December 31: Sunday-Wednesday shown on the page are January 3-6.
  assert.deepEqual(plain(api.extendPastWeek([butler], '2026-12-31')), ['butler']);
  assert.deepEqual(plain(butler.hours), {
    0: [], 1: [['09:00', '21:00']], 2: [['09:00', '21:00']], 3: [['09:00', '21:00']], 4: null, 5: null, 6: null,
  });
  assert.equal(api.statusFor(butler, 0), 'Closed for winter break');
  assert.equal(api.statusFor(butler, 4), undefined, 'days in the live week keep the live answer');
  assert.equal(api.summary([butler], ['library']), '', 'the status line still reports live library hours');
});

/** Serves the real page with every live-hours API failing, as during the December 2026 outage. */
async function serveWithFeedsDown(t) {
  const types = { '.js': 'application/javascript', '.png': 'image/png', '.jpg': 'image/jpeg' };
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://local');
    try {
      if (pathname === '/') {
        response.writeHead(200, { 'content-type': 'text/html' });
        return response.end(indexHtml);
      }
      if (pathname.startsWith('/assets/') && !pathname.includes('..')) {
        const body = await readFile(new URL(`.${pathname}`, root));
        response.writeHead(200, { 'content-type': types[pathname.slice(pathname.lastIndexOf('.'))] || 'application/octet-stream' });
        return response.end(body);
      }
    } catch { /* fall through to the error reply */ }
    response.writeHead(pathname.startsWith('/api/') ? 503 : 404);
    response.end('');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

async function pageAt(t, browser, base, instant) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => route.abort());
  await page.clock.setFixedTime(new Date(instant));
  await page.goto(`${base}/`);
  await page.waitForFunction(() => /Verify before you go/.test(document.getElementById('dining-hours-status').textContent));
  await page.locator('button.stat-filter[data-status="all"]').click();
  const row = async id => (await page.locator(`.entry[data-id="${id}"]`).first().innerText()).replace(/\s+/g, ' ').trim();
  return { page, row, errors };
}

test('with live feeds down during the break, the home page shows break hours and not term hours', async t => {
  const base = await serveWithFeedsDown(t);
  const browser = await chromium.launch();
  t.after(() => browser.close());

  await t.test('Wednesday December 30, 3 PM Eastern', async t => {
    const { page, row, errors } = await pageAt(t, browser, base, '2026-12-30T20:00:00Z');
    assert.match(await row('johnjay'), /4 PM – 7 PM.*CLOSED/i, 'between brunch and dinner');
    assert.match(await row('ferris'), /Closed for winter break/);
    assert.match(await row('jjs'), /Closed for winter break/);
    assert.match(await row('butler'), /9 AM – 5 PM.*OPEN/i);
    assert.doesNotMatch(await row('butler'), /24 hours/);
    assert.match(await row('noco'), /Closed for renovation/);
    assert.match(await row('milstein'), /Closed for winter break/);
    assert.match(await row('dodge'), /Closed for winter break/);
    assert.match(await row('lerner'), /Closed for winter break/);
    assert.match(await row('mail-center'), /10 AM – 6 PM/);
    assert.match(await row('joe-noco'), /Hours need verification/);
    assert.match(await page.locator('#dining-hours-status').textContent(), /Dining hours: winter break hours, checked Dec 30 · Verify before you go/);
    assert.match(await page.locator('#library-hours-status').textContent(), /winter break hours/);
    // The week view carries the dated days too.
    await page.locator('.entry[data-id="butler"]').first().click();
    const week = (await page.locator('.entry[data-id="butler"]').first().innerText()).replace(/\s+/g, ' ');
    assert.match(week, /THU · 12\/31 Closed for winter break/i);
    assert.match(week, /MON · 1\/4 9 AM – 9 PM/i);
    assert.deepEqual(errors, []);
  });

  await t.test('Tuesday January 19, 10 AM Eastern: regular hours are back', async t => {
    const { row, errors } = await pageAt(t, browser, base, '2027-01-19T15:00:00Z');
    assert.match(await row('johnjay'), /9:30 AM – 9 PM/);
    assert.match(await row('jjs'), /12 PM – 10 AM/);
    assert.doesNotMatch(await row('jjs'), /OPEN\b(?!S)/, "Monday's break hours do not spill into Tuesday morning");
    assert.match(await row('butler'), /9 AM – 12 AM/, 'Butler reopens at 9 AM and runs through the night');
    assert.match(await row('joe-noco'), /7 AM – 7 PM/);
    assert.deepEqual(errors, []);
  });

  await t.test('March: the table is inert', async t => {
    const { page, row, errors } = await pageAt(t, browser, base, '2027-03-02T17:00:00Z');
    assert.match(await row('butler'), /Open 24 hours/);
    assert.match(await row('noco'), /9 AM – 3 AM/);
    assert.match(await page.locator('#dining-hours-status').textContent(), /Dining hours: embedded fallback · Verify before you go/);
    assert.match(await page.locator('#library-hours-status').textContent(), /Library hours: embedded fallback/);
    assert.deepEqual(errors, []);
  });
});
