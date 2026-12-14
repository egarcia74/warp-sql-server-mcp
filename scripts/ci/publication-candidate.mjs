// Dependency-free so admission runs before npm ci, with no publish credential.
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const project = 'egarcia74/warp-sql-server-mcp';
const packageName = '@' + project;

// Match the release-tree verifier's core and optional suffix grammar.
function validVersion(version) {
  if (typeof version !== 'string' || version.length > 256) return false;
  const index = version.search(/[-+]/);
  if (index >= 0 && !/^[0-9A-Za-z.-]+$/.test(version.slice(index + 1))) return false;
  const core = index < 0 ? version : version.slice(0, index);
  return /^\d+\.\d+\.\d+$/.test(core);
}

export async function publicationCandidate({
  name,
  version,
  resolveTag,
  readRegistry,
  expectedTag
}) {
  if (name !== packageName || !validVersion(version))
    throw new Error('Unexpected release identity');
  const tag = resolveTag('refs/tags/v' + version);
  if (expectedTag && tag !== expectedTag) throw new Error('Release tag changed after admission');
  if (tag === null) return null;
  if (!/^[a-f0-9]{40}$/.test(tag)) throw new Error('Invalid release tag');
  // A failed npm view (including access and network errors) is not proof of absence.
  const data = await readRegistry();
  if (
    data?.name !== name ||
    typeof data.versions !== 'object' ||
    Array.isArray(data.versions) ||
    !Object.keys(data.versions ?? {}).length
  )
    throw new Error('Incomplete npm metadata');
  return Object.hasOwn(data.versions, version) ? null : { version, tag };
}

function resolveTag(ref) {
  const git = (...args) =>
    execFileSync('/usr/bin/git', args, {
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', GIT_TERMINAL_PROMPT: '0' }
    }).trim();
  const refs = new Map(
    git('ls-remote', '--refs', 'origin', 'refs/heads/main', ref)
      .split('\n')
      .map(line => line.split('\t').reverse())
  );
  if (refs.get('refs/heads/main') !== process.env.GITHUB_SHA) throw new Error('Main moved');
  if (!refs.has(ref)) return null;
  const tag = git('rev-parse', '--verify', ref);
  if (tag !== refs.get(ref)) throw new Error('Remote tag differs from checkout');
  return tag;
}

async function readRegistry() {
  const response = await globalThis.fetch(
    'https://registry.npmjs.org/@egarcia74%2Fwarp-sql-server-mcp',
    {
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(30000)
    }
  );
  if (response.status !== 200) throw new Error('Registry returned ' + response.status);
  return response.json();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
  const candidate = await publicationCandidate({
    name,
    version,
    resolveTag,
    readRegistry,
    expectedTag: process.env.EXPECTED_TAG
  });
  if (!candidate && process.env.EXPECTED_TAG) throw new Error('Publication no longer eligible');
  if (candidate)
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      'tag=' + candidate.tag + '\nversion=' + version + '\n'
    );
  else console.log('No matching unpublished release');
}
