/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const electronExe = require('electron');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// 1. Build electron main & preload
await new Promise((resolve, reject) => {
  const proc = spawn(process.execPath, [path.join(__dirname, 'build-electron.mjs')], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  proc.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`Electron build failed: ${code}`))));
});

// 2. Start Vite dev server
const server = await createServer({
  configFile: path.join(rootDir, 'vite.config.ts'),
  root: rootDir,
});
await server.listen();
const address = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`Renderer dev server running at ${address}`);

// 3. Launch Electron binary directly (handles spaces in paths with no shell needed)
const electronProc = spawn(String(electronExe), ['.'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: false,
  env: {
    ...process.env,
    QAIZEN_DEV_SERVER_URL: address,
  },
});

electronProc.on('exit', async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
