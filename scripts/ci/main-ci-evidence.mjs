// Dependency-free so that admission never needs to install packages or run lifecycle scripts.
import { appendFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const repository = 'egarcia74/warp-sql-server-mcp';
const workflowId = 184739144;
export const requiredJobs = [
  'Code Quality & Linting',
  'Tests (22)',
  'Tests (24)',
  'Windows Docker Credential Safety',
  'Test Coverage',
  'Security Audit',
  'Integration Tests',
  'Packed CLI (22.12.0)'
];

function check(value, message) {
  if (!value) throw new Error(message);
}
function positive(n) {
  return Number.isSafeInteger(n) && n > 0;
}

// The Actions API caps filtered results at 1,000. Stop once a decisive run is
// found. Never interpret a truncated or changing history as an empty history.
async function* pages(get, path, key) {
  let total;
  let previous = Infinity;
  const ids = new Set();
  for (let offset = 0; offset < 1000; offset += 100) {
    const result = await get(
      path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + (1 + offset / 100)
    );
    total ??= result.total_count;
    check(key === 'workflow_runs' || key === 'jobs', 'Unknown CI collection');
    const items = key === 'workflow_runs' ? result.workflow_runs : result.jobs;
    check(
      Number.isSafeInteger(total) &&
        total >= 0 &&
        total === result.total_count &&
        Array.isArray(items) &&
        items.length === Math.min(total - offset, 100),
      'Incomplete CI history'
    );
    if (key === 'workflow_runs') {
      for (const run of items) {
        check(
          positive(run.id) &&
            !ids.has(run.id) &&
            positive(run.run_number) &&
            run.run_number < previous,
          'Ambiguous CI run order'
        );
        ids.add(run.id);
        previous = run.run_number;
      }
    }
    yield* items;
    if (offset + items.length === total) return;
  }
  throw new Error('Too many CI results. Dispatch a new full CI run.');
}

function marker(job, name) {
  return job.steps?.filter(s => s.name === name && s.conclusion === 'success').length === 1;
}

function isNoOp(run, jobs) {
  const admission = jobs.filter(job => job.name === 'CI admission');
  check(admission.length === 1 && admission[0].conclusion === 'success', 'Missing CI admission');
  const full = marker(admission[0], 'Run full CI');
  const noop = marker(admission[0], 'No CI required');
  check(full !== noop, 'Unclear CI admission');
  const work = jobs.filter(job => job !== admission[0]);
  check(new Set(work.map(job => job.name)).size === work.length, 'Duplicate CI job');
  if (noop) {
    // GitHub may skip a matrix before expansion, leaving a single Tests job.
    const expected = work.some(job => job.name === 'Tests')
      ? [...requiredJobs.filter(name => !name.startsWith('Tests (')), 'Tests']
      : requiredJobs;
    check(
      run.event === 'schedule' &&
        work.every(job => job.conclusion === 'skipped') &&
        expected.length === work.length &&
        expected.every(name => work.some(job => job.name === name)),
      'Invalid CI no-op'
    );
    return true;
  }
  for (const name of requiredJobs) {
    const matching = work.filter(job => job.name === name);
    check(
      matching.length === 1 && matching[0].conclusion === 'success',
      'Missing or unsuccessful ' + name
    );
  }
  return false;
}

// A failed admission did not exercise any substantive validation. Only accept
// the exact scheduled failure shape, not cancellation, failed checkout, a
// partial run or a substantive failure hidden behind an admission failure.
function isAdmissionOnlyFailure(jobs) {
  const admission = jobs.filter(job => job.name === 'CI admission');
  if (admission.length !== 1 || admission[0].conclusion !== 'failure') return false;
  const expectedSteps = [
    ['Set up job', 'success'],
    ['Require canonical main before recovery checkout', 'success'],
    ['Checkout recovery policy', 'success'],
    ['Check main CI evidence', 'failure'],
    ['Run full CI', 'skipped'],
    ['No CI required', 'skipped'],
    ['Post Checkout recovery policy', 'success'],
    ['Complete job', 'success']
  ];
  const steps = admission[0].steps;
  if (
    !Array.isArray(steps) ||
    steps.length !== expectedSteps.length ||
    // Iterate our fixed expected shape, not a caller-controlled index or a
    // possibly sparse input array. A missing/null step fails the comparison.
    !expectedSteps.every(([name, conclusion], index) => {
      const step = steps.at(index);
      return step?.name === name && step.conclusion === conclusion && step.status === 'completed';
    })
  )
    return false;
  const work = jobs.filter(job => job !== admission[0]);
  const expected = work.some(job => job.name === 'Tests')
    ? [...requiredJobs.filter(name => !name.startsWith('Tests (')), 'Tests']
    : requiredJobs;
  return (
    work.length === expected.length &&
    work.every(job => job.conclusion === 'skipped') &&
    expected.every(name => work.filter(job => job.name === name).length === 1)
  );
}

// A later run may have started or an attempt restarted while scanning jobs,
// particularly after several days of scheduled no-ops. Re-read through the
// selected run before allowing a release.
function fingerprint(run) {
  return [run.id, run.run_attempt, run.status, run.conclusion].join('/');
}

async function verifyUnchanged(get, path, seen, complete = false) {
  let i = 0;
  for await (const run of pages(get, path, 'workflow_runs')) {
    check(fingerprint(run) === seen[i++], 'CI history changed during verification');
    if (!complete && i === seen.length) return;
  }
  if (complete && i === seen.length) return;
  throw new Error('CI history changed during verification');
}

async function latest(get, sha, self, recoverAdmission = false) {
  const path = '/actions/workflows/' + workflowId + '/runs?branch=main&head_sha=' + sha;
  const seen = [];
  let failedAdmission = false;
  let unsafeNoOp = false;
  let recoveryAnchor = false;
  for await (const run of pages(get, path, 'workflow_runs')) {
    seen.push(fingerprint(run));
    if (run.id === self || run.event === 'pull_request') continue;
    check(
      run.workflow_id === workflowId &&
        run.path === '.github/workflows/ci.yml' &&
        run.repository?.full_name === repository &&
        run.head_repository?.full_name === repository &&
        run.head_branch === 'main' &&
        run.head_sha === sha &&
        positive(run.run_attempt) &&
        ['push', 'schedule', 'workflow_dispatch'].includes(run.event),
      'Unexpected CI identity'
    );
    if (
      ['queued', 'in_progress', 'requested', 'waiting', 'pending'].includes(run.status) &&
      run.conclusion === null
    )
      return 'pending';
    // Older completed runs have been superseded by the decisive full success.
    // Still check every remaining canonical run for a pending rerun.
    if (recoveryAnchor) {
      check(
        run.status === 'completed' &&
          [
            'success',
            'failure',
            'cancelled',
            'skipped',
            'neutral',
            'timed_out',
            'action_required',
            'startup_failure',
            'stale'
          ].includes(run.conclusion),
        'Unexpected older CI state'
      );
      continue;
    }
    const admissionFailure =
      recoverAdmission &&
      run.event === 'schedule' &&
      run.status === 'completed' &&
      run.conclusion === 'failure';
    const unsuccessful = 'Latest CI run unsuccessful. Dispatch a new full CI run.';
    check(
      admissionFailure || (run.status === 'completed' && run.conclusion === 'success'),
      unsuccessful
    );
    const jobs = [];
    const jobPath = '/actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs';
    for await (const job of pages(get, jobPath, 'jobs')) {
      check(
        job.run_id === run.id &&
          job.head_sha === sha &&
          job.run_attempt === run.run_attempt &&
          job.status === 'completed',
        'Mixed or incomplete CI jobs'
      );
      jobs.push(job);
    }
    if (admissionFailure) {
      // Current attempt evidence cannot establish whether an earlier attempt
      // ran (and failed) substantive validation.
      check(run.run_attempt === 1 && !unsafeNoOp && isAdmissionOnlyFailure(jobs), unsuccessful);
      failedAdmission = true;
      continue;
    }
    if (isNoOp(run, jobs)) {
      if (recoverAdmission && run.run_attempt !== 1) {
        check(!failedAdmission, unsuccessful);
        unsafeNoOp = true;
      }
      continue;
    }
    if (failedAdmission) {
      check(jobs.length === requiredJobs.length + 1, 'Unexpected CI jobs');
      recoveryAnchor = true;
      continue;
    }
    await verifyUnchanged(get, path, seen);
    return 'passed';
  }
  if (failedAdmission) {
    await verifyUnchanged(get, path, seen, true);
    return 'recovery-needed';
  }
  // Skipped rerun attempts do not prove that substantive CI never ran.
  check(!unsafeNoOp, 'Latest CI run unsuccessful. Dispatch a new full CI run.');
  if (recoverAdmission) await verifyUnchanged(get, path, seen, true);
  return 'missing';
}

async function verifyTip(get, sha) {
  const tip = await get('/git/ref/heads/main');
  check(tip.object?.sha === sha, 'Main has moved. Retry on the current main SHA.');
}

export async function decide(mode, env, get, { now = Date.now, sleep = delay } = {}) {
  const sha = env.GITHUB_SHA;
  check(['recover', 'require', 'wait'].includes(mode), 'Expected recover, require or wait');
  check(
    env.GITHUB_REPOSITORY === repository &&
      env.GITHUB_REF === 'refs/heads/main' &&
      /^[0-9a-f]{40}$/.test(sha) &&
      positive(Number(env.GITHUB_RUN_ID)),
    'Expected canonical main run'
  );
  const deadline = now() + 1800000;
  while (now() < deadline) {
    await verifyTip(get, sha);
    if (mode === 'recover' && env.GITHUB_EVENT_NAME === 'workflow_dispatch') return true;
    const state = await latest(
      get,
      sha,
      Number(env.GITHUB_RUN_ID),
      mode === 'recover' && env.GITHUB_EVENT_NAME === 'schedule'
    );
    if (mode === 'recover') {
      if (state === 'recovery-needed' || state === 'missing') {
        await verifyTip(get, sha);
        return true;
      }
      return false;
    }
    if (state === 'passed') {
      await verifyTip(get, sha);
      check(mode !== 'wait' || now() < deadline, 'CI wait timed out');
      return true;
    }
    check(mode === 'wait', 'Current main CI is ' + state);
    await sleep(Math.max(0, Math.min(30000, deadline - now())));
  }
  throw new Error('CI wait timed out. Retry manually after main CI succeeds.');
}

async function github(path) {
  const token = process.env.GH_TOKEN;
  check(token, 'Missing GitHub read token');
  const response = await globalThis.fetch('https://api.github.com/repos/' + repository + path, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    redirect: 'error',
    cache: 'no-store',
    signal: globalThis.AbortSignal.timeout(15000)
  });
  check(response.ok, 'GitHub API returned HTTP ' + response.status);
  return response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2];
  const full = await decide(mode, process.env, github);
  if (mode === 'recover') appendFileSync(process.env.GITHUB_OUTPUT, 'full=' + full + '\n');
}
