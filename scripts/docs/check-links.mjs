/**
 * Only run in a trusted worktree. Markdown authors and HTTP redirects choose
 * network destinations, including hosts reachable from the developer machine.
 * The separately pinned docs workflow has its own configuration.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { URL, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import MarkdownIt from 'markdown-it';
import { parseFragment } from 'parse5';

const markdown = new MarkdownIt({ linkify: true, html: true });
// Bare hostnames would mistake file names and version strings for websites.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

async function* documents(directory) {
  confined(await fs.realpath(confined(directory)));
  for await (const entry of await fs.opendir(directory)) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && !['node_modules', '.git', '.worktrees'].includes(entry.name)) {
      yield* documents(file);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      yield file;
    }
  }
}

function* descendants(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    yield node;
    // Preserve document order even for deeply nested HTML.
    for (let i = (node.childNodes?.length ?? 0) - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
}

function headingSlug(heading) {
  let text = '';
  for (const child of descendants(heading)) {
    if (child.nodeName === '#text') text += child.value;
  }
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

// Parse the rendered document once. Markdown references and literal HTML share
// the same link handling, and escaped examples in code remain plain text.
async function parseDocument(file) {
  const anchors = new Set();
  const links = new Set();
  const html = markdown.render(await readRegularFile(file));
  for (const node of descendants(parseFragment(html))) {
    for (const { name, value } of node.attrs ?? []) {
      if (name === 'id' || (node.tagName === 'a' && name === 'name')) anchors.add(value);
      if ((name === 'href' || name === 'src') && value) links.add(value);
    }
    if (/^h[1-6]$/.test(node.tagName)) {
      const slug = headingSlug(node);
      let anchor = slug;
      for (let i = 1; anchors.has(anchor); i++) anchor = slug + '-' + i;
      anchors.add(anchor);
    }
  }
  return { anchors, links };
}

function duration(value) {
  const match = /^(\d+)(ms|s)$/.exec(value);
  if (!match) throw new Error('Expected a duration in seconds or milliseconds');
  return Math.min(60000, Number(match[1]) * (match[2] === 's' ? 1000 : 1));
}

// These are the only profiles supported by the local CI configuration. Never
// copy a header value from disk into a request, even after a redirect.
const githubHeaders = { 'User-Agent': 'warp-sql-server-mcp-link-checker' };
const apiHeaders = { ...githubHeaders, Accept: 'application/vnd.github+json' };
const profiles = [
  { urls: ['https://api.github.com'], headers: apiHeaders },
  { urls: ['https://github.com'], headers: githubHeaders }
];

function headersFor(url, config) {
  if (!config.httpHeaders) return {};
  if (url.origin === 'https://api.github.com') return apiHeaders;
  if (url.origin === 'https://github.com') return githubHeaders;
  return {};
}

function retryDelay(value, config) {
  const wait = Number.isFinite(Number(value))
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  if (!value || !Number.isFinite(wait)) return duration(config.fallbackRetryDelay ?? '2s');
  return Math.max(0, Math.min(wait, 60000));
}

// Resolve redirects ourselves so credentials cannot be forwarded to another origin.
// Cancel GET bodies as soon as headers arrive, including on errors and redirects.
export async function checkRemote(link, config, request = globalThis.fetch) {
  let url = new URL(link);
  let method = 'HEAD';
  let retries = 0;
  let redirects = 0;
  for (;;) {
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Expected an HTTP(S) URL without credentials');
    }
    const response = await request(url, {
      method,
      redirect: 'manual',
      credentials: 'omit',
      headers: headersFor(url, config),
      signal: globalThis.AbortSignal.timeout(duration(config.timeout ?? '10s'))
    });
    await response.body?.cancel();
    if ((config.aliveStatusCodes ?? [200]).includes(response.status)) return;
    const location = response.headers.get('location');
    if (location && [301, 302, 303, 307, 308].includes(response.status)) {
      if (++redirects > 8) throw new Error('Too many redirects');
      url = new URL(location, url);
    } else if (
      response.status === 429 &&
      config.retryOn429 &&
      retries < Math.min(config.retryCount, 3)
    ) {
      retries++;
      await delay(retryDelay(response.headers.get('retry-after'), config));
    } else if (method === 'HEAD' && response.status !== 429) {
      method = 'GET';
    } else {
      throw new Error('HTTP ' + response.status);
    }
  }
}

function confined(file) {
  const relative = path.relative(process.cwd(), file);
  if (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep)) {
    throw new Error('Link outside repository');
  }
  return file;
}

// O_NOFOLLOW prevents final-component symlinks. O_NONBLOCK ensures that a
// FIFO cannot hang the process before the regular-file check. On platforms
// without O_NOFOLLOW, inspect the path *after* opening and require it to
// identify the same regular file. Never reopen a checked pathname to read it.
export async function readRegularFile(file, io = fs) {
  confined(file);
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = io.constants;
  const reason =
    file === '.markdown-link-check.json'
      ? 'Link configuration must be a regular file'
      : 'Markdown input must be a regular file';
  const handle = await io
    .open(file, O_RDONLY | (O_NOFOLLOW ?? 0) | (O_NONBLOCK ?? 0))
    .catch(error => {
      if (['ELOOP', 'EISDIR', 'EMLINK'].includes(error.code))
        throw new Error(reason, { cause: error });
      throw error;
    });
  try {
    const opened = await handle.stat({ bigint: true });
    if (!opened.isFile()) throw new Error(reason);
    if (!O_NOFOLLOW) {
      const current = await io.lstat(file, { bigint: true });
      if (
        !current.isFile() ||
        !opened.ino ||
        opened.dev == null ||
        opened.dev !== current.dev ||
        opened.ino !== current.ino
      )
        throw new Error(reason);
    }
    confined(await io.realpath(file));
    return await handle.readFile('utf8');
  } finally {
    await handle.close();
  }
}

async function checkLocal(file, link, anchors) {
  if (link.startsWith('#')) {
    if (!anchors.has(decodeURIComponent(link.slice(1)))) throw new Error('Missing section');
    return;
  }
  const target = decodeURIComponent(link.split(/[?#]/, 1)[0]);
  const resolved = confined(path.resolve(path.dirname(file), target));
  confined(await fs.realpath(resolved));
}

// The checked-in file uses legacy pattern syntax. Treat those exact strings
// as identifiers, never as executable regular expressions or replacement text.
const prefixes = new Map([
  ['^http://localhost', 'http://localhost'],
  ['^https://localhost', 'https://localhost'],
  ['^file://', 'file://'],
  ['^mailto:', 'mailto:'],
  ['^#.*', '#']
]);

async function readConfig(args) {
  if (args.length === 0) return { ignore: [] };
  if (args.length !== 2 || args[0] !== '--config' || args[1] !== '.markdown-link-check.json') {
    throw new Error(
      'Usage: node scripts/docs/check-links.mjs [--config .markdown-link-check.json]'
    );
  }
  const config = JSON.parse(await readRegularFile('.markdown-link-check.json'));
  if (!isDeepStrictEqual(config.httpHeaders, profiles)) throw new Error('Unsupported httpHeaders');
  if (
    !isDeepStrictEqual(config.replacementPatterns, [
      { pattern: '^/docs/', replacement: '{{BASEURL}}/docs/' }
    ])
  ) {
    throw new Error('Unsupported replacementPatterns');
  }
  if (!Array.isArray(config.ignorePatterns)) throw new Error('Expected ignorePatterns list');
  const ignore = config.ignorePatterns.map(rule => {
    if (!prefixes.has(rule?.pattern) || Object.keys(rule).length !== 1)
      throw new Error('Unsupported ignorePatterns');
    return prefixes.get(rule.pattern);
  });
  return { ...config, ignore, rootDocs: true };
}

async function main(args) {
  const config = await readConfig(args);
  const remote = new Map();
  let count = 0;
  for await (const file of documents('.')) {
    const { anchors, links } = await parseDocument(file);
    for (const original of links) {
      if (config.ignore.some(prefix => original.startsWith(prefix))) continue;
      count++;
      const link =
        config.rootDocs && original.startsWith('/docs/') ? process.cwd() + original : original;
      if (/^https?:/i.test(link)) {
        if (!remote.has(link)) remote.set(link, []);
        remote.get(link).push(file);
      } else if (!/^mailto:/i.test(link)) {
        try {
          await checkLocal(file, link, anchors);
        } catch (error) {
          console.error('%s: %s (%s)', file, original, error.message);
          process.exitCode = 1;
        }
      }
    }
  }
  // Share an iterator to bound parallel requests across all documents.
  const jobs = remote.entries();
  async function worker() {
    for (const [link, files] of jobs) {
      try {
        await checkRemote(link, config);
      } catch (error) {
        const url = new URL(link);
        console.error('%s: %s%s (%s)', files.join(', '), url.origin, url.pathname, error.message);
        process.exitCode = 1;
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  console.log('Checked %d links (%d unique external URLs)', count, remote.size);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
