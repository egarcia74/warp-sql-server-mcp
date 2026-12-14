import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import YAML from 'yaml';
import { collectMetrics, trackAlerts } from '../../scripts/ci/security-triage.mjs';

const workflow = YAML.parse(readFileSync('.github/workflows/security-triage.yml', 'utf8'));
const alert = {
  number: 1,
  state: 'open',
  dependency: { package: { name: 'private-name' } },
  security_advisory: { severity: 'high', summary: 'private-detail' }
};
const page = Array.from({ length: 100 }, (_, i) => ({ ...alert, number: i + 1 }));
const collect = pages => collectMetrics(() => JSON.stringify(pages));

describe('Dependabot metrics', () => {
  it('writes the unavailable artifact, summary and safe outputs even when gh is inaccessible', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'triage-report-'));
    try {
      const summary = join(cwd, 'summary');
      const outputs = join(cwd, 'outputs');
      execFileSync(process.execPath, [resolve('scripts/ci/security-triage.mjs'), 'snapshot'], {
        cwd,
        env: { PATH: cwd, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: outputs }
      });
      expect(JSON.parse(readFileSync(join(cwd, 'security-metrics.json'), 'utf8'))).toMatchObject({
        status: 'unavailable',
        open_alerts: null
      });
      expect(readFileSync(summary, 'utf8')).toContain('Open alerts: unknown');
      expect(readFileSync(outputs, 'utf8')).toBe('status=unavailable\ncount=\n');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it('only treats a verified empty page as zero', () => {
    expect(collect([[]])).toMatchObject({ status: 'secure', open_alerts: 0 });
  });

  it('uses one paginated read and exposes only aggregates', () => {
    const api = vi.fn(() => JSON.stringify([page, [{ ...alert, number: 101 }]]));
    const report = collectMetrics(api);
    expect(api).toHaveBeenCalledTimes(1);
    expect(api).toHaveBeenCalledWith([
      'api',
      'repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100',
      '--paginate',
      '--slurp'
    ]);
    expect(report).toEqual({
      last_updated: expect.any(String),
      status: 'monitoring',
      open_alerts: 101
    });
  });

  it.each([
    ['no pages', []],
    ['not pages', [alert]],
    ['a malformed page', [page, null]],
    ['duplicate IDs', [page, [alert]]],
    ['partial page', [[alert], [{ ...alert, number: 2 }]]],
    ['empty trailing page', [page, []]],
    ['unexpected state', [[{ ...alert, state: 'closed' }]]],
    ['invalid ID', [[{ ...alert, number: -1 }]]],
    ['missing package', [[{ ...alert, dependency: {} }]]],
    ['missing advisory', [[{ ...alert, security_advisory: {} }]]]
  ])('reports unavailable for %s', (_, pages) => {
    expect(collect(pages)).toMatchObject({ status: 'unavailable', open_alerts: null });
  });

  it.each(['denied', 'timeout', 'partial response then failure', 'invalid JSON'])(
    'fails closed on %s',
    failure => {
      const report = collectMetrics(() => {
        if (failure === 'invalid JSON') return 'not JSON';
        throw Object.assign(new Error(failure), { stdout: JSON.stringify([page]) });
      });
      expect(report).toMatchObject({ status: 'unavailable', open_alerts: null });
    }
  );
});

describe('Generic reminder', () => {
  it('creates one generic reminder for a verified positive snapshot', () => {
    const api = vi.fn(() => '[[]]');
    trackAlerts('monitoring', '1', api);
    expect(api).toHaveBeenCalledTimes(2);
    const args = api.mock.calls[1][0];
    expect(args.slice(0, 2)).toEqual(['issue', 'create']);
    expect(args.join(' ')).not.toMatch(/private-|severity|CVE|GHSA/);
    const title = args[args.indexOf('--title') + 1];
    const found = vi.fn(() =>
      JSON.stringify([[{ title, user: { login: 'github-actions[bot]' } }]])
    );
    trackAlerts('monitoring', '1', found);
    expect(found).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['unavailable', ''],
    ['secure', '0'],
    ['monitoring', '0'],
    ['monitoring', ''],
    ['', '1']
  ])('refuses %s/%s', (status, count) => {
    const api = vi.fn();
    expect(() => trackAlerts(status, count, api)).toThrow();
    expect(api).not.toHaveBeenCalled();
  });

  it.each(['[]', 'null', '[[{}]]', 'invalid'])('does not write when lookup returns %s', value => {
    const api = vi.fn(() => value);
    expect(() => trackAlerts('monitoring', '1', api)).toThrow();
    expect(api).toHaveBeenCalledTimes(1);
  });
});

describe('Security workflow trust boundaries', () => {
  it('keeps writes separate and reports before failing', () => {
    const { snapshot, reminder } = workflow.jobs;
    expect(workflow.permissions).toEqual({});
    expect(snapshot.permissions).toEqual({ contents: 'read', 'vulnerability-alerts': 'read' });
    expect(reminder.permissions).toEqual({ contents: 'read', issues: 'write' });
    expect(reminder.needs).toBe('snapshot');
    expect(reminder.if).toContain("needs.snapshot.outputs.status == 'monitoring'");
    expect(reminder.concurrency['cancel-in-progress']).toBe(false);
    for (const job of [snapshot, reminder]) {
      expect(job.steps[0].run).toContain('refs/heads/main');
      expect(job.steps[0].run).toContain('egarcia74/warp-sql-server-mcp');
      expect(job.steps[1].with).toMatchObject({
        ref: '${{ github.sha }}',
        'persist-credentials': false
      });
    }
    const upload = snapshot.steps.find(step => step.uses?.startsWith('actions/upload-artifact@'));
    expect(upload.with).toMatchObject({
      name: 'security-metrics',
      path: 'security-metrics.json',
      'if-no-files-found': 'error'
    });
    expect(snapshot.steps.at(-1).run).toContain('exit 1');
  });
});

it('rejects a reminder before invoking gh without an explicit token', () => {
  vi.stubEnv('GH_TOKEN', '   ');
  try {
    expect(() => trackAlerts('monitoring', '1')).toThrow('Missing workflow token');
  } finally {
    vi.unstubAllEnvs();
  }
});
