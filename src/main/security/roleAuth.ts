/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import { DEFAULT_ROLE_MAP, resolveRoleCapabilities, type RoleCapabilities } from '@shared/roles';

/**
 * Official QAizen Developer / System Maintenance Ed25519 PUBLIC verification key.
 * Only the public key is bundled into distributed QAizen builds; the matching private signing
 * key remains strictly with Ghostbyte (never packaged into user builds).
 */
export const OFFICIAL_ROLE_SIGNING_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEABkQyYxqfUJc/1IQgx/b2EKJsZFFCzosvYBhGZ4WPwJQ=
-----END PUBLIC KEY-----`;

export interface RoleAuthorizationPayload {
  v: 1;
  roleKey: string;
  roleTitle?: string;
  capabilities?: Partial<RoleCapabilities>;
  /** '*' allows any device; otherwise restricts the role key to one specific deviceId */
  deviceId?: string;
  issuedAt: string;
  expiresAt?: string;
}

export interface VerifiedRoleGrant {
  roleKey: string;
  roleTitle: string;
  capabilities: RoleCapabilities;
  issuedAt: string;
}

/**
 * Signs a Role Authorization Key using a developer Ed25519 private key (used by scripts/generate-role-key.mjs
 * and unit tests — never invoked inside the distributed end-user app).
 */
export function signRoleAuthorizationKey(
  payload: RoleAuthorizationPayload,
  privateKeyPem: string,
): string {
  const payloadJson = JSON.stringify(payload);
  const payloadB64 = Buffer.from(payloadJson, 'utf8').toString('base64url');
  const sig = crypto.sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem);
  return `QZN-ROLE.${payloadB64}.${sig.toString('base64url')}`;
}

/**
 * Verifies a Developer / System Maintenance Role Authorization Key offline via Ed25519.
 */
export function verifyRoleAuthorizationKey(
  rawToken: string,
  currentDeviceId: string,
  publicKeyPem = OFFICIAL_ROLE_SIGNING_PUBLIC_KEY_PEM,
): VerifiedRoleGrant {
  const token = rawToken.trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'QZN-ROLE') {
    throw new Error('Invalid Maintenance Role Key format. Expected a signed QZN-ROLE key from the developer.');
  }

  const [, payloadB64, sigB64] = parts;
  let validSig = false;
  try {
    validSig = crypto.verify(
      null,
      Buffer.from(payloadB64, 'utf8'),
      publicKeyPem,
      Buffer.from(sigB64, 'base64url'),
    );
  } catch {
    validSig = false;
  }

  if (!validSig) {
    throw new Error('Role Authorization Key signature is invalid. Only developer-issued Maintenance Keys are accepted.');
  }

  let payload: RoleAuthorizationPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as RoleAuthorizationPayload;
  } catch {
    throw new Error('Malformed Role Authorization Key payload.');
  }

  if (!payload || payload.v !== 1 || typeof payload.roleKey !== 'string' || !payload.roleKey.trim()) {
    throw new Error('Incomplete Role Authorization Key payload.');
  }

  if (payload.deviceId && payload.deviceId !== '*' && payload.deviceId !== currentDeviceId) {
    throw new Error('This Role Authorization Key is bound to a different QAizen device.');
  }

  if (payload.expiresAt) {
    const expMs = new Date(payload.expiresAt).getTime();
    if (Number.isFinite(expMs) && Date.now() > expMs) {
      throw new Error('This Role Authorization Key has expired. Request a new key from system maintenance.');
    }
  }

  const roleKey = payload.roleKey.trim();
  const preset = DEFAULT_ROLE_MAP[roleKey];
  const roleTitle = (payload.roleTitle ?? '').trim() || preset?.title || roleKey;
  const capabilities = resolveRoleCapabilities(roleKey, payload.capabilities);

  return {
    roleKey,
    roleTitle,
    capabilities,
    issuedAt: payload.issuedAt || new Date().toISOString(),
  };
}
