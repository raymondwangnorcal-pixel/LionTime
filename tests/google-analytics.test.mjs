import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const MEASUREMENT_ID = 'G-WEZ0QQLSKX';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const loader = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;

test('loads the Google Analytics tag in the head of the main and privacy pages', () => {
  for (const page of ['index.html', 'privacy.html']) {
    const head = read(page).split('</head>')[0];
    assert.ok(head.includes(loader), `${page} should load gtag.js`);
    assert.ok(head.includes(`gtag('config', '${MEASUREMENT_ID}')`), `${page} should configure the property`);
  }
});

test('loads the Google Analytics tag on generated hours pages', () => {
  for (const page of ['hours/index.html', 'hours/butler-library.html', 'hours/dining.html']) {
    assert.ok(read(page).split('</head>')[0].includes(loader), `${page} should load gtag.js`);
  }
});

test('keeps Google Analytics off the crisis and clinical service pages', () => {
  for (const page of [
    'hours/sexual-violence-response.html',
    'hours/counseling-and-psychological-services.html',
    'hours/medical-services.html',
    'hours/alice-health.html',
  ]) {
    const html = read(page);
    assert.match(html, /noindex/);
    assert.ok(!html.includes('googletagmanager.com'), `${page} should not load gtag.js`);
  }
});

test('discloses Google Analytics in the privacy policy', () => {
  const privacy = read('privacy.html');
  assert.match(privacy, /Google Analytics/);
  assert.match(privacy, /cookies/i);
});
