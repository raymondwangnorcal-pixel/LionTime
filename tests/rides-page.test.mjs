import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { chromium } from 'playwright';
import { addDays, easternDate } from '../lib/rides-rules.js';
import { createHarness } from './helpers/rides-harness.mjs';

const root = new URL('../', import.meta.url);
const ridesHtml = readFileSync(new URL('rides.html', root), 'utf8');
const indexHtml = readFileSync(new URL('index.html', root), 'utf8');
const sitemap = readFileSync(new URL('sitemap.xml', root), 'utf8');
const vercel = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8'));

const POSTER = { name: 'Priya', email: 'pk1234@columbia.edu', phone: '212-555-0101' };
const RIDER = { name: 'Maya', email: 'mr5678@barnard.edu', phone: '646-555-0102' };

/** Serves the real page and the real Rides service, with storage and email kept in memory. */
async function serve(t, harness) {
  const requested = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://local');
    requested.push(url.pathname);
    const send = (status, type, body) => { response.writeHead(status, { 'content-type': type }); response.end(body); };
    if (url.pathname === '/rides') return send(200, 'text/html', ridesHtml);
    if (url.pathname === '/') return send(200, 'text/html', indexHtml);
    if (url.pathname === '/assets/rides.js') return send(200, 'application/javascript', await readFile(new URL('assets/rides.js', root)));
    if (url.pathname === '/_vercel/insights/script.js') return send(200, 'application/javascript', '');
    if (url.pathname === '/api/rides') {
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const result = await harness.service.handle({ method: request.method, body: raw ? JSON.parse(raw) : undefined, ip: '203.0.113.7' });
      return send(result.status, 'application/json', JSON.stringify(result.body));
    }
    return send(404, 'text/plain', 'not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}`, requested };
}

async function fillContact(page, person) {
  await page.getByLabel('First name').fill(person.name);
  await page.getByLabel('Columbia or Barnard email').fill(person.email);
  await page.getByLabel('Phone').fill(person.phone);
}

test('Rides is its own page and leaves the existing site alone', () => {
  assert.deepEqual(vercel.functions['api/rides.js'], { maxDuration: 10 });
  assert.equal(indexHtml.match(/rides/gi).length, 2, 'index.html mentions Rides only in its tab');
  assert.match(indexHtml, /<a class="cat-tab" href="\/rides">Rides<\/a>/);
  assert.ok(!/googletagmanager|gtag\(/.test(ridesHtml), 'no Google Analytics on the Rides page');
  assert.ok(!/noindex/.test(ridesHtml), 'the Rides page is open to search now that the tab is live');
  assert.match(sitemap, /<loc>https:\/\/lionhour\.com\/rides<\/loc>/);
  assert.match(ridesHtml, /href="\/privacy\.html">Privacy Policy<\/a>/);
});

test('a poster and a rider can match from start to finish in a real browser', async (t) => {
  const harness = createHarness({ startMs: Date.now() });
  const { base, requested } = await serve(t, harness);
  const tripDate = addDays(easternDate(Date.now()), 3);

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const outside = [];
  const newPage = async () => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('request', request => { if (!request.url().startsWith(base)) outside.push(request.url()); });
    page.on('pageerror', error => { throw error; });
    return page;
  };

  /* ── Poster posts a trip ── */
  const poster = await newPage();
  await poster.goto(`${base}/rides`);
  await poster.getByRole('heading', { name: 'Share an Uber' }).waitFor();
  await poster.getByText('No trips to the airports yet.').waitFor();
  await poster.getByRole('button', { name: 'Post a trip' }).click();
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('alert').getByText('Fill in every field marked with a red asterisk.').waitFor();

  assert.equal(await poster.getByLabel('Your bags').count(), 0, 'no bags field');
  assert.equal(await poster.getByLabel('Flexible by').count(), 0, 'no flexibility field');

  /* A day or time that has already passed is stopped in the form, before anything is sent. */
  const today = easternDate(Date.now());
  const sentBefore = requested.filter(path => path === '/api/rides').length;
  await poster.getByLabel('Meet at').selectOption('116th and Broadway');
  await fillContact(poster, POSTER);
  await poster.getByLabel('Day').fill(addDays(today, -1));
  await poster.getByLabel('Leave campus at').fill('09:00');
  await poster.getByRole('alert').getByText('That day has already passed. Pick today or a later day.').waitFor();
  assert.equal(await poster.getByLabel('Day').getAttribute('aria-invalid'), 'true');
  assert.equal(await poster.getByLabel('Day').getAttribute('min'), today, 'the date picker starts at today');
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('alert').getByText('That day has already passed. Pick today or a later day.').waitFor();
  await poster.getByLabel('Day').fill(today);
  await poster.getByLabel('Leave campus at').fill('00:00');
  await poster.getByRole('alert').getByText('That time has already passed today. Pick a later time.').waitFor();
  assert.equal(await poster.getByLabel('Leave campus at').getAttribute('aria-invalid'), 'true');
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('alert').getByText('That time has already passed today. Pick a later time.').waitFor();
  assert.equal(requested.filter(path => path === '/api/rides').length, sentBefore, 'nothing was sent for a past day or time');
  assert.equal(await poster.getByRole('heading', { name: 'Post a trip' }).count(), 1, 'still on the form');

  await poster.getByLabel('Day').fill(tripDate);
  await poster.getByLabel('Leave campus at').fill('09:00');
  assert.equal(await poster.getByText('has already passed').count(), 0, 'the warning clears once the day is fine');
  await poster.getByLabel('Meet at').selectOption('116th and Broadway');
  await poster.getByRole('group', { name: 'Open spots' }).getByRole('button', { name: '1' }).click();
  await poster.getByLabel('Note (optional)').fill('Terminal 4');
  await fillContact(poster, { ...POSTER, email: 'pk1234@gmail.com' });
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('alert').getByText('Use an email ending in columbia.edu or barnard.edu.').waitFor();
  assert.equal(await poster.getByLabel('Day').inputValue(), tripDate, 'the form keeps what was typed');

  await poster.getByLabel('Columbia or Barnard email').fill(POSTER.email);
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('heading', { name: 'Check your email' }).waitFor();
  await poster.getByLabel('Code').fill('12');
  await poster.getByRole('button', { name: 'Confirm and post trip' }).click();
  await poster.getByRole('alert').getByText('Enter all 6 digits from the email.').waitFor();
  await poster.getByLabel('Code').fill(harness.lastCode(POSTER.email));
  await poster.getByRole('button', { name: 'Confirm and post trip' }).click();
  await poster.getByText('Your trip is posted.').waitFor();
  await poster.getByRole('heading', { name: 'Your trip to JFK' }).waitFor();
  await poster.getByText('No requests yet.').waitFor();

  /* ── Rider browses and asks to join ── */
  const rider = await newPage();
  await rider.goto(`${base}/rides`);
  await rider.getByRole('heading', { name: '9:00 AM to JFK' }).waitFor();
  const listText = await rider.locator('main').innerText();
  assert.ok(!listText.includes(POSTER.email) && !listText.includes(POSTER.phone), 'the list shows no contact details');
  assert.match(listText, /Posted by Priya/);
  assert.match(listText, /1 spot left/);

  await rider.getByRole('button', { name: /Ask to join Priya/ }).click();
  await rider.getByRole('heading', { name: "Ask to join Priya's ride" }).waitFor();
  assert.match(await rider.locator('.chosen').innerText(), /Columbia to\s+JFK[\s\S]*9:00 AM[\s\S]*116th and Broadway[\s\S]*Terminal 4/);
  await fillContact(rider, RIDER);
  await rider.getByLabel('Note to Priya (optional)').fill('Carry-on only');
  await rider.getByRole('button', { name: "Ask to join Priya's ride" }).click();
  await rider.getByRole('heading', { name: 'Check your email' }).waitFor();
  await rider.getByLabel('Code').fill(harness.lastCode(RIDER.email));
  await rider.getByRole('button', { name: 'Confirm and ask to join' }).click();
  await rider.getByText('Request sent.').waitFor();
  await rider.locator('.badge', { hasText: 'Requested' }).waitFor();

  /* ── Poster comes back later, sees the rider's details, accepts ── */
  await poster.goto(`${base}/rides`);
  await poster.getByText('Posted by you').waitFor();
  await poster.getByRole('button', { name: 'See requests' }).first().click();
  await poster.getByRole('link', { name: RIDER.email }).waitFor();
  await poster.getByRole('link', { name: RIDER.phone }).waitFor();
  await poster.getByText('Carry-on only').waitFor();
  await poster.getByRole('button', { name: 'Accept' }).click();
  await poster.getByText('Maya now has your contact details too.').waitFor();
  await poster.getByText('Car is full').waitFor();

  /* ── Rider sees the poster's details only now, then withdraws ── */
  await rider.getByRole('button', { name: 'See request' }).first().click();
  await rider.getByText("You're in.").waitFor();
  await rider.getByRole('link', { name: POSTER.email }).waitFor();
  await rider.getByRole('link', { name: POSTER.phone }).waitFor();
  await rider.getByRole('button', { name: 'Withdraw my request' }).click();
  await rider.getByRole('button', { name: 'Yes, withdraw' }).click();
  await rider.getByText('You withdrew this request.').waitFor();
  assert.equal(await rider.getByRole('link', { name: POSTER.email }).count(), 0);

  /* ── The emailed private link opens the same page on a new device and hides its secret ── */
  const emailed = harness.outbox.find(mail => mail.to === POSTER.email).text.match(/https:\/\/lionhour\.test(\/rides#manage=\S+)/)[1];
  const laptop = await newPage();
  await laptop.goto(`${base}${emailed}`);
  await laptop.getByRole('heading', { name: 'Your trip to JFK' }).waitFor();
  await laptop.getByText('Withdrew their request').waitFor();
  assert.equal(new URL(laptop.url()).hash, '', 'the private link is removed from the address bar');
  await laptop.getByRole('button', { name: 'Cancel this trip' }).click();
  await laptop.getByRole('button', { name: 'Yes, cancel it' }).click();
  await laptop.getByText('You cancelled this trip.').waitFor();
  assert.equal((await harness.list()).trips.length, 0);

  /* ── A link that no longer works says so plainly ── */
  await laptop.goto(`${base}/rides#manage=abcdefgh.wrongtoken`);
  await laptop.getByText("This link doesn't work any more.").waitFor();

  assert.deepEqual(outside, [], 'the page talks to nothing but LionHour');
  assert.ok(requested.includes('/_vercel/insights/script.js'));
  assert.equal(await rider.locator('#rides-ad a').count(), 1, 'the sponsor banner is copied from the home page');
});

test('before Rides is switched on, the page loads and says it is not open yet', async (t) => {
  const harness = createHarness({ enabled: false, startMs: Date.now() });
  const { base } = await serve(t, harness);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`${base}/rides`);
  await page.getByText("Rides isn't open yet.").waitFor();
  assert.equal(await page.getByRole('button', { name: 'Post a trip' }).count(), 0);
});

test('the privacy policy says what Rides collects, who sees it, and when it is deleted', () => {
  const privacy = readFileSync(new URL('privacy.html', root), 'utf8');
  assert.match(privacy, /<h2>LionHour Rides<\/h2>/);
  assert.match(privacy, /first name, your Columbia or Barnard email address, your phone number/);
  assert.match(privacy, /the person who posted it sees your first name, email address, phone number and note right away/);
  assert.match(privacy, /deleted automatically at the end of the day after the trip/);
  assert.match(privacy, /Resend/);
  assert.match(privacy, /does not load Google Analytics/);
});
