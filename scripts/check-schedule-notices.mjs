#!/usr/bin/env node
/**
 * After a scrape has published, look for dated schedule notices on the pages it read
 * that the site is not reflecting, and add them to the run's manifest as
 * `unparsed-notice` entries for the autofix (docs/automated-fix.md §2a, DEC-0104).
 *
 *   node scripts/check-schedule-notices.mjs --category student-services \
 *     --evidence-dir "$RUNNER_TEMP/scrape/student-services" --base-url https://lionhour.com
 *
 * Reads   <evidence-dir>/manifest.json and the pages successful sources kept under pages/
 * Fetches the category's public endpoint(s) — what students actually see
 * Writes  manifest.json again, with `notices: [...]` and `summary.notices`
 *
 * Never fails the scrape: any error is reported and the manifest is left as it was.
 */

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  addDays,
  checkNotices,
  describeNotices,
  findNotices,
  noticeKey,
  pageLines,
  venueDaysFromSnapshot,
} from '../lib/schedule-notices.js';

export const NOTICE_FAILURE_CODE = 'unparsed-notice';
export const WINDOW_DAYS = 14;
// Pages that are a feed of dated rows the parser already reads row by row, where a
// dated "closed" is the data itself rather than a notice about it.
const SKIPPED_SOURCES = new Set(['locations-feed', 'barnard-hours']);

export const SNAPSHOT_PATHS = Object.freeze({
  library: { library: '/api/library-hours' },
  dining: { dining: '/api/dining-hours', barnardDining: '/api/barnard-dining-hours' },
  recreation: { recreation: '/api/recreation-hours' },
  'student-services': { studentServices: '/api/student-services-hours' },
});

function parseArgs(argv) {
  const args = { 'base-url': 'https://lionhour.com' };
  for (let index = 0; index < argv.length; index += 1) {
    if (!argv[index].startsWith('--')) continue;
    args[argv[index].slice(2)] = argv[index + 1];
    index += 1;
  }
  return args;
}

/** The calendar date in New York, where every venue is. */
export function easternToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export async function fetchCategorySnapshots(category, baseUrl, { fetchImpl = globalThis.fetch } = {}) {
  const snapshots = {};
  for (const [key, endpoint] of Object.entries(SNAPSHOT_PATHS[category] || {})) {
    const url = new URL(endpoint, baseUrl);
    url.searchParams.set('notices', String(Date.now()));
    const response = await fetchImpl(url, { headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' } });
    if (!response.ok) throw new Error(`${url.pathname} answered HTTP ${response.status}`);
    snapshots[key] = await response.json();
  }
  return snapshots;
}

/**
 * Pure core: manifest + page bodies + snapshots → notice entries.
 * @param {object} input
 * @param {object} input.manifest
 * @param {(pagePath: string) => Promise<string|null>} input.readPage
 * @param {object} input.snapshots
 * @param {Date} [input.now]
 */
export async function collectNotices({ manifest, readPage, snapshots, now = new Date() }) {
  const windowStart = easternToday(now);
  const windowEnd = addDays(windowStart, WINDOW_DAYS - 1);
  const venues = venueDaysFromSnapshot(manifest.category, snapshots);
  const entries = [];
  for (const source of manifest.sources || []) {
    if (source.result !== 'success' || !source.pagePath || SKIPPED_SOURCES.has(source.sourceId)) continue;
    const body = await readPage(source.pagePath);
    if (!body) continue;
    const extension = path.extname(source.pagePath).slice(1) || 'html';
    const notices = findNotices(pageLines(body, extension), { windowStart, windowEnd });
    if (!notices.length) continue;
    const unaccounted = checkNotices({ sourceId: source.sourceId, notices, venues });
    if (!unaccounted.length) continue;
    entries.push({
      sourceId: source.sourceId,
      sourceUrl: source.sourceUrl ?? null,
      result: 'failure',
      failureCode: NOTICE_FAILURE_CODE,
      detail: describeNotices(unaccounted, 3).replace(/\n/g, ' | ').slice(0, 400),
      evidencePath: source.pagePath,
      evidenceSha256: source.pageSha256 || createHash('sha256').update(body).digest('hex'),
      evidenceBytes: Buffer.byteLength(body, 'utf8'),
      noticeKey: noticeKey(source.sourceId, unaccounted),
      dates: [...new Set(unaccounted.map(notice => notice.date))].sort(),
      notices: unaccounted.slice(0, 20).map(({ date, text, closed, times, venues: ids, published }) => ({
        date, text, closed, times, venues: ids, published,
      })),
    });
  }
  return { windowStart, windowEnd, entries };
}

export function withNotices(manifest, entries) {
  return {
    ...manifest,
    notices: entries,
    summary: { ...(manifest.summary || {}), notices: entries.map(entry => entry.sourceId) },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const dir = args['evidence-dir'];
  if (!dir) throw new Error('--evidence-dir is required');
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const category = args.category || manifest.category;
  if (!SNAPSHOT_PATHS[category]) throw new Error(`unknown category ${category}`);
  const snapshots = await fetchCategorySnapshots(category, args['base-url']);
  const readPage = async pagePath => {
    const resolved = path.resolve(dir, pagePath);
    if (!resolved.startsWith(path.resolve(dir) + path.sep)) return null;
    return readFile(resolved, 'utf8').catch(() => null);
  };
  const { windowStart, windowEnd, entries } = await collectNotices({
    manifest: { ...manifest, category },
    readPage,
    snapshots,
    now: args.now ? new Date(args.now) : new Date(),
  });
  await writeFile(manifestPath, `${JSON.stringify(withNotices(manifest, entries), null, 2)}\n`);
  if (!entries.length) {
    console.log(`Schedule notices (${category}, ${windowStart} → ${windowEnd}): every dated notice is reflected on the site.`);
    return;
  }
  for (const entry of entries) {
    console.log(`::warning::${entry.sourceId}: ${entry.notices.length} dated notice(s) the site does not reflect`);
    console.log(describeNotices(entry.notices, 10));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.log(`::warning::Schedule-notice check could not run: ${error?.message || error}`);
  });
}
