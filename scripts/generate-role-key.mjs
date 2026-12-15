/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const privateKeyPath = path.join(rootDir, 'dev-keys', 'role-signing-private.pem');

const args = process.argv.slice(2);
function getArg(flag, fallback = '') {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const roleKey = getArg('--role', 'qa_manager');
const roleTitle = getArg('--title', '');
const deviceId = getArg('--device', '*');
const expiresAt = getArg('--expires', '');

if (!fs.existsSync(privateKeyPath)) {
  console.error(`Developer signing private key not found at ${privateKeyPath}`);
  process.exit(1);
}

const privateKeyPem = fs.readFileSync(privateKeyPath, 'utf8');
const payload = {
  v: 1,
  roleKey,
  ...(roleTitle ? { roleTitle } : {}),
  deviceId,
  issuedAt: new Date().toISOString(),
  ...(expiresAt ? { expiresAt } : {}),
};
const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
const sig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem).toString('base64url');

console.log('\nSigned QAizen Developer / System Maintenance Role Key:\n');
console.log(`QZN-ROLE.${payloadB64}.${sig}\n`);
console.log('Payload:', JSON.stringify(payload, null, 2));
