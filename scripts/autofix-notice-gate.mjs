#!/usr/bin/env node
/**
 * Trusted proof that an unparsed-notice fix actually reads the notice (DEC-0104).
 * Runs the registered parser on the new fixture before and after the patch:
 *
 *   node scripts/autofix-notice-gate.mjs snapshot --source health --fixture tests/fixtures/x.html --out pre.json
 *   (apply the patch)
 *   node scripts/autofix-notice-gate.mjs compare  --source health --fixture tests/fixtures/x.html \
 *        --pre pre.json --triage triage.json
 *
 * `compare` passes only when, for every notice line in the attempt, at least one of
 * its dates is treated differently by the patched parser: more records naming that
 * date (JavaScript parsers), or a different interval for it (the Python library
 * parser). A patch that passes the tests without moving the flagged dates fails here,
 * so it cannot merge on its own.
 *
 * No model and no secret; trusted side only.
 */

import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { AUTOFIX_SOURCES } from '../lib/autofix-sources.js';

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

const PYTHON_RUNNER = `
import json, sys
from datetime import datetime
from bs4 import BeautifulSoup
sys.path.insert(0, ".")
import scrape
fixture, source_id = sys.argv[1], sys.argv[2]
soup = BeautifulSoup(open(fixture, encoding="utf-8").read(), "html.parser")
if source_id == "barnard-holiday":
    closures = scrape.extract_barnard_holiday_closures(soup, datetime.now())
    print(json.dumps({str(d): "closed" for d in sorted(closures)}))
else:
    schedule = scrape.extract_schedule_from_page(soup)
    print(json.dumps({str(k): v for k, v in sorted(schedule.items())}))
`;

/** The parser's output for the fixture, as a JSON-able value. */
export async function parserOutput(sourceId, fixture, root = process.cwd()) {
  const entry = AUTOFIX_SOURCES[sourceId];
  if (!entry) throw new Error(`unknown source ${sourceId}`);
  if (entry.parserKind === 'python') {
    const stdout = execFileSync('python3', ['-c', PYTHON_RUNNER, fixture, sourceId], { cwd: root, encoding: 'utf8', timeout: 120_000 });
    return { kind: 'python', value: JSON.parse(stdout) };
  }
  const module = await import(pathToFileURL(path.join(root, 'scripts/autofix-values-table.mjs')).href);
  try {
    return { kind: 'js', value: await module.runParser(sourceId, fixture, root) };
  } catch (error) {
    return { kind: 'js', value: null, error: String(error?.message || error) };
  }
}

function occurrences(text, needle) {
  return text.split(needle).length - 1;
}

/** Did the patched output treat this date differently from the original? */
export function dateMoved(pre, post, date) {
  if (post?.kind === 'python') {
    return JSON.stringify(pre?.value?.[date] ?? null) !== JSON.stringify(post.value?.[date] ?? null);
  }
  const before = JSON.stringify(pre?.value ?? null);
  const after = JSON.stringify(post?.value ?? null);
  return occurrences(after, date) > occurrences(before, date);
}

/**
 * @param {object} pre    parserOutput before the patch
 * @param {object} post   parserOutput after the patch
 * @param {Array<{ date: string, text: string }>} notices
 */
export function evaluateGate(pre, post, notices) {
  const problems = [];
  if (post?.error || post?.value == null) problems.push(`the patched parser failed on the fixture: ${post?.error || 'no output'}`);
  const lines = new Map();
  for (const notice of notices || []) {
    if (!lines.has(notice.text)) lines.set(notice.text, []);
    lines.get(notice.text).push(notice.date);
  }
  if (!lines.size) problems.push('no notices recorded for this attempt');
  const moved = [];
  for (const [text, dates] of lines) {
    const hit = dates.find(date => dateMoved(pre, post, date));
    if (hit) moved.push(hit);
    else problems.push(`no change on ${dates.join(', ')} for: "${text.slice(0, 120)}"`);
  }
  return { ok: problems.length === 0, problems, moved };
}

async function main() {
  const command = process.argv[2];
  const sourceId = arg('--source');
  const fixture = arg('--fixture');
  if (!sourceId || !fixture) throw new Error('--source and --fixture are required');
  if (command === 'snapshot') {
    const output = await parserOutput(sourceId, fixture);
    await writeFile(arg('--out'), JSON.stringify(output));
    process.stdout.write(`recorded pre-patch output for ${sourceId}${output.error ? ` (parser threw: ${output.error})` : ''}\n`);
    return;
  }
  if (command === 'compare') {
    const pre = JSON.parse(await readFile(arg('--pre'), 'utf8'));
    const post = await parserOutput(sourceId, fixture);
    const triage = JSON.parse(await readFile(arg('--triage'), 'utf8'));
    const notices = (triage.selected || []).find(item => item.sourceId === sourceId)?.notices || [];
    const result = evaluateGate(pre, post, notices);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!result.ok) process.exitCode = 1;
    return;
  }
  throw new Error('usage: autofix-notice-gate.mjs <snapshot|compare> …');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    process.stderr.write(`notice gate: ${error?.message || error}\n`);
    process.exitCode = 1;
  });
}
