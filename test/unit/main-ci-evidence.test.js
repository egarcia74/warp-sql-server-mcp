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

function jobs(id, noop = false, attempt = 2) {
  const base = {
    run_id: id,
    head_sha: sha,
    run_attempt: attempt,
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

function admissionFailure(id, expanded = false, attempt = 1) {
  const list = jobs(id, true, attempt);
  list[0] = {
    ...list[0],
    conclusion: 'failure',
    steps: [
      ['Set up job', 'success', 1],
      ['Require canonical main before recovery checkout', 'success', 2],
      ['Checkout recovery policy', 'success', 3],
      ['Check main CI evidence', 'failure', 4],
      ['Run full CI', 'skipped', 5],
      ['No CI required', 'skipped', 6],
      ['Post Checkout recovery policy', 'success', 12],
      ['Complete job', 'success', 13]
    ].map(([name, conclusion, number]) => ({ name, conclusion, number, status: 'completed' }))
  };
  if (expanded) return list;
  return list
    .filter(job => job.name !== 'Tests (24)')
    .map(job => (job.name === 'Tests (22)' ? { ...job, name: 'Tests' } : job));
}

function failedSchedule(id, attempt = 1) {
  return run(id, { event: 'schedule', conclusion: 'failure', run_attempt: attempt });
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
    const match = url.pathname.match(/^\/actions\/runs\/(\d+)\/attempts\/(\d+)\/jobs$/);
    const id = Number(match?.[1]);
    const attempt = Number(match?.[2]);
    expect(id).toBeGreaterThan(0);
    expect(attempt).toBeGreaterThan(0);
    const list = byId[id] ?? jobs(id, false, attempt);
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

  it.each([[[]], [[run(1000)]]])(
    'rechecks the exact main tip after scanning missing CI history %j',
    async runs => {
      const get = api(runs);
      let currentTip = sha;
      await expect(
        decide('recover', env, async path => {
          if (path === '/git/ref/heads/main') return { object: { sha: currentTip } };
          if (path.includes('/actions/workflows/')) currentTip = 'b'.repeat(40);
          return get(path);
        })
      ).rejects.toThrow(/Main has moved/);
      const stableGet = api(runs);
      expect(await decide('recover', env, stableGet)).toBe(true);
      expect(stableGet.mock.calls.filter(([path]) => path === '/git/ref/heads/main')).toHaveLength(
        2
      );
    }
  );

  it.each([
    { initial: [], next: [run(1, { status: 'in_progress', conclusion: null })] },
    { initial: [], next: [run(1, { conclusion: 'failure' })] },
    { initial: [run(1000)], next: [run(1001, { conclusion: 'failure' }), run(1000)] },
    { initial: [run(1000)], next: [run(1000, { run_attempt: 3 })] }
  ])(
    'rejects an exhausted missing history when the second scan changes it %#',
    async ({ initial, next }) => {
      const runs = [...initial];
      let reads = 0;
      const get = api(runs);
      await expect(
        decide('recover', env, async path => {
          if (path.includes('/actions/workflows/') && ++reads === 2) {
            runs.splice(0, runs.length, ...next);
          }
          return get(path);
        })
      ).rejects.toThrow(/CI history changed/);
    }
  );

  it('rechecks stable missing empty, self-only and first-attempt no-op histories', async () => {
    const noop = run(2, { event: 'schedule', run_attempt: 1 });
    for (const runs of [[], [run(1000)], [run(1000), noop]]) {
      const get = api(runs, { 2: jobs(2, true, 1) });
      expect(await decide('recover', env, get)).toBe(true);
      expect(get.mock.calls.filter(([path]) => path.includes('/actions/workflows/'))).toHaveLength(
        2
      );
    }
  });

  it.each([
    [[run(2, { event: 'schedule', run_attempt: 2 })]],
    [[]],
    [
      [
        run(3, { status: 'in_progress', conclusion: null }),
        run(2, { event: 'schedule', run_attempt: 1 })
      ]
    ]
  ])('rejects changed, removed or prepended no-op history %#', async next => {
    const runs = [run(2, { event: 'schedule', run_attempt: 1 })];
    let reads = 0;
    const get = api(runs, { 2: jobs(2, true, 1) });
    await expect(
      decide('recover', env, async path => {
        if (path.includes('/actions/workflows/') && ++reads === 2) {
          runs.splice(0, runs.length, ...next);
        }
        return get(path);
      })
    ).rejects.toThrow(/CI history changed/);
  });

  it('compares the complete second page of missing history including late appended runs', async () => {
    const runs = Array.from({ length: 101 }, (_, i) =>
      run(102 - i, { event: 'schedule', run_attempt: 1 })
    );
    const history = Object.fromEntries(runs.map(r => [r.id, jobs(r.id, true, 1)]));
    expect(await decide('recover', env, api(runs, history))).toBe(true);
    let readFirstPages = 0;
    const get = api(runs, history);
    await expect(
      decide('recover', env, async path => {
        if (
          path.includes('/actions/workflows/') &&
          new URL(path, 'https://example.org').searchParams.get('page') === '1' &&
          ++readFirstPages === 2
        ) {
          runs.push(run(1, { conclusion: 'failure' }));
        }
        return get(path);
      })
    ).rejects.toThrow(/CI history changed/);
  });

  it('does not add missing-history scans to require, wait or manual dispatch', async () => {
    const required = api();
    await expect(decide('require', env, required)).rejects.toThrow(/missing/);
    expect(
      required.mock.calls.filter(([path]) => path.includes('/actions/workflows/'))
    ).toHaveLength(1);
    const waited = api();
    let time = 0;
    await expect(
      decide('wait', env, waited, {
        now: () => time,
        sleep: async () => {
          time = 1800000;
        }
      })
    ).rejects.toThrow(/timed out/);
    expect(waited.mock.calls.filter(([path]) => path.includes('/actions/workflows/'))).toHaveLength(
      1
    );
    const manual = api();
    expect(
      await decide('recover', { ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, manual)
    ).toBe(true);
    expect(manual.mock.calls.filter(([path]) => path.includes('/actions/workflows/'))).toHaveLength(
      0
    );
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

describe('scheduled admission-only failure recovery', () => {
  it('runs fresh full CI after a stable admission failure chain, never authorizes release', async () => {
    const runs = [
      failedSchedule(4),
      run(3, { event: 'schedule', run_attempt: 1 }),
      failedSchedule(2),
      run(1)
    ];
    const history = { 4: admissionFailure(4), 3: jobs(3, true, 1), 2: admissionFailure(2, true) };
    expect(await decide('recover', env, api(runs, history))).toBe(true);
    await expect(decide('require', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
    await expect(decide('wait', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
  });

  it('never masks a previous failed or incomplete substantive run', async () => {
    const runs = [failedSchedule(4), failedSchedule(3), run(2, { conclusion: 'failure' }), run(1)];
    const history = { 4: admissionFailure(4), 3: admissionFailure(3) };
    await expect(decide('recover', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
    runs[2] = run(2);
    history[2] = jobs(2).slice(0, -1);
    await expect(decide('recover', env, api(runs, history))).rejects.toThrow(
      /Missing or unsuccessful/
    );
    runs[2] = run(2, { conclusion: 'cancelled' });
    await expect(decide('recover', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
  });

  it('skips an older pending run and runs full for genuinely exhausted stable history', async () => {
    const history = { 2: admissionFailure(2) };
    expect(
      await decide(
        'recover',
        env,
        api([failedSchedule(2), run(1, { status: 'in_progress', conclusion: null })], history)
      )
    ).toBe(false);
    expect(await decide('recover', env, api([failedSchedule(2)], history))).toBe(true);
  });

  it('rejects malformed admission-only evidence and unknown or incomplete work jobs', async () => {
    const good = admissionFailure(2);
    const [admission, ...work] = good;
    const step = admission.steps[3];
    const expanded = admissionFailure(2, true);
    for (const bad of [
      [{ ...admission, steps: admission.steps.filter(s => s !== step) }, ...work],
      [{ ...admission, steps: [...admission.steps, step] }, ...work],
      [
        {
          ...admission,
          steps: admission.steps.map(s => (s === step ? { ...s, conclusion: 'cancelled' } : s))
        },
        ...work
      ],
      [
        {
          ...admission,
          steps: admission.steps.map(s => (s === step ? { ...s, status: 'in_progress' } : s))
        },
        ...work
      ],
      [...good, work.find(job => job.name === 'Tests')],
      [...expanded, expanded.find(job => job.name === 'Tests (22)')],
      [...good, { ...work[0], name: 'Tests (22)' }],
      [{ ...admission, steps: admission.steps.map(s => (s === step ? null : s)) }, ...work],
      [{ ...admission, steps: [...admission.steps].reverse() }, ...work],
      [...good, { ...work[0], name: 'Unknown' }],
      good.slice(0, -1),
      [admission, { ...work[0], conclusion: 'failure' }, ...work.slice(1)],
      [admission, { ...work[0], run_attempt: 2 }, ...work.slice(1)]
    ]) {
      await expect(
        decide('recover', env, api([failedSchedule(2), run(1)], { 2: bad }))
      ).rejects.toThrow();
    }
    await expect(
      decide('recover', env, api([run(2, { conclusion: 'failure' }), run(1)], { 2: good }))
    ).rejects.toThrow();
  });

  it('does not trust skipped work from a rerun with unverified prior attempt evidence', async () => {
    await expect(
      decide(
        'recover',
        env,
        api([failedSchedule(2, 2), run(1)], { 2: admissionFailure(2, false, 2) })
      )
    ).rejects.toThrow(/unsuccessful/);
    const rerunNoop = id => run(id, { event: 'schedule', run_attempt: 2 });
    for (const [runs, history] of [
      [[rerunNoop(3), failedSchedule(2), run(1)], { 3: jobs(3, true), 2: admissionFailure(2) }],
      [[failedSchedule(3), rerunNoop(2), run(1)], { 3: admissionFailure(3), 2: jobs(2, true) }]
    ]) {
      await expect(decide('recover', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
    }
    // Release/ordinary recovery compatibility: no new admission recovery is being attempted.
    expect(await decide('recover', env, api([rerunNoop(2), run(1)], { 2: jobs(2, true) }))).toBe(
      false
    );
    expect(await decide('require', env, api([rerunNoop(2), run(1)], { 2: jobs(2, true) }))).toBe(
      true
    );
  });

  it('does not treat exhausted rerun no-op history as safely missing validation', async () => {
    const rerunNoop = id => run(id, { event: 'schedule' });
    const firstNoop = run(2, { event: 'schedule', run_attempt: 1 });
    for (const [runs, history] of [
      [[rerunNoop(2)], { 2: jobs(2, true) }],
      [[rerunNoop(3), firstNoop], { 3: jobs(3, true), 2: jobs(2, true, 1) }]
    ]) {
      await expect(decide('recover', env, api(runs, history))).rejects.toThrow(/unsuccessful/);
    }
    expect(await decide('recover', env, api([firstNoop], { 2: jobs(2, true, 1) }))).toBe(true);
  });

  it('scans beyond a decisive full success for an older pending rerun', async () => {
    const history = { 3: admissionFailure(3) };
    const older = run(1, { status: 'in_progress', conclusion: null, run_attempt: 3 });
    expect(await decide('recover', env, api([failedSchedule(3), run(2), older], history))).toBe(
      false
    );
    expect(await decide('recover', env, api([failedSchedule(3), run(2), run(1)], history))).toBe(
      true
    );
    const malformed = { ...older, head_branch: 'OTHER' };
    await expect(
      decide('recover', env, api([failedSchedule(3), run(2), malformed], history))
    ).rejects.toThrow(/identity/);
  });

  it('detects an older rerun that starts during full-history verification', async () => {
    const history = { 3: admissionFailure(3) };
    const runs = [failedSchedule(3), run(2), run(1)];
    let reads = 0;
    const get = api(runs, history);
    await expect(
      decide('recover', env, async path => {
        if (path.includes('/actions/workflows/') && ++reads === 2) {
          runs[2] = run(1, { status: 'in_progress', conclusion: null, run_attempt: 3 });
        }
        return get(path);
      })
    ).rejects.toThrow(/changed/);
  });

  it('checks later pages for older pending reruns after a decisive full success', async () => {
    const runs = [
      failedSchedule(103),
      ...Array.from({ length: 101 }, (_, i) => run(102 - i)),
      run(1, { status: 'in_progress', conclusion: null, run_attempt: 3 })
    ];
    expect(await decide('recover', env, api(runs, { 103: admissionFailure(103) }))).toBe(false);
  });

  it('rejects a changed history or attempt and a moved tip before fresh recovery', async () => {
    for (const changed of [
      [run(3), failedSchedule(2), run(1)],
      [run(2, { event: 'schedule', conclusion: 'failure', run_attempt: 3 }), run(1)]
    ]) {
      const runs = [failedSchedule(2), run(1)];
      const get = api(runs, { 2: admissionFailure(2) });
      await expect(
        decide('recover', env, async path => {
          if (path.includes('/runs/1/')) runs.splice(0, runs.length, ...changed);
          return get(path);
        })
      ).rejects.toThrow(/changed/);
    }
    const runs = [failedSchedule(2)];
    const get = api(runs, { 2: admissionFailure(2) });
    await expect(
      decide('recover', env, async path => {
        if (path.includes('/jobs?')) runs.push(run(1));
        return get(path);
      })
    ).rejects.toThrow(/changed/);
    let tips = 0;
    await expect(
      decide('recover', env, async path => {
        if (path.startsWith('/git/') && ++tips === 2) return { object: { sha: 'b'.repeat(40) } };
        return api([failedSchedule(2), run(1)], { 2: admissionFailure(2) })(path);
      })
    ).rejects.toThrow(/Main has moved/);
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
