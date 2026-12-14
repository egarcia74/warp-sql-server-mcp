import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { parse } from 'yaml';
import { decide, requiredJobs } from '../../scripts/ci/main-ci-evidence.mjs';

const workflow = parse(readFileSync('.github/workflows/ci.yml', 'utf8'));
const repo = { full_name: 'egarcia74/warp-sql-server-mcp' };
const sha = 'a'.repeat(40);
const env = {
  GITHUB_SHA: sha,
  GITHUB_REF: 'refs/heads/main',
  GITHUB_REPOSITORY: repo.full_name,
  GITHUB_RUN_ID: '1000',
  GITHUB_EVENT_NAME: 'schedule'
};

function run(id, extra = {}) {
  return {
    id,
    run_number: id,
    name: 'CI',
    path: '.github/workflows/ci.yml',
    workflow_id: 184739144,
    event: 'push',
    head_branch: 'main',
    head_sha: sha,
    repository: repo,
    head_repository: repo,
    status: 'completed',
    conclusion: 'success',
    run_attempt: 2,
    ...extra
  };
}

function jobs(id, noop = false) {
  const base = {
    run_id: id,
    head_sha: sha,
    run_attempt: 2,
    status: 'completed',
    conclusion: 'success'
  };
  return [
    {
      ...base,
      name: 'CI admission',
      steps: [{ name: noop ? 'No CI required' : 'Run full CI', conclusion: 'success' }]
    },
    ...requiredJobs.map(name => ({ ...base, name, conclusion: noop ? 'skipped' : 'success' }))
  ];
}

function api(runs = [], byId = {}, tip = sha) {
  return vi.fn(async path => {
    if (path === '/git/ref/heads/main') return { object: { sha: tip } };
    const url = new URL(path, 'https://example.org');
    const page = Number(url.searchParams.get('page'));
    if (url.pathname === '/actions/workflows/184739144/runs') {
      expect(url.searchParams.get('head_sha')).toBe(sha);
      expect(url.searchParams.get('branch')).toBe('main');
      return { total_count: runs.length, workflow_runs: runs.slice((page - 1) * 100, page * 100) };
    }
    const id = Number(url.pathname.match(/^\/actions\/runs\/(\d+)\/attempts\/2\/jobs$/)?.[1]);
    expect(id).toBeGreaterThan(0);
    const list = byId[id] ?? jobs(id);
    return { total_count: list.length, jobs: list.slice((page - 1) * 100, page * 100) };
  });
}

describe('exact main evidence', () => {
  it('runs when missing, ignores itself, skips a pending or verified tip and permits an explicit full retry', async () => {
    expect(await decide('recover', env, api([run(1000)]))).toBe(true);
    expect(
      await decide('recover', env, api([run(2, { status: 'in_progress', conclusion: null })]))
    ).toBe(false);
    expect(await decide('recover', env, api([run(2)]))).toBe(false);
    await expect(decide('require', env, api())).rejects.toThrow();
    expect(
      await decide(
        'recover',
        { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' },
        api([run(2, { conclusion: 'failure' })])
      )
    ).toBe(true);
  });

  it('paginates through proved scheduled no-ops to find the latest full run', async () => {
    const runs = Array.from({ length: 100 }, (_, i) => run(101 - i, { event: 'schedule' }));
    const history = Object.fromEntries(runs.map(r => [r.id, jobs(r.id, true)]));
    expect(await decide('require', env, api([...runs, run(1)], history))).toBe(true);
  });
  it('rejects a new run or changed attempt during job inspection', async () => {
    for (const changed of [
      [run(3, { conclusion: 'failure' }), run(2)],
      [run(2, { run_attempt: 3 })]
    ]) {
      const runs = [run(2)];
      const get = api(runs);
      await expect(
        decide('require', env, async path => {
          if (path.includes('/jobs?')) runs.splice(0, runs.length, ...changed);
          return get(path);
        })
      ).rejects.toThrow(/changed/);
    }
  });
  it('rejects duplicate jobs and duplicate run numbers even when a success appears first', async () => {
    await expect(decide('require', env, api([run(2), run(2)]))).rejects.toThrow(/Ambiguous/);
    const noop = jobs(2, true);
    await expect(
      decide(
        'require',
        env,
        api([run(2, { event: 'schedule' }), run(1)], { 2: [...noop, noop[1]] })
      )
    ).rejects.toThrow();
  });
  it('rejects missing or ambiguous pages and API errors', async () => {
    for (const response of [
      { total_count: 1, workflow_runs: [] },
      {},
      { total_count: 2, workflow_runs: [run(2), run(2)] }
    ]) {
      await expect(
        decide('recover', env, async path =>
          path.startsWith('/git/') ? { object: { sha } } : response
        )
      ).rejects.toThrow();
    }
    await expect(
      decide('recover', env, async () => {
        throw new Error('denied');
      })
    ).rejects.toThrow('denied');
  });
  it.each([
    { status: 'queued', conclusion: null },
    { conclusion: 'cancelled' },
    { conclusion: 'failure' },
    { repository: { full_name: 'fork' } },
    { head_repository: { full_name: 'fork' } },
    { head_branch: 'MAIN' },
    { workflow_id: 5 },
    { path: 'another.yml' },
    { head_sha: 'b'.repeat(40) },
    { event: 'workflow_run' }
  ])('blocks older success if latest evidence is invalid %j', async extra => {
    await expect(decide('require', env, api([run(2, extra), run(1)]))).rejects.toThrow();
  });
  it('requires manual recovery on known failure and a fresh tip for every admission', async () => {
    await expect(
      decide('recover', env, api([run(2, { conclusion: 'failure' })]))
    ).rejects.toThrow();
    await expect(
      decide(
        'recover',
        { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' },
        api([], {}, 'b'.repeat(40))
      )
    ).rejects.toThrow();
    await expect(
      decide('require', { ...env, GITHUB_REF: 'refs/heads/MAIN' }, api([run(2)]))
    ).rejects.toThrow();
    await expect(
      decide('require', { ...env, GITHUB_REPOSITORY: 'other/repo' }, api([run(2)]))
    ).rejects.toThrow();
  });
  it('does not accept mixed attempts, incomplete jobs or ambiguous no-ops', async () => {
    const good = jobs(2);
    for (const bad of [
      good.slice(1),
      good.slice(0, -1),
      [...good, good[1]],
      jobs(2, true).slice(1),
      ...[
        { run_attempt: 1 },
        { head_sha: 'b'.repeat(40) },
        { conclusion: 'skipped' },
        { conclusion: 'failure' },
        { run_id: 1 }
      ].map(extra => [...good.slice(0, -1), { ...good.at(-1), ...extra }]),
      [jobs(2, true)[0], ...good.slice(1)]
    ]) {
      await expect(
        decide('require', env, api([run(2, { event: 'schedule' }), run(1)], { 2: bad }))
      ).rejects.toThrow();
    }
  });
  it('only waits for missing or pending CI, bounded by 30 minutes', async () => {
    const pending = api([run(2, { status: 'in_progress', conclusion: null })]);
    let clock = 0;
    const sleep = vi.fn(async ms => {
      clock += ms;
    });
    await expect(decide('wait', env, pending, { now: () => clock, sleep })).rejects.toThrow(
      /timed out/
    );
    expect(clock).toBe(1800000);
    await expect(
      decide('wait', env, api([run(2, { conclusion: 'failure' })]), {
        sleep: () => {
          throw new Error('unexpected sleep');
        }
      })
    ).rejects.toThrow(/unsuccessful/);
    let current = api();
    expect(
      await decide('wait', env, path => current(path), {
        sleep: () => {
          current = api([run(2)]);
        }
      })
    ).toBe(true);
  });
});

describe('CI workflow wiring', () => {
  const { jobs } = workflow;
  it('admits recovery only under a read-only token and keeps PR/push independent', () => {
    expect(workflow.on.schedule).toHaveLength(1);
    expect(workflow.on).toHaveProperty('workflow_dispatch');
    expect(jobs.admission.permissions).toEqual({ actions: 'read', contents: 'read' });
    const recovery = jobs.admission.steps.find(step => step.run?.includes('main-ci-evidence.mjs'));
    expect(recovery.if).toBe(
      "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'"
    );
    for (const name of ['lint', 'test', 'windows-docker-credential-safety', 'security']) {
      expect(jobs[name].needs).toBe('admission');
      expect(jobs[name].if).toBe(
        "!cancelled() && (github.event_name == 'pull_request' || github.event_name == 'push' || (needs.admission.result == 'success' && needs.admission.outputs.full == 'true'))"
      );
    }
  });
  it('pins actual job names, fatal integration and exact minimum packed install', () => {
    const names = Object.values(jobs)
      .filter(job => !job.strategy && job !== jobs.admission)
      .map(job => job.name);
    names.push(
      ...jobs.test.strategy.matrix['node-version'].map(v => jobs.test.name + ' (' + v + ')')
    );
    expect([...requiredJobs].sort()).toEqual(names.sort());
    expect(jobs.integration.steps.at(-1)).toMatchObject({ run: 'npm run test:integration' });
    expect(jobs.integration.steps.at(-1)).not.toHaveProperty('continue-on-error');
    expect(jobs.build.steps[1].with['node-version']).toBe('22.12.0');
    expect(jobs.build.steps.at(-1).run).toContain('warp-sql-server-mcp --version');
    expect(jobs.coverage.concurrency.group).toContain("github.event_name != 'pull_request'");
    expect(
      jobs.coverage.steps.find(s => s.uses?.startsWith('codecov/')).with.fail_ci_if_error
    ).toContain("github.event_name != 'pull_request'");
  });
});

it('does not mistake an unrelated API collection for missing CI', async () => {
  const get = api();
  await expect(
    decide('recover', env, async p =>
      p.includes('/runs?') ? { total_count: 0, jobs: [] } : get(p)
    )
  ).rejects.toThrow();
});
