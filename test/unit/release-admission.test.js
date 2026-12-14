import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { it, expect, vi } from 'vitest';
import { publicationCandidate } from '../../scripts/ci/publication-candidate.mjs';

const load = name => parse(readFileSync('.github/workflows/' + name + '.yml', 'utf8')).jobs;
const release = load('release');
const npm = load('npm-publish');
const name = '@egarcia74/warp-sql-server-mcp';
const version = '2.2.0';
const tag = 'a'.repeat(40);
const registry = { name, versions: { '1.0.0': {} } };
const check = (data, overrides = {}) =>
  publicationCandidate({
    name,
    version,
    resolveTag: () => tag,
    readRegistry: async () => data,
    ...overrides
  });

it('skips ordinary edits and existing versions, allows only confirmed absence', async () => {
  const readRegistry = vi.fn();
  expect(await check(null, { resolveTag: () => null, readRegistry })).toBeNull();
  expect(readRegistry).not.toHaveBeenCalled();
  expect(await check({ name, versions: { [version]: {} } })).toBeNull();
  expect(await check(registry)).toEqual({ version, tag });
});
it.each([null, {}, { name, versions: {} }, { name, versions: [] }, { ...registry, name: 'other' }])(
  'rejects ambiguous registry data %j',
  async data => {
    await expect(check(data)).rejects.toThrow();
  }
);
it('fails closed on registry and ref errors and detects tag movement', async () => {
  await expect(
    check(registry, {
      readRegistry: async () => {
        throw new Error('offline');
      }
    })
  ).rejects.toThrow('offline');
  await expect(
    check(registry, {
      resolveTag: () => {
        throw new Error('denied');
      }
    })
  ).rejects.toThrow('denied');
  for (const changed of [null, 'b'.repeat(40)])
    await expect(
      check(registry, { expectedTag: tag, resolveTag: () => changed })
    ).rejects.toThrow();
  await expect(check(registry, { version: '2.2.0\nfoo=bar' })).rejects.toThrow();
});
it('requires read-only CI before release writes and rechecks before tagging the dispatched SHA', () => {
  const admission = release['check-changes'];
  expect(admission.permissions).toEqual({ contents: 'read', actions: 'read' });
  expect(admission.steps.at(-1).run).toContain('main-ci-evidence.mjs require');
  expect(admission.steps.at(-1).if).toContain('!inputs.dry_run');
  expect(release.release.needs).toBe('check-changes');
  const steps = release.release.steps;
  const index = steps.findIndex(s => s.name.startsWith('Create Git tag'));
  expect(steps[index - 1].run).toContain('main-ci-evidence.mjs require');
  expect(steps[index].run).toContain(' -m "Release v$VERSION" "$GITHUB_SHA"');
});
it('keeps the wait outside OIDC and gates the final tree check on a stable tag', () => {
  expect(npm.admit.permissions).toEqual({ contents: 'read', actions: 'read' });
  expect(npm.admit.steps.at(-1).run).toContain('main-ci-evidence.mjs wait');
  expect(npm.publish.needs).toBe('admit');
  expect(npm.publish.if).toContain('needs.admit.outputs.tag');
  const steps = npm.publish.steps;
  const i = steps.findIndex(s => s.name === 'Publish to npm');
  expect(steps[i - 2].env.EXPECTED_TAG).toContain('needs.admit.outputs.tag');
  expect(steps[i - 1].run).toContain('verify-publish-tree.mjs');
});

it('pins Ubuntu system tools and restricts their child PATH', () => {
  for (const [script, tool] of [
    ['publication-candidate', 'git'],
    ['security-triage', 'gh']
  ]) {
    const helper = readFileSync('scripts/ci/' + script + '.mjs', 'utf8');
    expect(helper).toContain("execFileSync('/usr/bin/" + tool + "'");
    expect(helper).toContain("PATH: '/usr/bin:/bin'");
  }
});

it('bounds tag input and rejects empty suffixes and whitespace', async () => {
  const longest = '1.2.3-' + 'a'.repeat(250);
  expect(await check(registry, { version: longest })).toEqual({ version: longest, tag });
  for (const invalid of [longest + 'a', '1.2.3-', '1.2.3+', '1.2.3 ', '1.2.3\n']) {
    await expect(check(registry, { version: invalid })).rejects.toThrow();
  }
});
