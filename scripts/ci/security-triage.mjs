import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const reminderTitle = 'Review open Dependabot alerts';
const severities = new Set(['low', 'medium', 'moderate', 'high', 'critical']);

function gh(args) {
  // Never stream response data or CLI diagnostics into a public workflow log.
  const { GH_TOKEN, HOME } = process.env;
  if (!GH_TOKEN?.trim()) throw new Error('Missing workflow token');
  return execFileSync('/usr/bin/gh', args, {
    env: { PATH: '/usr/bin:/bin', HOME, GH_TOKEN, GH_REPO: 'egarcia74/warp-sql-server-mcp' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120_000,
    maxBuffer: 32 * 1024 * 1024
  });
}

function readPages(request, endpoint) {
  const pages = JSON.parse(
    request(['api', `repos/{owner}/{repo}/${endpoint}&per_page=100`, '--paginate', '--slurp'])
  );
  if (!Array.isArray(pages) || !pages.length) throw new Error('Missing pages');
  for (const [index, page] of pages.entries()) {
    if (
      !Array.isArray(page) ||
      page.length > 100 ||
      (index > 0 && !page.length) ||
      (index < pages.length - 1 && page.length !== 100)
    ) {
      throw new Error('Incomplete pagination');
    }
  }
  return pages.flat();
}

function validAlert(alert) {
  const name = alert?.dependency?.package?.name;
  return (
    Number.isSafeInteger(alert?.number) &&
    alert.number > 0 &&
    alert.state === 'open' &&
    typeof name === 'string' &&
    name.trim().length > 0 &&
    severities.has(alert.security_advisory?.severity)
  );
}

export function collectMetrics(request = gh) {
  const last_updated = new Date().toISOString();
  try {
    const alerts = readPages(request, 'dependabot/alerts?state=open');
    const ids = new Set();
    for (const alert of alerts) {
      if (!validAlert(alert) || ids.has(alert.number)) throw new Error('Invalid open alert');
      ids.add(alert.number);
    }
    return { last_updated, open_alerts: ids.size, status: ids.size ? 'monitoring' : 'secure' };
  } catch {
    return { last_updated, open_alerts: null, status: 'unavailable' };
  }
}

export function trackAlerts(status, count, request = gh) {
  if (
    status !== 'monitoring' ||
    !/^[1-9]\d*$/.test(count) ||
    !Number.isSafeInteger(Number(count))
  ) {
    throw new Error('A verified positive alert count is required');
  }
  const issues = readPages(request, 'issues?state=open&creator=github-actions%5Bbot%5D');
  if (
    !issues.every(
      issue => typeof issue?.title === 'string' && issue.user?.login === 'github-actions[bot]'
    )
  ) {
    throw new Error('Invalid issue lookup');
  }
  if (issues.some(issue => !issue.pull_request && issue.title === reminderTitle)) return;
  request([
    'issue',
    'create',
    '--title',
    reminderTitle,
    '--body',
    'Maintainers should review Dependabot alerts in the private Security view. Keep details out of this issue. Close when triage is complete.'
  ]);
}

function main() {
  if (process.argv[2] === 'reminder') {
    trackAlerts(process.env.ALERT_STATUS, process.env.ALERT_COUNT);
    return;
  }
  if (process.argv[2] !== 'snapshot') throw new Error('Unknown command');
  const metrics = collectMetrics();
  writeFileSync('security-metrics.json', JSON.stringify(metrics) + '\n');
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Dependabot alert inventory\n\nStatus: ${metrics.status}\n\nOpen alerts: ${metrics.open_alerts ?? 'unknown'}\n`
  );
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `status=${metrics.status}\ncount=${metrics.open_alerts ?? ''}\n`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch {
    console.error('Dependabot triage failed. Check workflow permissions and API availability.');
    process.exitCode = 1;
  }
}
