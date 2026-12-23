import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexUrl = new URL('../index.html', import.meta.url);
const previewUrl = new URL('../assets/lionhour-social-hero-v7.png', import.meta.url);

function metaContent(html, attribute, value) {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(`<meta\\s+${attribute}="${escaped}"\\s+content="([^"]+)"`));
  return match?.[1];
}

test('publishes the V7 social hero with its real dimensions', async () => {
  const [html, image] = await Promise.all([
    readFile(indexUrl, 'utf8'),
    readFile(previewUrl),
  ]);

  assert.equal(
    metaContent(html, 'property', 'og:image'),
    'https://lionhour.com/assets/lionhour-social-hero-v7.png',
  );
  assert.equal(
    metaContent(html, 'name', 'twitter:image'),
    'https://lionhour.com/assets/lionhour-social-hero-v7.png',
  );
  assert.equal(metaContent(html, 'property', 'og:image:width'), '1730');
  assert.equal(metaContent(html, 'property', 'og:image:height'), '909');
  assert.equal(image.readUInt32BE(16), 1730);
  assert.equal(image.readUInt32BE(20), 909);
});

test('the Rides page has its own link preview, separate from the home page', async () => {
  const [html, home, image] = await Promise.all([
    readFile(new URL('../rides.html', import.meta.url), 'utf8'),
    readFile(indexUrl, 'utf8'),
    readFile(new URL('../assets/lionhour-rides-preview.png', import.meta.url)),
  ]);
  const preview = 'https://lionhour.com/assets/lionhour-rides-preview.png';
  assert.equal(metaContent(html, 'property', 'og:image'), preview);
  assert.equal(metaContent(html, 'name', 'twitter:image'), preview);
  assert.equal(metaContent(html, 'name', 'twitter:card'), 'summary_large_image');
  assert.equal(metaContent(html, 'property', 'og:url'), 'https://lionhour.com/rides');
  assert.match(metaContent(html, 'property', 'og:title'), /Share an Uber to the airport/);
  assert.ok(metaContent(html, 'property', 'og:description').length > 40);
  assert.ok(metaContent(html, 'property', 'og:image:alt'));

  // The declared size is the file's real size, and it is the 1.91:1 shape link previews expect.
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
  assert.equal(metaContent(html, 'property', 'og:image:width'), '1200');
  assert.equal(metaContent(html, 'property', 'og:image:height'), '630');
  assert.ok(image.length < 1_000_000, 'small enough for messaging apps to fetch');

  assert.notEqual(metaContent(home, 'property', 'og:image'), preview, 'the home page keeps its own image');
});
