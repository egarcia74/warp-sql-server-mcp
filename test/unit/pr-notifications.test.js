import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const workflow = name => parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8'));
const notify = workflow('dependabot-auto-merge').jobs['notify-manual-review'];
const bot = body => ({ user: { login: 'github-actions[bot]' }, body });

function run({
  pages = [[]],
  reason = 'a major update',
  result = 'success',
  lookup = 0,
  post = 0
} = {}) {
  // No checkout or network. Capture each lookup on stderr, and the posted body on stdout.
  const shell = String.raw`
    gh() {
      if [[ "$1" == api ]]; then
        echo "$*" >&2
        printf '%s' "$PAGES"
        return "$LOOKUP_EXIT"
      fi
      [[ "$1 $2 $3 $4" == 'pr comment 123 --body' ]] || exit 97
      printf '%s' "$5"
      return "$POST_EXIT"
    }
  `;
  return spawnSync('bash', ['-e'], {
    input: shell + notify.steps[0].run,
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      GH_REPO: 'owner/repo',
      PR_NUMBER: '123',
      CLASSIFIER_RESULT: result,
      REASON: reason,
      PAGES: typeof pages === 'string' ? pages : JSON.stringify(pages),
      LOOKUP_EXIT: String(lookup),
      POST_EXIT: String(post)
    }
  });
}

describe('Manual review notices', () => {
  const notice = run().stdout;
  const previous = bot(notice);
  const emergency = run({ result: 'failure' }).stdout;
  const unrelated = bot('Other report');
  const firstPage = [previous, ...Array(99).fill(unrelated)];

  it('retains the checkout-free job and reads the complete history', () => {
    expect(notify.steps).toHaveLength(1);
    expect(notify.steps[0].env.GH_REPO).toBe('${{ github.repository }}');
    expect(notify.if).toBe("always() && needs.auto-merge.outputs.auto_merge == 'false'");
    expect(notice).toContain('Auto-merge was declined because this update is a major update.');
    expect(run().stderr).toContain(
      'api repos/owner/repo/issues/123/comments?per_page=100 --paginate --slurp'
    );
  });

  it('suppresses only the latest matching bot notice, ignoring unrelated reports and imitators', () => {
    const other = { user: { login: 'other' }, body: emergency };
    const response = run({ pages: [firstPage, [other, unrelated]] });
    expect(response.status).toBe(0);
    expect(response.stdout).toBe('');
    expect(run({ pages: [[{ ...other, body: notice }]] }).stdout).toBe(notice);
    expect(run({ pages: [[bot(notice + '\n')]] }).stdout).toBe(notice);
  });

  it('ignores deleted users and nonbot bodies but posts on ambiguous history', () => {
    const deleted = { user: null, body: null };
    const other = { user: { login: 'other' }, body: null };
    expect(run({ pages: [[previous, deleted, other]] }).stdout).toBe('');
    for (const item of [bot(null), {}, { user: {} }, { user: { login: '' } }, null]) {
      expect(run({ pages: [[previous, item]] }).stdout).toBe(notice);
    }
  });

  it('groups classifications by PR separately from edits that skip the classifier', () => {
    const concurrency = workflow('dependabot-auto-merge').concurrency;
    expect(concurrency.group).toContain('github.event.pull_request.number');
    expect(concurrency.group).toContain("&& 'skip' || 'classify'");
    expect(concurrency['cancel-in-progress']).toBe(true);
  });

  it('posts changed reasons, reversions, and recovery after an emergency', () => {
    const changed = run({ pages: [[previous]], reason: 'a protected update' }).stdout;
    expect(changed).toContain('a protected update');
    expect(run({ pages: [firstPage, [bot(changed)]] }).stdout).toBe(notice);
    expect(run({ pages: [firstPage, [bot(emergency)]] }).stdout).toBe(notice);
  });

  it('always sends emergency warnings without looking up comments', () => {
    const response = run({ pages: [[bot(emergency)]], result: 'failure' });
    expect(response.stderr).toBe('');
    expect(response.stdout).toContain('auto-merge may still be active');
  });

  it('posts if a lookup fails even after a partial match, and propagates posting failures', () => {
    expect(run({ pages: [firstPage], lookup: 1 }).stdout).toBe(notice);
    expect(run({ pages: 'bad JSON' }).stdout).toBe(notice);
    expect(run({ pages: [[previous], null] }).stdout).toBe(notice);
    expect(run({ post: 1 }).status).toBe(1);
    expect(run({ result: 'failure', post: 1 }).status).toBe(1);
  });
});

describe('Performance reports', () => {
  const perf = workflow('performance');
  it.each([
    ['bundle-analysis', 'bundle-report.md'],
    ['performance-regression', 'regression-report.md']
  ])('publishes %s in the job summary without write permissions', (name, report) => {
    const job = perf.jobs[name];
    expect(job.permissions ?? perf.permissions).toEqual({ contents: 'read' });
    expect(job.steps.at(-1).run).toBe(`cat ${report} >> "$GITHUB_STEP_SUMMARY"`);
    expect(JSON.stringify(job)).not.toContain('createComment');
  });

  it('preserves the bundle artifact and PR-only regression analysis', () => {
    const upload = perf.jobs['bundle-analysis'].steps.find(step =>
      step.uses?.startsWith('actions/upload-artifact@')
    );
    const steps = perf.jobs['bundle-analysis'].steps;
    expect(steps.at(-3).id).toBe('bundle-report');
    expect(steps.at(-3).run).toContain('>> bundle-report.md');
    expect(steps.at(-2)).toBe(upload);
    expect(upload['continue-on-error']).toBeUndefined();
    expect(steps.at(-1).if).toBe("!cancelled() && steps.bundle-report.outcome == 'success'");
    expect(upload.with).toEqual({
      name: 'bundle-analysis-report',
      path: 'bundle-report.md',
      'retention-days': 30
    });
    expect(perf.jobs['performance-regression'].if).toBe("github.event_name == 'pull_request'");
  });
});
