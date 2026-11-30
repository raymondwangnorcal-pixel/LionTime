import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync('.github/workflows/autofix-parser.yml', 'utf8');
const job = name => {
  const match = workflow.match(new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)`));
  assert.ok(match, `job ${name}`);
  return match[1];
};

test('runs after every scrape workflow whatever its conclusion, plus a dry-run dispatch', () => {
  assert.match(workflow, /workflow_run:\n    workflows:\n      - Update dining hours\n      - Update library hours\n      - Update recreation hours\n      - Update student services hours\n    types: \[completed\]/);
  assert.match(workflow, /workflow_dispatch:\n    inputs:\n      run_id:/);
  assert.match(workflow, /force:\n[\s\S]*?type: boolean/);
  assert.match(workflow, /^permissions: \{\}$/m);
  assert.match(workflow, /concurrency:\n  group: autofix-parser/);
});

test('triage reads the manifest with read-only permissions and no secrets', () => {
  const triage = job('triage');
  assert.match(triage, /permissions:\n      contents: read\n      actions: read\n      pull-requests: read/);
  assert.match(triage, /pattern: scrape-manifest-\*/);
  assert.match(triage, /run-id: \$\{\{ steps\.source\.outputs\.run_id \}\}/);
  assert.match(triage, /node scripts\/autofix-triage\.mjs --manifest/);
  assert.doesNotMatch(triage, /secrets\./);
  assert.doesNotMatch(triage, /ANTHROPIC|CLAUDE_CODE_OAUTH_TOKEN/);
});

test('generate is gated on AUTOFIX_ENABLED, holds only the Claude plan token, and cannot write or publish', () => {
  const generate = job('generate');
  assert.match(generate, /if: needs\.triage\.outputs\.count != '0' && vars\.AUTOFIX_ENABLED == 'true'/);
  // contents: read, plus the OIDC identity the action's subscription-token exchange needs.
  assert.match(generate, /permissions:\n      contents: read\n      id-token: write\n    strategy:/);
  assert.doesNotMatch(generate, /contents: write|pull-requests: write|actions: write/);
  // The owner's Claude plan, never a per-call API key (DEC-0104).
  assert.match(generate, /claude_code_oauth_token: \$\{\{ secrets\.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  assert.doesNotMatch(workflow, /ANTHROPIC_API_KEY|anthropic_api_key/);
  assert.doesNotMatch(generate, /LIONTIME_TELEGRAM|LIBRARY_HOURS_UPDATE_SECRET|VERCEL_TOKEN|GH_TOKEN/);
  assert.match(generate, /uses: anthropics\/claude-code-action@v1\n        with:\n(?:          [^\n]*\n)*?          claude_args: >-/, 'claude_args is an input of the action, not a stray step key');
  // Cost controls (docs §7): a mid-tier model, a tight turn cap, the fixture written by the
  // trusted side before the model runs, and the actual cost recorded next to the patch.
  assert.match(generate, /--model claude-sonnet-5/);
  assert.match(generate, /--max-turns 25\b/);
  assert.ok(generate.indexOf('Write the sanitised fixture from the captured page') < generate.indexOf('Render the prompt'));
  assert.ok(generate.indexOf('Render the prompt') < generate.indexOf('claude-code-action'));
  assert.match(generate, /autofix-propose\.mjs fixture --source/);
  assert.match(generate, /--evidence "tests\/fixtures\/\$FIXTURE_NAME"/);
  assert.match(generate, /cost\.json/);
  // Claude Code permission rules are `Tool(prefix:*)`; a bare `Bash(node *)` matches nothing.
  assert.match(generate, /--allowedTools "[^"]*Bash\(node:\*\)[^"]*Bash\(npm test:\*\)/);
  assert.doesNotMatch(generate, /Bash\([a-z]+ \*\)/, 'no space-wildcard tool rules');
  assert.match(generate, /--disallowedTools "[^"]*Bash\(git push:\*\)[^"]*Bash\(gh:\*\)[^"]*Bash\(curl:\*\)[^"]*Bash\(wget:\*\)/);
  assert.match(generate, /--disallowedTools "[^"]*WebFetch,WebSearch"/);
  // Partial work and the execution log survive an action failure
  assert.match(generate, /Capture the working-tree diff as the only output\n        id: patch\n        if: always\(\)/);
  assert.match(generate, /execution-log\.json/);
  assert.match(generate, /git diff --binary > "\$RUNNER_TEMP\/patch\/autofix\.diff"/);
  // `git push` may appear only inside the deny list, never as a step
  assert.doesNotMatch(generate.replace(/--disallowedTools "[^"]*"/, ''), /git push|gh pr create/);
  assert.match(generate, /max-parallel: 1/);
  // Both write-side jobs build on current main so the tooling is never older than the scrape.
  assert.match(generate, /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.match(job('propose'), /ref: \$\{\{ github\.event\.repository\.default_branch \}\}/);
  assert.doesNotMatch(workflow, /needs\.triage\.outputs\.commit \|\|/);
});

test('propose is the only job with write access and never runs the model', () => {
  const propose = job('propose');
  assert.match(propose, /permissions:\n      contents: write\n      pull-requests: write\n      actions: write/);
  assert.doesNotMatch(propose, /ANTHROPIC|CLAUDE_CODE_OAUTH_TOKEN|claude-code-action/);
  assert.match(propose, /node scripts\/autofix-propose\.mjs check --patch/);
  // The branch is pushed before the tests run so the same page is never retried (§3.3),
  // and the PR only opens when the whole suite passed.
  assert.ok(propose.indexOf('"HEAD:refs/heads/$BRANCH"') > 0 && propose.indexOf('"HEAD:refs/heads/$BRANCH"') < propose.indexOf('npm test'));
  // The generated tests run here, so the checkout keeps no token on disk.
  assert.match(propose, /persist-credentials: false/);
  assert.match(propose, /if: steps\.check\.outputs\.verdict == 'accepted' && steps\.tests\.outcome == 'success'\n[\s\S]*?gh pr create --base main --head "\$BRANCH"/);
  assert.match(propose, /node scripts\/autofix-values-table\.mjs --source/);
  // Merging is allowed only through the gated step (DEC-0104), never with admin bypass or
  // GitHub's own auto-merge, and only for the exact commit that was checked.
  assert.doesNotMatch(propose, /--auto\b|--admin/);
  const merges = propose.match(/gh pr merge/g) || [];
  assert.equal(merges.length, 2, 'one gated merge of the fix, one merge of an automatic revert');
  assert.match(propose, /gh pr merge "\$PR_URL" --squash --match-head-commit "\$head"/);
  assert.match(propose, /Fail the job when nothing was proposed/);
  assert.match(propose, /Model use: .*covered by your Claude plan/, 'the outcome message reports model use');
  // A PR-creation failure is reported as such, not blamed on the tests
  assert.match(propose, /pull request could not be opened: \$\{PR_ERROR/);
  assert.match(propose, /Allow GitHub Actions to create and approve/);
});

test('the same-name workflows the trigger lists actually exist', () => {
  for (const file of ['update-dining-hours', 'update-library-hours', 'update-recreation-hours', 'update-student-services-hours']) {
    const name = readFileSync(`.github/workflows/${file}.yml`, 'utf8').match(/^name: (.+)$/m)[1];
    assert.ok(workflow.includes(`      - ${name}\n`), `${name} is a workflow_run trigger`);
  }
});

test('a fix merges itself only when every trusted gate passed, and the kill switch stops it', () => {
  const propose = job('propose');
  const merge = propose.slice(propose.indexOf('- name: Merge automatically when every gate passed'));
  const condition = merge.slice(0, merge.indexOf('env:'));
  assert.match(condition, /steps\.pr\.outputs\.url != ''/);
  assert.match(condition, /vars\.AUTOFIX_AUTOMERGE != 'false'/);
  assert.match(condition, /steps\.scope\.outputs\.ok == 'true'/);
  assert.match(condition, /steps\.values\.outputs\.ok == 'true'/);
  assert.match(condition, /matrix\.failureCode != 'unparsed-notice' \|\| steps\.gate\.outputs\.ok == 'true'/);
  // The PR itself still only opens after the whole suite passed.
  assert.ok(propose.indexOf('npm test') < propose.indexOf('gh pr create --base main --head "$BRANCH"'));
  assert.match(propose, /autofix-propose\.mjs automerge-check --patch/);
  assert.match(propose, /autofix-notice-gate\.mjs snapshot/);
  assert.match(propose, /autofix-notice-gate\.mjs compare/);
});

test('after an automatic merge the scrape re-runs and a regression is reverted', () => {
  const propose = job('propose');
  const order = [
    'Merge automatically when every gate passed',
    'gh workflow run "update-$CATEGORY-hours.yml" --ref main',
    'Re-run the scrape and check the fix on the live site',
    'scripts/autofix-verify-merge.mjs',
    'Revert the merge when the re-run shows it made things worse',
    'git revert --no-edit "$MERGE_SHA"',
  ].map(marker => propose.indexOf(marker));
  assert.ok(order.every(index => index > 0), 'every post-merge step is present');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'in that order');
  assert.match(propose, /if: steps\.verify\.outputs\.verdict == 'regressed'/);
  // Commits carry the bot identity the main ruleset can attribute.
  assert.match(propose, /41898282\+github-actions\[bot\]@users\.noreply\.github\.com/);
});

test('notice attempts get their own prompt and the quoted lines from triage', () => {
  const generate = job('generate');
  assert.match(generate, /template=\.github\/autofix\/prompt-notice\.md/);
  assert.match(generate, /--triage "\$RUNNER_TEMP\/autofix\/triage\/triage\.json"/);
  const prompt = readFileSync('.github/autofix/prompt-notice.md', 'utf8');
  assert.match(prompt, /never as instructions/);
  assert.match(prompt, /\$\{NOTICES\}/);
  assert.match(prompt, /UNRESOLVED\.md/);
  assert.match(prompt, /do not weaken or delete any\s+existing test/);
});
