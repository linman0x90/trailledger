// After `expo export -p web`: writes the list of built files and a build id
// into dist/service-worker.js, so the service worker saves the whole app for offline use
// and every deploy installs a fresh copy (a changed worker script triggers an update).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = 'dist';
const skip = new Set(['index.html', 'service-worker.js', 'metadata.json']);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = walk(dist)
  .map((path) => relative(dist, path).split(sep).join('/'))
  .filter((path) => !skip.has(path))
  .sort();

const hash = createHash('sha256');
for (const file of files) hash.update(file).update(readFileSync(join(dist, file)));
hash.update(readFileSync(join(dist, 'index.html')));
const build = hash.digest('hex').slice(0, 12);

const swPath = join(dist, 'service-worker.js');
let sw = readFileSync(swPath, 'utf8');
const listMarker = /\/\*APP_FILES\*\/\[\]/;
const buildMarker = /\/\*BUILD\*\/'dev'/;
if (!listMarker.test(sw) || !buildMarker.test(sw)) throw new Error('service-worker.js placeholders not found');
sw = sw
  .replace(listMarker, JSON.stringify(files.map((f) => `/${f}`)))
  .replace(buildMarker, JSON.stringify(build));
writeFileSync(swPath, sw);
console.log(`service-worker.js stamped: build ${build}, ${files.length} files`);
