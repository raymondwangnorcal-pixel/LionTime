#!/usr/bin/env node
/**
 * After an autofix merges on its own, the scrape is re-run and this script reads that
 * run's manifest to decide whether the fix did what it was merged for (DEC-0104):
 *
 *   confirmed     the source scraped successfully and, for a notice fix, none of the
 *                 notices the fix was for is still unreflected on the site
 *   regressed     the scrape failed, the source now fails, or a notice is still there
 *                 → the workflow reverts the merge
 *   inconclusive  the re-run could not be judged (no manifest, notice check missing)
 *                 → no revert; Telegram is told to look
 *
 *   node scripts/autofix-verify-merge.mjs --manifest m.json --source health \
 *     --failure-code unparsed-notice --triage triage.json --conclusion success
 */

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

const key = notice => `${notice.date}|${String(notice.text || '').replace(/\s+/g, ' ').trim().toLowerCase()}`;

/**
 * @param {object} input
 * @param {object|null} input.manifest      manifest of the re-run scrape
 * @param {string} input.sourceId
 * @param {string} input.failureCode        what the merged fix was for
 * @param {Array<{date: string, text: string}>} [input.notices]   the notices the fix was for
 * @param {string} input.conclusion         the re-run's conclusion
 */
export function verifyMerge({ manifest, sourceId, failureCode, notices = [], conclusion }) {
  if (conclusion && !['success', 'failure'].includes(conclusion)) {
    return { verdict: 'inconclusive', reasons: [`the re-run ended ${conclusion}`] };
  }
  if (!manifest || !Array.isArray(manifest.sources)) {
    return conclusion === 'failure'
      ? { verdict: 'regressed', reasons: ['the re-run failed and left no manifest'] }
      : { verdict: 'inconclusive', reasons: ['the re-run left no manifest'] };
  }
  const source = manifest.sources.find(item => item.sourceId === sourceId);
  if (!source) return { verdict: 'inconclusive', reasons: [`${sourceId} is not in the re-run's manifest`] };
  if (source.result !== 'success') {
    // A block or an outage is not the fix's doing; a parse failure is.
    if (['parse', 'missing-content', 'unexpected', 'schema', 'ambiguous'].includes(source.failureCode)) {
      return { verdict: 'regressed', reasons: [`${sourceId} now fails with ${source.failureCode}: ${source.detail || 'no detail'}`] };
    }
    return { verdict: 'inconclusive', reasons: [`${sourceId} could not be fetched on the re-run (${source.failureCode})`] };
  }
  if (conclusion === 'failure') {
    return { verdict: 'regressed', reasons: [`${sourceId} parsed, but the re-run failed (publish or validation)`] };
  }
  if (failureCode !== 'unparsed-notice') return { verdict: 'confirmed', reasons: [`${sourceId} scraped successfully`] };
  if (!Array.isArray(manifest.notices)) {
    return { verdict: 'inconclusive', reasons: ['the re-run did not record a notice check'] };
  }
  const wanted = new Set(notices.map(key));
  const remaining = manifest.notices
    .filter(entry => entry.sourceId === sourceId)
    .flatMap(entry => entry.notices || [])
    .filter(notice => wanted.has(key(notice)));
  if (remaining.length) {
    return { verdict: 'regressed', reasons: remaining.slice(0, 3).map(notice => `still not on the site: ${notice.date} "${notice.text.slice(0, 100)}"`) };
  }
  return { verdict: 'confirmed', reasons: [`every notice the fix was for is now reflected on the site`] };
}

async function main() {
  const readJson = async file => {
    if (!file) return null;
    try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
  };
  const sourceId = arg('--source');
  const triage = await readJson(arg('--triage'));
  const notices = (triage?.selected || []).find(item => item.sourceId === sourceId)?.notices || [];
  const result = verifyMerge({
    manifest: await readJson(arg('--manifest')),
    sourceId,
    failureCode: arg('--failure-code'),
    notices,
    conclusion: arg('--conclusion'),
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    process.stdout.write(`${JSON.stringify({ verdict: 'inconclusive', reasons: [String(error?.message || error)] })}\n`);
  });
}
