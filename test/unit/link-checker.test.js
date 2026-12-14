import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { checkRemote } from '../../scripts/docs/check-links.mjs';

const pkg = createRequire(import.meta.url)('../../package.json');
const config = createRequire(import.meta.url)('../../.markdown-link-check.json');
let root;

function prepare(fixture = {}) {
  const result = spawnSync(
    process.execPath,
    [path.resolve('test/unit/fixtures/link-check-fixture.mjs')],
    {
      cwd: root,
      input: JSON.stringify({ config, ...fixture }),
      encoding: 'utf8',
      timeout: 10000
    }
  );
  expect(result.status, result.stderr).toBe(0);
}

function run(script, ...extra) {
  const [cmd, entry, ...args] = pkg.scripts[script].split(' ');
  expect(cmd).toBe('node');
  return spawnSync(process.execPath, [path.resolve(entry), ...args, ...extra], {
    cwd: root,
    encoding: 'utf8',
    timeout: 10000
  });
}

describe('Markdown link commands', () => {
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'link-check-'));
  });

  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  test.each(['links:check', 'links:check:ci'])(
    '%s resolves nested references, images and fragments, skipping code',
    script => {
      const nested = [
        '# Section',
        '[jump](#section) [reference][ref] ![image](../image%201.png)',
        '',
        '[ref]: ../README.md#documentation',
        '',
        '`[code](missing)`',
        '~~~',
        '[example](nope)',
        '~~~'
      ].join('\n');
      prepare({ readme: '# Documentation', nested });
      const ok = run(script);
      expect(ok.status, ok.stderr).toBe(0);
      prepare({ nested: nested + '\n![missing](absent.png)\n[broken][bad]\n\n[bad]: absent.md' });
      const broken = run(script);
      expect(broken.status).toBe(1);
      expect(broken.stderr).toContain('absent.png');
      expect(broken.stderr).toContain('absent.md');
      expect(broken.stderr).toContain('nested.md');
    }
  );

  test.each(['links:check', 'links:check:ci'])(
    '%s validates inline and block HTML without parsing comments or code',
    script => {
      prepare({
        readme: [
          'Inline <a href="lost.md">here</a> <img src="lost.png">',
          '',
          '<div>',
          "<a href='lost-block.md'>block</a> <img src=lost-block.png>",
          '</div>',
          '',
          '<!-- <a href="hidden.md">comment</a> -->',
          '`<img src="example.png">`'
        ].join('\n')
      });
      const result = run(script);
      expect(result.status).toBe(1);
      for (const missing of ['lost.md', 'lost.png', 'lost-block.md', 'lost-block.png'])
        expect(result.stderr).toContain(missing);
      expect(result.stderr).not.toMatch(/hidden\.md|example\.png/);
    }
  );

  test('uses rendered heading text and HTML id/name targets for local jumps', () => {
    prepare({
      readme: [
        '# [Guide](README.md)',
        '# **Guide**',
        '<a name="legacy"></a>',
        '<div id="custom"></div>',
        '',
        '[jump](#guide) [duplicate](#guide-1) [named](#legacy) [id](#custom)'
      ].join('\n')
    });
    const result = run('links:check');
    expect(result.status, result.stderr).toBe(0);
  });

  test('local validates same-page anchors while CI uses ignores and /docs/ replacement', () => {
    prepare({ nested: '[broken](#nope)' });
    expect(run('links:check').status).toBe(1);
    prepare({
      nested:
        '[broken](#nope) [root](/docs/nested.md) [ignored](http://localhost:1) [mail](mailto:dev@example.org)'
    });
    const ci = run('links:check:ci');
    expect(ci.status, ci.stderr).toBe(0);
  });

  test.each([
    ['--config'],
    ['--config', 'other.json'],
    ['--config', '.markdown-link-check.json', 'extra'],
    ['--unknown']
  ])('rejects unsupported arguments %s %s', (...args) => {
    prepare();
    const result = run('links:check', ...args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Usage:');
  });

  test.skipIf(process.platform === 'win32')(
    'rejects symlinked configuration before reading it',
    () => {
      prepare({ symlinkConfig: true });
      const result = run('links:check:ci');
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('regular file');
    }
  );

  test.each([
    ['httpHeaders', { urls: ['https://github.com'], headers: { 'User-Agent': 'from-file' } }],
    [
      'httpHeaders',
      {
        urls: ['https://api.github.com'],
        headers: { ...config.httpHeaders[0].headers, Authorization: 'private' }
      }
    ],
    ['httpHeaders', { urls: ['https://example.org'], headers: config.httpHeaders[1].headers }],
    ['ignorePatterns', { pattern: '^(a+)+$' }],
    ['replacementPatterns', { pattern: '^/docs/', replacement: '../' }],
    ['replacementPatterns', { pattern: '^.*', replacement: '{{BASEURL}}/docs/' }]
  ])('rejects unsupported trailing %s rules even with no Markdown', (name, unsupported) => {
    prepare({ config: { ...config, [name]: [...config[name], unsupported] } });
    const result = run('links:check:ci');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(name);
  });

  test('rejects paths outside the repository, including symlink escapes', () => {
    prepare({ outside: true, readme: '[parent](../) [symlink](outside)' });
    const result = run('links:check:ci');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('../');
    expect(result.stderr).toContain('outside');
  });
});

describe('HTTP link checks', () => {
  const response = (status, headers = {}) => ({ status, headers: new globalThis.Headers(headers) });
  test('rechecks headers at every redirect, falls back to GET and accepts configured 206', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(response(302, { location: 'https://github.com.example.org/' }))
      .mockResolvedValueOnce(response(405))
      .mockResolvedValueOnce(response(206));
    await checkRemote('https://github.com/', config, request);
    expect(request.mock.calls[0][1].headers).toHaveProperty('User-Agent');
    expect(request.mock.calls[1][1].headers).toEqual({});
    expect(request.mock.calls[2][1].method).toBe('GET');
    expect(request.mock.calls[0][1].signal).toBeInstanceOf(globalThis.AbortSignal);
  });
  test('uses fixed profiles only on exact GitHub origins', async () => {
    const request = vi.fn().mockResolvedValue(response(200));
    await checkRemote('https://api.github.com/path', config, request);
    await checkRemote('https://github.com/path', config, request);
    await checkRemote('http://github.com/path', config, request);
    await checkRemote('https://github.com:8042/', config, request);
    expect(request.mock.calls.map(([, opts]) => opts.headers)).toEqual([
      { 'User-Agent': 'warp-sql-server-mcp-link-checker', Accept: 'application/vnd.github+json' },
      { 'User-Agent': 'warp-sql-server-mcp-link-checker' },
      {},
      {}
    ]);
  });
  test('retries a bounded number of times on rate limiting', async () => {
    const request = vi.fn().mockResolvedValue(response(429, { 'Retry-After': '0' }));
    await expect(checkRemote('https://example.org/', config, request)).rejects.toThrow('429');
    expect(request).toHaveBeenCalledTimes(1 + config.retryCount);
  });
  test.each(['file:///tmp/x', 'https://user:pass@example.org/'])(
    'rejects unsafe redirect %s',
    async location => {
      const request = vi.fn().mockResolvedValue(response(301, { location }));
      await expect(checkRemote('https://example.org/', {}, request)).rejects.toThrow();
      expect(request).toHaveBeenCalledTimes(1);
    }
  );
  test('fails on redirect loops and network errors', async () => {
    const loop = vi.fn().mockResolvedValue(response(302, { location: '/' }));
    await expect(checkRemote('https://example.org/', {}, loop)).rejects.toThrow(/redirect/);
    expect(loop.mock.calls.length).toBeLessThanOrEqual(9);
    const offline = vi.fn().mockRejectedValue(new Error('timeout'));
    await expect(checkRemote('https://example.org/', {}, offline)).rejects.toThrow('timeout');
  });
});
