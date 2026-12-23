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

  const privateLink = (to, kind) => [...harness.outbox].reverse().find(mail => mail.to === to && mail.text.includes(`#${kind}=`))
    .text.match(new RegExp(`https://lionhour\\.test(/rides#${kind}=\\S+)`))[1];
  const apiCalls = () => requested.filter(path => path === '/api/rides').length;

  /* ── Poster posts a trip, one screen at a time ── */
  const poster = await newPage();
  await poster.goto(`${base}/rides`);
  await poster.getByRole('heading', { name: 'Share an Uber' }).waitFor();
  await poster.getByText('No trips to the airports yet.').waitFor();
  await poster.getByRole('button', { name: 'Post a trip' }).click();

  // Screen 1: only direction and airport.
  await poster.getByRole('list', { name: 'Step 1 of 3' }).waitFor();
  assert.deepEqual(await poster.locator('form label, form .field > span').allInnerTexts().then(all => all.map(text => text.replace(/\s*\*$/, '').trim())), ['Direction', 'Airport']);
  // Back sits opposite Next. On the first screen it returns to the list.
  assert.deepEqual(await poster.locator('.form-foot button').allInnerTexts(), ['Back', 'Next']);
  await poster.locator('.form-foot').getByRole('button', { name: 'Back' }).click();
  await poster.getByRole('heading', { name: 'Share an Uber' }).waitFor();
  await poster.getByRole('button', { name: 'Post a trip' }).click();
  await poster.getByRole('list', { name: 'Step 1 of 3' }).waitFor();

  // Nothing is picked for the person, and Next waits until both are chosen.
  assert.equal(await poster.locator('.choice[aria-pressed="true"]').count(), 0, 'no direction or airport is preselected');
  await poster.getByRole('button', { name: 'Next' }).click();
  await poster.getByRole('alert').getByText('Choose a direction and an airport.').waitFor();
  await poster.getByRole('button', { name: 'From the airport' }).click();
  await poster.getByRole('alert').getByText('Choose an airport.').waitFor();
  await poster.getByRole('button', { name: 'Next' }).click();
  await poster.getByRole('list', { name: 'Step 1 of 3' }).waitFor();
  await poster.getByRole('button', { name: 'Newark' }).click();
  assert.equal(await poster.getByRole('alert').count(), 0, 'the reminder clears once both are chosen');
  await poster.getByRole('button', { name: 'Next' }).click();

  // Screen 2 for an airport-to-campus trip asks for the terminal; going back keeps the choices.
  await poster.getByRole('list', { name: 'Step 2 of 3' }).waitFor();
  await poster.getByText('Newark to Columbia').waitFor();
  assert.deepEqual(await poster.getByLabel('Terminal').locator('option').allInnerTexts(), ['Choose…', 'Terminal A', 'Terminal B', 'Terminal C']);
  await poster.getByRole('button', { name: 'Back' }).first().click(); // the arrow at the top
  await poster.getByRole('list', { name: 'Step 1 of 3' }).waitFor();
  assert.equal(await poster.getByRole('button', { name: 'Newark' }).getAttribute('aria-pressed'), 'true');
  await poster.getByRole('button', { name: 'To the airport' }).click();
  await poster.getByRole('button', { name: 'JFK' }).click();
  await poster.getByRole('button', { name: 'Next' }).click();

  // Screen 2 for a campus-to-airport trip: day, time, open spots, note. No meeting place.
  await poster.getByText('Columbia to JFK').waitFor();
  assert.deepEqual(await poster.locator('form label, form .field > span').allInnerTexts().then(all => all.map(text => text.replace(/\s*\*$/, '').trim())), ['Day', 'Leave campus at', 'Open spots', 'Note (optional)']);
  for (const gone of ['Meet at', 'Terminal', 'Your bags', 'Flexible by']) assert.equal(await poster.getByLabel(gone).count(), 0, `no ${gone} field`);
  await poster.getByRole('button', { name: 'Next' }).click();
  await poster.getByRole('alert').getByText('Fill in every field marked with a red asterisk.').waitFor();

  /* A day or time that has already passed is stopped on this screen. */
  const today = easternDate(Date.now());
  const sentBefore = apiCalls();
  await poster.getByLabel('Day').fill(addDays(today, -1));
  await poster.getByLabel('Leave campus at').fill('09:00');
  await poster.getByRole('alert').getByText('That day has already passed. Pick today or a later day.').waitFor();
  assert.equal(await poster.getByLabel('Day').getAttribute('aria-invalid'), 'true');
  assert.equal(await poster.getByLabel('Day').getAttribute('min'), today, 'the date picker starts at today');
  await poster.getByRole('button', { name: 'Next' }).click();
  await poster.getByRole('alert').getByText('That day has already passed. Pick today or a later day.').waitFor();
  await poster.getByLabel('Day').fill(today);
  await poster.getByLabel('Leave campus at').fill('00:00');
  await poster.getByRole('alert').getByText('That time has already passed today. Pick a later time.').waitFor();
  await poster.getByRole('button', { name: 'Next' }).click();
  await poster.getByRole('list', { name: 'Step 2 of 3' }).waitFor();
  await poster.getByRole('alert').getByText('That time has already passed today. Pick a later time.').waitFor();

  await poster.getByLabel('Day').fill(tripDate);
  await poster.getByLabel('Leave campus at').fill('09:00');
  assert.equal(await poster.getByText('has already passed').count(), 0, 'the warning clears once the day is fine');
  await poster.getByRole('group', { name: 'Open spots' }).getByRole('button', { name: '1' }).click();
  await poster.getByLabel('Note (optional)').fill('Terminal 4');
  await poster.getByRole('button', { name: 'Next' }).click();

  // Screen 3: name, email, phone. The email must end in columbia.edu or barnard.edu; there is no code.
  await poster.getByRole('list', { name: 'Step 3 of 3' }).waitFor();
  assert.deepEqual(await poster.locator('form label').allInnerTexts().then(all => all.map(text => text.replace(/\s*\*$/, '').trim())), ['First name', 'Columbia or Barnard email', 'Phone']);
  assert.deepEqual(await poster.locator('.form-foot button').allInnerTexts(), ['Back', 'Post trip']);
  await poster.getByText('9:00 AM · 1 open spot').waitFor();
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByRole('alert').getByText('Fill in every field marked with a red asterisk.').waitFor();
  for (const wrong of ['pk1234@gmail.com', 'pk1234@columbia.edu.evil.com', 'pk1234@notcolumbia.edu']) {
    await fillContact(poster, { ...POSTER, email: wrong });
    await poster.getByRole('button', { name: 'Post trip' }).click();
    await poster.getByRole('alert').getByText('Use an email ending in columbia.edu or barnard.edu.').waitFor();
  }
  assert.equal(apiCalls(), sentBefore, 'nothing was sent for a past time or a wrong address');
  await poster.locator('.form-foot').getByRole('button', { name: 'Back' }).click(); // the button beside Post trip
  assert.equal(await poster.getByLabel('Day').inputValue(), tripDate, 'going back keeps what was typed');
  await poster.getByRole('button', { name: 'Next' }).click();

  await poster.getByLabel('Columbia or Barnard email').fill(POSTER.email);
  await poster.getByRole('button', { name: 'Post trip' }).click();
  await poster.getByText('Your trip is posted.').waitFor();
  await poster.getByText(`We emailed a private link to ${POSTER.email}.`).waitFor();
  assert.equal(await poster.getByText('Check your email', { exact: true }).count(), 0, 'no code screen');
  await poster.getByRole('heading', { name: '9:00 AM to JFK' }).waitFor();
  await poster.getByText('Posted by you').waitFor();
  assert.equal(await poster.getByRole('button', { name: 'See requests' }).count(), 0, 'the browser that posted cannot open the trip');
  const manageToken = privateLink(POSTER.email, 'manage').split('.').pop();
  assert.ok(!JSON.stringify(await poster.evaluate(() => ({ ...localStorage }))).includes(manageToken), 'and does not hold its private link');
  assert.equal(await poster.getByRole('button', { name: /^Cancel your .* trip$/ }).count(), 1, 'but it can cancel its own trip');

  /* ── Rider browses and asks to join, with no code ── */
  const rider = await newPage();
  await rider.goto(`${base}/rides`);
  await rider.getByRole('heading', { name: '9:00 AM to JFK' }).waitFor();
  const listText = await rider.locator('main').innerText();
  assert.ok(!listText.includes(POSTER.email) && !listText.includes(POSTER.phone), 'the list shows no contact details');
  assert.match(listText, /Posted by Priya/);
  assert.match(listText, /1 spot left/);
  assert.ok(!/Meet at/.test(listText), 'a campus-to-airport trip lists no meeting place');
  assert.equal(await rider.getByRole('button', { name: /Cancel/ }).count(), 0, "nobody else can cancel someone's trip");

  await rider.getByRole('button', { name: /Ask to join Priya/ }).click();
  await rider.getByRole('heading', { name: "Ask to join Priya's ride" }).waitFor();
  assert.match(await rider.locator('.chosen').innerText(), /Columbia to\s+JFK[\s\S]*9:00 AM[\s\S]*Terminal 4/);
  await fillContact(rider, { ...RIDER, email: 'mr5678@nyu.edu' });
  await rider.getByRole('button', { name: "Ask to join Priya's ride" }).click();
  await rider.getByRole('alert').getByText('Use an email ending in columbia.edu or barnard.edu.').waitFor();
  await fillContact(rider, RIDER);
  await rider.getByLabel('Note to Priya (optional)').fill('Carry-on only');
  await rider.getByRole('button', { name: "Ask to join Priya's ride" }).click();
  await rider.getByText('Request sent.').waitFor();
  await rider.locator('.badge', { hasText: 'Requested' }).waitFor();
  assert.match(await rider.getByRole('region', { name: 'Your trips and requests' }).innerText(), /9:00 AM to JFK[\s\S]*We emailed you a link to your request/);
  assert.equal(await rider.getByRole('button', { name: 'See request' }).count(), 0, 'the rider gets their link by email, not in the browser');

  /* ── Poster opens the emailed link, sees the rider's details, accepts ── */
  await poster.goto(`${base}${privateLink(POSTER.email, 'manage')}`);
  await poster.getByRole('heading', { name: 'Your trip to JFK' }).waitFor();
  await poster.getByRole('link', { name: RIDER.email }).waitFor();
  await poster.getByRole('link', { name: RIDER.phone }).waitFor();
  await poster.getByText('Carry-on only').waitFor();
  await poster.getByRole('button', { name: 'Accept' }).click();
  await poster.getByText('Maya now has your contact details too.').waitFor();
  await poster.getByText('Car is full').waitFor();
  // Having opened the link once, this browser can get back to the trip from the list.
  await poster.goto(`${base}/rides`);
  await poster.getByRole('button', { name: 'See requests' }).first().waitFor();

  /* ── Rider opens their emailed link, sees the poster's details only now, then withdraws ── */
  assert.ok(harness.outbox.at(-1).to === RIDER.email && harness.outbox.at(-1).text.includes(POSTER.phone), 'the acceptance email carries the contact');
  await rider.goto(`${base}${privateLink(RIDER.email, 'request')}`);
  await rider.getByText("You're in.").waitFor();
  await rider.getByRole('link', { name: POSTER.email }).waitFor();
  await rider.getByRole('link', { name: POSTER.phone }).waitFor();
  await rider.getByRole('button', { name: 'Withdraw my request' }).click();
  await rider.getByRole('button', { name: 'Yes, withdraw' }).click();
  await rider.getByText('You withdrew this request.').waitFor();
  assert.equal(await rider.getByRole('link', { name: POSTER.email }).count(), 0);

  /* ── The emailed private link opens the same page on a new device and hides its secret ── */
  const laptop = await newPage();
  await laptop.goto(`${base}${privateLink(POSTER.email, 'manage')}`);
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

test('a poster can cancel their own trip straight from the Rides page', async (t) => {
  const harness = createHarness({ startMs: Date.now() });
  const { base } = await serve(t, harness);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  page.on('pageerror', error => { throw error; });
  const tripDate = addDays(easternDate(Date.now()), 2);

  const postTrip = async (time) => {
    await page.getByRole('button', { name: 'Post a trip' }).click();
    assert.equal(await page.locator('.choice[aria-pressed="true"]').count(), 0, 'each new post starts with nothing picked');
    await page.getByRole('button', { name: 'To the airport' }).click();
    await page.getByRole('button', { name: 'JFK' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByLabel('Day').fill(tripDate);
    await page.getByLabel('Leave campus at').fill(time);
    await page.getByRole('button', { name: 'Next' }).click();
    await fillContact(page, POSTER);
    await page.getByRole('button', { name: 'Post trip' }).click();
    await page.getByText('Your trip is posted.').waitFor();
  };

  await page.goto(`${base}/rides`);
  await postTrip('09:00');
  await postTrip('15:30');
  await harness.joinTrip((await harness.list()).trips[0].id);

  // "Yours" is the one place to act on this browser's trips. The list only marks them.
  const yours = page.getByRole('region', { name: 'Your trips and requests' });
  assert.equal(await yours.locator('button', { hasText: 'Cancel trip' }).count(), 2);
  assert.equal(await page.locator('.trip button').count(), 0, 'your own trips offer no Ask to join, and no second Cancel');
  assert.equal(await page.locator('.trip .badge', { hasText: 'Your trip' }).count(), 2);
  assert.match(await yours.innerText(), /9:00 AM to JFK[\s\S]*Requests come by email/);

  // Cancelling asks first, and "Keep it" changes nothing.
  await yours.locator('.mine-item', { hasText: '9:00 AM to JFK' }).locator('button', { hasText: 'Cancel trip' }).click();
  await yours.getByText(/Cancel your 9:00 AM to JFK/).waitFor();
  await page.getByRole('button', { name: 'Keep it' }).click();
  assert.equal((await harness.list()).trips.length, 2);

  await yours.locator('.mine-item', { hasText: '9:00 AM to JFK' }).locator('button', { hasText: 'Cancel trip' }).click();
  await page.getByRole('button', { name: 'Yes, cancel it' }).click();
  await page.getByText('Your trip is cancelled.').waitFor();
  assert.deepEqual((await harness.list()).trips.map(trip => trip.time), ['15:30']);
  assert.equal(await page.getByRole('heading', { name: '9:00 AM to JFK' }).count(), 0);
  assert.match(harness.outbox.at(-1).subject, /cancelled/, 'the rider who asked is told');
  assert.equal(harness.outbox.at(-1).to, RIDER.email);

  // The other one goes the same way, and stays gone after a reload.
  await yours.locator('button', { hasText: 'Cancel trip' }).click();
  await yours.getByText(/Cancel your 3:30 PM to JFK/).waitFor();
  await yours.getByRole('button', { name: 'Yes, cancel it' }).click();
  await page.getByText('Your trip is cancelled.').waitFor();
  assert.equal((await harness.list()).trips.length, 0);
  await page.reload();
  await page.getByText('No trips to the airports yet.').waitFor();
  assert.equal(await page.getByRole('button', { name: /Cancel/ }).count(), 0);
});

test('the Rides header lines up with the home page header', async (t) => {
  const harness = createHarness({ startMs: Date.now() });
  const { base } = await serve(t, harness);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const measure = async (path, width) => {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    await page.route('**/*.png', route => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.alloc(0) }));
    await page.goto(`${base}${path}`);
    await page.locator('.site-title').waitFor();
    if (path === '/rides') await page.locator('#rides-ad a').waitFor();
    const box = async selector => { const b = await page.locator(selector).first().boundingBox(); return [b.x, b.y, b.width, b.height].map(Math.round); };
    const result = { header: await box('.header'), title: await box('.site-title'), ad: await box(path === '/' ? '.desktop-ad-slot' : '#rides-ad'), links: await box('.header-actions') };
    await page.close();
    return result;
  };
  for (const width of [1280, 760, 390]) {
    assert.deepEqual(await measure('/rides', width), await measure('/', width), `title, banner and links sit in the same places at ${width}px`);
  }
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
