/** Local link checks. The separately pinned docs workflow has its own configuration. */
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { URL, pathToFileURL } from 'node:url';
import MarkdownIt from 'markdown-it';
import { parseFragment } from 'parse5';

const markdown = new MarkdownIt({ linkify: true, html: true });
// Bare hostnames would mistake file names and version strings for websites.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

function* documents(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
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
function parseDocument(file) {
  const anchors = new Set();
  const links = new Set();
  const html = markdown.render(fs.readFileSync(file, 'utf8'));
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

function headersFor(url, config) {
  const result = {};
  for (const { urls, headers } of config.httpHeaders ?? []) {
    if (!urls.some(prefix => new URL(prefix).origin === url.origin)) continue;
    for (const name of ['Accept', 'User-Agent']) {
      if (headers[name]) result[name] = headers[name];
    }
  }
  return result;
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

function checkLocal(file, link, anchors) {
  if (link.startsWith('#')) {
    if (!anchors.has(decodeURIComponent(link.slice(1)))) throw new Error('Missing section');
    return;
  }
  const target = decodeURIComponent(link.split(/[?#]/, 1)[0]);
  const resolved = confined(path.resolve(path.dirname(file), target));
  confined(fs.realpathSync(resolved));
}

async function main(args) {
  const config = args[0] === '--config' ? JSON.parse(fs.readFileSync(args[1], 'utf8')) : {};
  const remote = new Map();
  let count = 0;
  for (const file of documents('.')) {
    const { anchors, links } = parseDocument(file);
    for (const original of links) {
      if (config.ignorePatterns?.some(({ pattern }) => new RegExp(pattern).test(original)))
        continue;
      count++;
      let link = original;
      for (const { pattern, replacement } of config.replacementPatterns ?? []) {
        link = link.replace(new RegExp(pattern), replacement.replace('{{BASEURL}}', process.cwd()));
      }
      if (/^https?:/i.test(link)) {
        if (!remote.has(link)) remote.set(link, []);
        remote.get(link).push(file);
      } else if (!/^mailto:/i.test(link)) {
        try {
          checkLocal(file, link, anchors);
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
