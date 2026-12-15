/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'dist-electron', 'main');

fs.mkdirSync(outDir, { recursive: true });

const commonConfig = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  sourcemap: true,
  external: ['electron'],
  tsconfig: path.join(rootDir, 'tsconfig.electron.json'),
};

await Promise.all([
  build({
    ...commonConfig,
    entryPoints: [path.join(rootDir, 'src', 'main', 'index.ts')],
    outfile: path.join(outDir, 'index.js'),
  }),
  build({
    ...commonConfig,
    entryPoints: [path.join(rootDir, 'src', 'main', 'preload.ts')],
    outfile: path.join(outDir, 'preload.js'),
  }),
]);

// Copy sql.js WebAssembly binary alongside the compiled main process
const wasmSrc = path.join(rootDir, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
const wasmDest = path.join(outDir, 'sql-wasm.wasm');
if (fs.existsSync(wasmSrc)) {
  fs.copyFileSync(wasmSrc, wasmDest);
}

console.log('Built Electron main & preload bundles.');
