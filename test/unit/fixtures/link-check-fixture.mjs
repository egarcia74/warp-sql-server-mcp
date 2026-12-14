// Called in a fresh temporary cwd. Use only fixed fixture names and never
// change the test worker's own cwd or accept output paths from the parent.
import fs from 'node:fs';
import os from 'node:os';

const { readme, nested, config, symlinkConfig, outside } = JSON.parse(fs.readFileSync(0, 'utf8'));
if (readme !== undefined) fs.writeFileSync('README.md', readme);
if (nested !== undefined) {
  fs.mkdirSync('docs', { recursive: true });
  fs.writeFileSync('docs/nested.md', nested);
  fs.writeFileSync('image 1.png', '');
  fs.mkdirSync('node_modules', { recursive: true });
  fs.writeFileSync('node_modules/ignore.md', '[dependency](missing)');
}
if (outside) fs.symlinkSync(os.tmpdir(), 'outside', 'junction');
if (symlinkConfig) {
  fs.writeFileSync('other.json', JSON.stringify(config));
  fs.symlinkSync('other.json', '.markdown-link-check.json');
} else {
  fs.writeFileSync('.markdown-link-check.json', JSON.stringify(config));
}
