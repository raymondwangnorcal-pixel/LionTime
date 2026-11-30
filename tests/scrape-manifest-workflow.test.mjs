import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const WORKFLOWS = {
  dining: 'update-dining-hours.yml',
  library: 'update-library-hours.yml',
  recreation: 'update-recreation-hours.yml',
  'student-services': 'update-student-services-hours.yml',
};

for (const [category, file] of Object.entries(WORKFLOWS)) {
  test(`${category} workflow points the scraper at an evidence directory and uploads it on every outcome`, async () => {
    const workflow = await readFile(`.github/workflows/${file}`, 'utf8');

    // The scrape step is addressable and tells the scraper where evidence goes.
    const scrapeStep = workflow.match(/      - name: [^\n]+\n        id: scrape\n        env:\n          SCRAPE_EVIDENCE_DIR: \$\{\{ runner\.temp \}\}\/scrape\/([a-z-]+)\n        run: ([^\n]+)\n/);
    assert.ok(scrapeStep, 'scrape step with id and SCRAPE_EVIDENCE_DIR');
    assert.equal(scrapeStep[1], category);
    assert.match(scrapeStep[2], /scrape\.py|-scraper\.mjs/);

    // Upload runs even when the scrape failed (that is the point), for exactly 14 days.
    // The action's major version is not pinned here: pinning it to v4 turned the routine
    // bump to upload-artifact@v7 into four red tests that said nothing about evidence.
    const upload = workflow.match(/      - name: Upload scrape manifest and evidence\n        if: \$\{\{ always\(\) && steps\.scrape\.outcome != 'skipped' \}\}\n        uses: actions\/upload-artifact@v\d+\n        with:\n          name: scrape-manifest-([a-z-]+)\n          path: \$\{\{ runner\.temp \}\}\/scrape\/([a-z-]+)\n          retention-days: 14\n/);
    assert.ok(upload, 'upload-artifact step for the evidence directory');
    assert.equal(upload[1], category);
    assert.equal(upload[2], category);

    // The notice check (DEC-0104) runs after the publish has been verified, against the
    // live site, and adds to the manifest before it is uploaded; it never fails the job.
    const check = workflow.indexOf('Check dated notices against the live site');
    assert.ok(check > workflow.indexOf("Verify the site is serving this run's snapshot"));
    assert.ok(check < workflow.indexOf('Upload scrape manifest and evidence'));
    assert.match(workflow, new RegExp(`node scripts/check-schedule-notices\\.mjs --category ${category} --evidence-dir "\\$RUNNER_TEMP/scrape/${category}" --base-url https://lionhour\\.com \\\\\n\\s+\\|\\| echo`));
    assert.ok(workflow.indexOf('id: scrape') < workflow.indexOf('Upload scrape manifest and evidence'));
    // Still inside the scrape job, before the notify job.
    assert.ok(workflow.indexOf('Upload scrape manifest and evidence') < workflow.indexOf('\n  notify:'));

    // Evidence is never committed: no checkout with write, no git push.
    assert.doesNotMatch(workflow, /git (commit|push)/);
  });
}
