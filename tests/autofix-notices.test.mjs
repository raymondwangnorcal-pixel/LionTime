import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { checkAutoMerge, checkPatch } from '../lib/autofix-propose.js';
import { autofixBranchName, describeTriage, shouldNotify, triageManifest } from '../lib/autofix-triage.js';
import { dateMoved, evaluateGate, parserOutput } from '../scripts/autofix-notice-gate.mjs';
import { renderPrompt } from '../scripts/autofix-propose.mjs';
import { verifyMerge } from '../scripts/autofix-verify-merge.mjs';

const NOW = new Date('2026-11-22T18:00:00Z');
const KEY = 'b'.repeat(64);
const HEALTH = { parserFile: 'lib/student-services-source-parser.js', testFile: 'tests/student-services-source-parser.test.mjs' };
const NOTICES = [
  { date: '2026-11-25', text: 'Wednesday, November 25: Adjusted hours; all departments close at 2 p.m. ET', closed: false, times: ['14:00'], venues: ['medical'] },
  { date: '2026-11-26', text: 'Wednesday, November 26-Thursday, November 27: all departments at Columbia Health are closed.', closed: true, times: [], venues: ['medical'] },
  { date: '2026-11-27', text: 'Wednesday, November 26-Thursday, November 27: all departments at Columbia Health are closed.', closed: true, times: [], venues: ['medical'] },
];

function noticeManifest(extra = {}) {
  return {
    schemaVersion: 1,
    category: 'student-services',
    sources: [{ sourceId: 'health', result: 'success', pagePath: 'pages/health.html' }],
    notices: [{
      sourceId: 'health', sourceUrl: 'https://www.health.columbia.edu/content/hours-and-locations', result: 'failure',
      failureCode: 'unparsed-notice', detail: 'x', evidencePath: 'pages/health.html', evidenceSha256: 'c'.repeat(64),
      noticeKey: KEY, dates: ['2026-11-25', '2026-11-26', '2026-11-27'], notices: NOTICES, ...extra,
    }],
  };
}

function diff(file, added, { isNew = false, removed = [] } = {}) {
  const header = isNew
    ? `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${added.length} @@\n`
    : `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1,${removed.length + 1} +1,${added.length + 1} @@\n context\n`;
  return `${header}${removed.map(line => `-${line}`).join('\n')}${removed.length ? '\n' : ''}${added.map(line => `+${line}`).join('\n')}\n`;
}
const FIXTURE = diff('tests/fixtures/student-services-health-2026-11-22.html', [
  '<!-- Source: https://www.health.columbia.edu/content/hours-and-locations — captured 2026-11-22 -->',
  '<main><h3>Alert</h3><ul><li>Wednesday, November 25: close at 2 p.m.</li></ul></main>',
], { isNew: true });

test('notice entries are triaged like failures, keyed on the notices rather than the page', () => {
  const result = triageManifest({ now: NOW, manifest: noticeManifest() });
  assert.equal(result.selected.length, 1);
  const [item] = result.selected;
  assert.equal(item.failureCode, 'unparsed-notice');
  assert.equal(item.branch, autofixBranchName('health', KEY));
  assert.equal(item.dates, '2026-11-25,2026-11-26,2026-11-27');
  assert.equal(item.notices.length, 3);
  assert.equal(item.evidencePath, 'pages/health.html');
  assert.equal(item.fixtureName, 'student-services-health-2026-11-22.html');
  assert.equal(shouldNotify(result), true);
  assert.match(describeTriage({ category: 'student-services', ...result, enabled: true }), /announces changes on 2026-11-25, 2026-11-26, 2026-11-27/);
});

test('the same notices are attempted once, whatever the page hash does', () => {
  const branch = autofixBranchName('health', KEY);
  const result = triageManifest({
    now: NOW,
    manifest: noticeManifest({ evidenceSha256: 'd'.repeat(64) }),
    autofixBranches: [{ name: branch, createdAt: '2026-11-20T00:00:00Z' }],
  });
  assert.deepEqual(result.selected, []);
  assert.match(result.skipped[0].reason, /already attempted/);
});

test('a source that failed outright is handled by the failure route, not twice', () => {
  const manifest = noticeManifest();
  manifest.sources = [{ sourceId: 'health', result: 'failure', failureCode: 'challenge' }];
  const result = triageManifest({ now: NOW, manifest });
  assert.deepEqual(result.selected, []);
  assert.ok(result.skipped.some(item => /also failed outright/.test(item.reason)));
});

test('the notice prompt quotes the lines, names the dates, and labels the page untrusted', async () => {
  const { readFile } = await import('node:fs/promises');
  const template = await readFile('.github/autofix/prompt-notice.md', 'utf8');
  const prompt = renderPrompt(template, {
    SOURCE_ID: 'health', WORKFLOW: 'update-student-services-hours', EVIDENCE_PATH: 'tests/fixtures/x.html',
    PARSER_FILE: HEALTH.parserFile, TEST_FILE: HEALTH.testFile, NOTICES: '2026-11-25: "close at 2 p.m."', DATES: '2026-11-25',
  });
  assert.match(prompt, /2026-11-25: "close at 2 p\.m\."/);
  assert.match(prompt, /Dates to fix: 2026-11-25/);
  assert.doesNotMatch(prompt, /\$\{[A-Z_]+\}/, 'every placeholder is filled');
});

test('a parser + test + one fixture patch passes the auto-merge scope', () => {
  const patch = diff(HEALTH.parserFile, ['  if (/close at/.test(line)) records.push(alertRecord(date, line));'])
    + diff(HEALTH.testFile, ["test('reads the 2 p.m. close', () => { assert.equal(on('2026-11-25'), '09:00–14:00'); });"])
    + FIXTURE;
  assert.equal(checkPatch(patch, { category: 'student-services', ...HEALTH }).ok, true);
  assert.deepEqual(checkAutoMerge(patch, HEALTH), { ok: true, violations: [] });
});

test('auto-merge refuses removed test lines, removed exports, filesystem access, and size', () => {
  const removesTest = diff(HEALTH.parserFile, ['x();']) + diff(HEALTH.testFile, ['test("new", () => {});'], { removed: ["assert.equal(on('2026-12-02'), '09:00–18:00');"] }) + FIXTURE;
  assert.match(checkAutoMerge(removesTest, HEALTH).violations.join('\n'), /existing line\(s\) removed/);

  const removesExport = diff(HEALTH.parserFile, ['x();'], { removed: ['export function parseMailSource(html) {'] }) + diff(HEALTH.testFile, ['t();']) + FIXTURE;
  assert.match(checkAutoMerge(removesExport, HEALTH).violations.join('\n'), /removes an exported definition/);

  const touchesFs = diff(HEALTH.parserFile, ["import { writeFileSync } from 'node:fs';"]) + diff(HEALTH.testFile, ['t();']) + FIXTURE;
  assert.match(checkAutoMerge(touchesFs, HEALTH).violations.join('\n'), /touches the filesystem/);

  const huge = diff(HEALTH.parserFile, Array.from({ length: 260 }, (_, index) => `const line${index} = ${index};`)) + diff(HEALTH.testFile, ['t();']) + FIXTURE;
  assert.match(checkAutoMerge(huge, HEALTH).violations.join('\n'), /waits for a person/);

  const otherFile = diff(HEALTH.parserFile, ['x();']) + diff('lib/student-services-hours-resolver.js', ['y();']) + diff(HEALTH.testFile, ['t();']) + FIXTURE;
  assert.match(checkAutoMerge(otherFile, HEALTH).violations.join('\n'), /only lib\/student-services-source-parser\.js and/);

  const twoFixtures = diff(HEALTH.parserFile, ['x();']) + diff(HEALTH.testFile, ['t();']) + FIXTURE
    + diff('tests/fixtures/student-services-health-2026-11-22-b.html', ['<!-- Source: https://x.test — captured 2026-11-22 -->'], { isNew: true });
  assert.match(checkAutoMerge(twoFixtures, HEALTH).violations.join('\n'), /exactly one new fixture/);
});

test('the gate passes only when every notice line moves at least one of its dates', () => {
  const pre = { kind: 'js', value: [{ targetId: 'medical', weekdays: [3], intervals: [['09:00', '17:00']] }] };
  const post = { kind: 'js', value: [...pre.value, { targetId: 'medical', exactDate: '2026-11-25', intervals: [['09:00', '14:00']] }, { targetId: 'medical', exactDate: '2026-11-26', status: 'Closed' }] };
  assert.deepEqual(evaluateGate(pre, post, NOTICES), { ok: true, problems: [], moved: ['2026-11-25', '2026-11-26'] });
  const partial = { kind: 'js', value: [...pre.value, { targetId: 'medical', exactDate: '2026-11-25', intervals: [['09:00', '14:00']] }] };
  assert.equal(evaluateGate(pre, partial, NOTICES).ok, false, 'the closure line was not read');
  assert.equal(evaluateGate(pre, pre, NOTICES).ok, false, 'an unchanged parser fails the gate');
  assert.equal(evaluateGate(pre, { kind: 'js', value: null, error: 'boom' }, NOTICES).ok, false);
  assert.equal(evaluateGate(pre, post, []).ok, false, 'no notices, nothing to prove');
  assert.equal(dateMoved({ kind: 'python', value: { '2026-11-28': { open: '00:00', close: '00:00' } } },
    { kind: 'python', value: { '2026-11-28': { open: '11:00', close: '00:00' } } }, '2026-11-28'), true);
});

// PR checks install Node only; the autofix propose job installs requirements.txt.
const pythonReady = spawnSync('python3', ['-c', 'import bs4, sys; sys.path.insert(0, "."); import scrape'], { encoding: 'utf8' }).status === 0;

test('the gate reads the Python library parser through scrape.py', { skip: pythonReady ? false : 'python3 with requirements.txt is not installed' }, async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'notice-gate-'));
  const fixture = path.join(dir, 'butler.html');
  writeFileSync(fixture, '<table><tr>'
    + '<td><div class="fulldate d-none">2026-11-28</div><div class="day-hours">Open 24 hours on 11/28/2026</div><div class="day-note">Building Open 24 Hours Beginning 11AM</div></td>'
    + '<td><div class="fulldate d-none">2026-11-29</div><div class="day-hours">Open 24 hours on 11/29/2026</div></td>'
    + '</tr></table>');
  const output = await parserOutput('butler_24', fixture);
  assert.equal(output.kind, 'python');
  assert.deepEqual(output.value['2026-11-28'], { open: '11:00', close: '00:00' });
  assert.deepEqual(output.value['2026-11-29'], { open: '00:00', close: '00:00' });
});

test('post-merge verdicts: confirmed, regressed (revert), inconclusive (no revert)', () => {
  const rerun = (sources, notices) => ({ category: 'student-services', sources, ...(notices ? { notices } : {}) });
  const ok = [{ sourceId: 'health', result: 'success' }];
  assert.equal(verifyMerge({ manifest: rerun(ok, []), sourceId: 'health', failureCode: 'unparsed-notice', notices: NOTICES, conclusion: 'success' }).verdict, 'confirmed');
  assert.equal(verifyMerge({ manifest: rerun(ok), sourceId: 'health', failureCode: 'parse', conclusion: 'success' }).verdict, 'confirmed');

  const still = [{ sourceId: 'health', notices: [{ ...NOTICES[1], text: `  ${NOTICES[1].text.toUpperCase()} ` }] }];
  const stillThere = verifyMerge({ manifest: rerun(ok, still), sourceId: 'health', failureCode: 'unparsed-notice', notices: NOTICES, conclusion: 'success' });
  assert.equal(stillThere.verdict, 'regressed');
  assert.match(stillThere.reasons[0], /still not on the site: 2026-11-26/);
  assert.equal(verifyMerge({ manifest: rerun([{ sourceId: 'health', result: 'failure', failureCode: 'parse', detail: 'boom' }], []), sourceId: 'health', failureCode: 'unparsed-notice', notices: NOTICES, conclusion: 'success' }).verdict, 'regressed');
  assert.equal(verifyMerge({ manifest: rerun(ok, []), sourceId: 'health', failureCode: 'parse', conclusion: 'failure' }).verdict, 'regressed');

  // A block, a cancelled run, or a missing check is not evidence against the fix.
  assert.equal(verifyMerge({ manifest: rerun([{ sourceId: 'health', result: 'failure', failureCode: 'challenge' }], []), sourceId: 'health', failureCode: 'parse', conclusion: 'success' }).verdict, 'inconclusive');
  assert.equal(verifyMerge({ manifest: null, sourceId: 'health', failureCode: 'parse', conclusion: 'cancelled' }).verdict, 'inconclusive');
  assert.equal(verifyMerge({ manifest: rerun(ok), sourceId: 'health', failureCode: 'unparsed-notice', notices: NOTICES, conclusion: 'success' }).verdict, 'inconclusive');
});
