// Copies MapLibre's web worker next to the web app (public/ is served as-is).
// Bundling hides the worker file MapLibre normally finds next to its own
// script, so trail-map.web.tsx points MapLibre here with setWorkerUrl().
// Runs on postinstall so the worker always matches the installed library.
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(dirname(require.resolve('maplibre-gl/package.json')), 'dist', 'maplibre-gl-worker.mjs');
const target = join(root, 'public', 'maplibre-gl-worker.mjs');

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
console.log('Copied MapLibre worker to public/maplibre-gl-worker.mjs');
