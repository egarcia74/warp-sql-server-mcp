// Called in a fresh temporary cwd. Use only fixed fixture names and never
// change the test worker's own cwd or accept output paths from the parent.
import fs from 'node:fs';
import { json } from 'node:stream/consumers';

const { readme, nested, config, symlinkConfig, outside, hidden, directoryConfig } = await json(
  process.stdin
);
if (readme !== undefined) fs.writeFileSync('README.md', readme);
if (nested !== undefined) {
  fs.mkdirSync('docs', { recursive: true });
  fs.writeFileSync('docs/nested.md', nested);
  fs.writeFileSync('image 1.png', '');
  fs.mkdirSync('node_modules', { recursive: true });
  fs.writeFileSync('node_modules/ignore.md', '[dependency](missing)');
}
if (hidden) {
  fs.mkdirSync('.github');
  fs.writeFileSync('.github/hidden.md', '[missing](hidden-broken.md)');
}
if (outside) fs.symlinkSync('..', 'outside', 'junction');
if (directoryConfig) fs.mkdirSync('.markdown-link-check.json');
else if (symlinkConfig) {
  fs.writeFileSync('other.json', JSON.stringify(config));
  fs.symlinkSync('other.json', '.markdown-link-check.json');
} else {
  fs.writeFileSync('.markdown-link-check.json', JSON.stringify(config));
}
