/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { VaultStatus } from '@shared/types';
import type { OsCryptoBridge } from './secretStore';

// 6-byte magic header identifying QAizen AES-256-GCM encrypted files on disk
export const QENC_MAGIC = Buffer.from([0x51, 0x45, 0x4e, 0x43, 0x31, 0x00]); // "QENC1\0"
const IV_BYTES = 12;
const TAG_BYTES = 16;
const MIN_ENC_BYTES = QENC_MAGIC.length + IV_BYTES + TAG_BYTES;

interface StoredVaultRecord {
  version: 1;
  cipher: 'aes-256-gcm';
  storageMode: 'os_dpapi' | 'aes256_local';
  keyFingerprintSha256: string;
  wrappedKeyBase64: string;
  createdAt: string;
  recoveryKeyDownloadedAt: string | null;
  rotatedAt: string | null;
}

/**
 * Atomic file write with short retry backoff for transient Windows Defender / AV file locks.
 */
export function writeFileAtomicSync(filePath: string, data: Buffer | string, encoding?: BufferEncoding): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  if (typeof data === 'string') {
    fs.writeFileSync(tmpPath, data, encoding ?? 'utf8');
  } else {
    fs.writeFileSync(tmpPath, data);
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      fs.renameSync(tmpPath, filePath);
      return;
    } catch (err) {
      lastErr = err;
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
        break;
      }
      // Short synchronous spin backoff (15ms, 30ms, 45ms)
      const waitUntil = Date.now() + 15 * (attempt + 1);
      while (Date.now() < waitUntil) {
        // intentional brief wait for AV handle release
      }
    }
  }

  // Fallback: direct copy over destination then clean up temp file
  try {
    fs.copyFileSync(tmpPath, filePath);
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp cleanup failure
    }
  } catch {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore
    }
    throw lastErr;
  }
}

export function computeKeyFingerprint(keyBuf: Buffer): string {
  return crypto.createHash('sha256').update(keyBuf).digest('hex');
}

/**
 * Formats a 32-byte key as a human-readable QAizen Recovery Key with a 4-hex-char checksum:
 * QZN-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-CHK4
 */
export function formatRecoveryKey(keyBuf: Buffer): string {
  if (keyBuf.length !== 32) {
    throw new Error('Master key must be exactly 32 bytes (256 bits).');
  }
  const hex = keyBuf.toString('hex').toUpperCase(); // 64 hex chars
  const checksum = crypto.createHash('sha256').update(keyBuf).digest('hex').slice(0, 4).toUpperCase();
  const groups: string[] = [];
  for (let i = 0; i < hex.length; i += 4) {
    groups.push(hex.slice(i, i + 4));
  }
  return `QZN-${groups.join('-')}-${checksum}`;
}

/**
 * Parses and validates a QAizen Recovery Key string (accepts pasted raw text or full downloaded .txt content).
 */
export function parseRecoveryKey(input: string): Buffer {
  const trimmed = input.trim();
  // Support pasting the entire downloaded QAizen-Recovery-Key.txt file
  const match = trimmed.match(/QZN(?:-[A-Fa-f0-9]{4}){17}/);
  const candidate = (match ? match[0] : trimmed).toUpperCase().replace(/\s+/g, '');
  if (!candidate.startsWith('QZN-')) {
    throw new Error('Invalid Recovery Key format. Key must start with "QZN-".');
  }
  const parts = candidate.slice(4).split('-').filter(Boolean);
  if (parts.length !== 17) {
    throw new Error('Recovery Key is incomplete. Expected 16 key blocks plus a 4-character checksum.');
  }
  const checksum = parts[16];
  const hexBody = parts.slice(0, 16).join('');
  if (!/^[A-F0-9]{64}$/.test(hexBody) || !/^[A-F0-9]{4}$/.test(checksum)) {
    throw new Error('Recovery Key contains invalid characters.');
  }
  const keyBuf = Buffer.from(hexBody, 'hex');
  const expectedChecksum = crypto
    .createHash('sha256')
    .update(keyBuf)
    .digest('hex')
    .slice(0, 4)
    .toUpperCase();
  if (checksum !== expectedChecksum) {
    throw new Error('Recovery Key checksum mismatch. Please double-check for typos.');
  }
  return keyBuf;
}

export function buildRecoveryKeyFileContent(recoveryKey: string, fingerprintSha256: string): string {
  const created = new Date().toISOString();
  return [
    '========================================================================',
    'QAIZEN AT-REST ENCRYPTION RECOVERY KEY (KEEP PRIVATE & SAFE)',
    '========================================================================',
    '',
    `Recovery Key:     ${recoveryKey}`,
    `Key Fingerprint:  ${fingerprintSha256}`,
    `Exported At:      ${created}`,
    '',
    'IMPORTANT — WHEN YOU NEED THIS KEY:',
    '1. Everyday use on this PC: You do NOT need to type this key. Unlock',
    '   QAizen normally with Windows Hello (fingerprint, PIN, or password).',
    '2. New PC / Windows Reinstall / Restoring Encrypted Backups: Import or',
    '   paste this Recovery Key once to unlock your encrypted QAizen data.',
    '3. ZERO BACKDOOR: If you reinstall Windows or switch computers AND lose',
    '   this Recovery Key, encrypted projects and screenshots CANNOT be',
    '   recovered. Store a copy on a USB drive or password manager.',
    '4. NEVER share this key to open a shared PDF. Use a separate Share',
    '   Password on Reports & Export -> Password-Protect Exported PDF.',
    '========================================================================',
    '',
  ].join('\r\n');
}

export function isEncryptedBuffer(buf: Buffer | Uint8Array): boolean {
  if (buf.length < MIN_ENC_BYTES) return false;
  for (let i = 0; i < QENC_MAGIC.length; i++) {
    if (buf[i] !== QENC_MAGIC[i]) return false;
  }
  return true;
}

export function encryptWithKey(plain: Buffer | Uint8Array, key: Buffer): Buffer {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([QENC_MAGIC, iv, tag, enc]);
}

export function decryptWithKey(payload: Buffer | Uint8Array, key: Buffer): Buffer {
  const buf = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (!isEncryptedBuffer(buf)) {
    return buf;
  }
  const ivStart = QENC_MAGIC.length;
  const tagStart = ivStart + IV_BYTES;
  const dataStart = tagStart + TAG_BYTES;
  const iv = buf.subarray(ivStart, tagStart);
  const tag = buf.subarray(tagStart, dataStart);
  const ciphertext = buf.subarray(dataStart);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export class DataVault {
  private readonly filePath: string;
  private readonly dataDir: string;
  private readonly osCrypto?: OsCryptoBridge;
  private masterKey: Buffer | null = null;
  private recoveryRequired = false;

  constructor(dataDir: string, osCrypto?: OsCryptoBridge) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'vault.json');
    this.osCrypto = osCrypto;
  }

  private deriveLocalFallbackWrapKey(): Buffer {
    let user = 'qaizen-user';
    try {
      user = os.userInfo().username || user;
    } catch {
      // Ignore
    }
    const material = `${os.hostname()}|${user}|${path.resolve(this.dataDir)}|qaizen-vault-wrap-v1`;
    return crypto.scryptSync(material, 'qaizen-vault-wrap-salt-v1', 32);
  }

  private wrapKeyForDisk(rawKey: Buffer): { storageMode: 'os_dpapi' | 'aes256_local'; wrappedKeyBase64: string } {
    const keyHex = rawKey.toString('hex');
    if (this.osCrypto && this.osCrypto.isAvailable()) {
      return {
        storageMode: 'os_dpapi',
        wrappedKeyBase64: this.osCrypto.encrypt(keyHex).toString('base64'),
      };
    }
    const wrapKey = this.deriveLocalFallbackWrapKey();
    const wrapped = encryptWithKey(Buffer.from(keyHex, 'utf8'), wrapKey);
    return {
      storageMode: 'aes256_local',
      wrappedKeyBase64: wrapped.toString('base64'),
    };
  }

  private unwrapKeyFromRecord(rec: StoredVaultRecord): Buffer {
    const buf = Buffer.from(rec.wrappedKeyBase64, 'base64');
    let keyHex: string;
    if (rec.storageMode === 'os_dpapi') {
      if (!this.osCrypto || !this.osCrypto.isAvailable()) {
        throw new Error('OS_DPAPI_UNAVAILABLE');
      }
      keyHex = this.osCrypto.decrypt(buf);
    } else {
      const wrapKey = this.deriveLocalFallbackWrapKey();
      keyHex = decryptWithKey(buf, wrapKey).toString('utf8');
    }
    const raw = Buffer.from(keyHex, 'hex');
    if (raw.length !== 32) {
      throw new Error('UNWRAPPED_KEY_INVALID');
    }
    if (computeKeyFingerprint(raw) !== rec.keyFingerprintSha256) {
      throw new Error('UNWRAPPED_KEY_FINGERPRINT_MISMATCH');
    }
    return raw;
  }

  private readRecord(): StoredVaultRecord | null {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoredVaultRecord;
      if (!parsed || !parsed.wrappedKeyBase64 || !parsed.keyFingerprintSha256) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private writeRecord(rec: StoredVaultRecord): void {
    writeFileAtomicSync(this.filePath, JSON.stringify(rec, null, 2), 'utf8');
  }

  isEnabled(): boolean {
    return this.readRecord() !== null;
  }

  isUnlocked(): boolean {
    return this.masterKey !== null;
  }

  getStatus(): VaultStatus {
    const rec = this.readRecord();
    if (!rec) {
      return {
        enabled: false,
        status: 'uninitialized',
        cipher: 'aes-256-gcm',
        storageMode: 'none',
        keyFingerprintSha256: null,
        createdAt: null,
        recoveryKeyDownloadedAt: null,
        rotatedAt: null,
      };
    }
    const status = this.masterKey
      ? 'unlocked'
      : this.recoveryRequired
        ? 'recovery_required'
        : 'locked';
    return {
      enabled: true,
      status,
      cipher: 'aes-256-gcm',
      storageMode: rec.storageMode,
      keyFingerprintSha256: rec.keyFingerprintSha256,
      createdAt: rec.createdAt,
      recoveryKeyDownloadedAt: rec.recoveryKeyDownloadedAt,
      rotatedAt: rec.rotatedAt,
    };
  }

  /**
   * Generates a fresh 256-bit Recovery Key without activating the vault yet so the user
   * can view and download it before committing encryption.
   */
  prepareNewRecoveryKey(): { recoveryKey: string; keyFingerprintSha256: string } {
    const key = crypto.randomBytes(32);
    const recoveryKey = formatRecoveryKey(key);
    const keyFingerprintSha256 = computeKeyFingerprint(key);
    key.fill(0);
    return { recoveryKey, keyFingerprintSha256 };
  }

  /**
   * Attempts automatic unlock from Windows DPAPI after Windows Security authentication succeeds.
   * If DPAPI cannot unwrap (e.g., new PC or Windows reinstall), switches cleanly to recovery_required.
   */
  tryAutoUnlock(): VaultStatus {
    const rec = this.readRecord();
    if (!rec) {
      this.recoveryRequired = false;
      return this.getStatus();
    }
    if (this.masterKey) {
      this.recoveryRequired = false;
      return this.getStatus();
    }
    try {
      this.masterKey = this.unwrapKeyFromRecord(rec);
      this.recoveryRequired = false;
    } catch {
      this.masterKey = null;
      this.recoveryRequired = true;
    }
    return this.getStatus();
  }

  /**
   * Activates at-rest encryption using a previously prepared Recovery Key.
   */
  activateWithRecoveryKey(recoveryKey: string, markDownloaded = true): VaultStatus {
    const keyBuf = parseRecoveryKey(recoveryKey);
    const fingerprint = computeKeyFingerprint(keyBuf);
    const wrapped = this.wrapKeyForDisk(keyBuf);
    const now = new Date().toISOString();

    this.writeRecord({
      version: 1,
      cipher: 'aes-256-gcm',
      storageMode: wrapped.storageMode,
      keyFingerprintSha256: fingerprint,
      wrappedKeyBase64: wrapped.wrappedKeyBase64,
      createdAt: now,
      recoveryKeyDownloadedAt: markDownloaded ? now : null,
      rotatedAt: null,
    });

    this.zeroMasterKey();
    this.masterKey = keyBuf;
    this.recoveryRequired = false;
    return this.getStatus();
  }

  /**
   * Unlocks the vault using the user's downloaded Recovery Key (e.g., on a new PC or after Windows reinstall)
   * and re-wraps a fresh DPAPI working copy for this machine.
   */
  unlockWithRecoveryKey(recoveryKey: string): { ok: boolean; message: string; status: VaultStatus } {
    const rec = this.readRecord();
    if (!rec) {
      return { ok: false, message: 'Encryption vault is not enabled yet.', status: this.getStatus() };
    }
    let keyBuf: Buffer;
    try {
      keyBuf = parseRecoveryKey(recoveryKey);
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Invalid Recovery Key.',
        status: this.getStatus(),
      };
    }
    const fingerprint = computeKeyFingerprint(keyBuf);
    if (fingerprint !== rec.keyFingerprintSha256) {
      keyBuf.fill(0);
      return {
        ok: false,
        message: 'This Recovery Key does not match the encrypted QAizen vault on this device.',
        status: this.getStatus(),
      };
    }

    // Re-wrap for this PC's current Windows DPAPI profile
    const wrapped = this.wrapKeyForDisk(keyBuf);
    this.writeRecord({
      ...rec,
      storageMode: wrapped.storageMode,
      wrappedKeyBase64: wrapped.wrappedKeyBase64,
    });

    this.zeroMasterKey();
    this.masterKey = keyBuf;
    this.recoveryRequired = false;
    return {
      ok: true,
      message: 'Recovery Key verified! Vault unlocked and bound to this Windows profile.',
      status: this.getStatus(),
    };
  }

  verifyRecoveryKey(recoveryKey: string): { matches: boolean; message: string } {
    const rec = this.readRecord();
    if (!rec) {
      return { matches: false, message: 'At-rest encryption is not active yet.' };
    }
    try {
      const keyBuf = parseRecoveryKey(recoveryKey);
      const fp = computeKeyFingerprint(keyBuf);
      keyBuf.fill(0);
      if (fp === rec.keyFingerprintSha256) {
        return { matches: true, message: 'Verified! This Recovery Key matches your active encrypted vault.' };
      }
      return { matches: false, message: 'Key format is valid, but it does NOT match this vault.' };
    } catch (err) {
      return {
        matches: false,
        message: err instanceof Error ? err.message : 'Invalid Recovery Key format.',
      };
    }
  }

  /**
   * Returns the formatted Recovery Key from RAM (caller must enforce fresh Windows Security check).
   */
  exportUnlockedRecoveryKey(): { recoveryKey: string; keyFingerprintSha256: string } {
    const rec = this.readRecord();
    if (!rec || !this.masterKey) {
      throw new Error('Vault must be active and unlocked to export your Recovery Key.');
    }
    const now = new Date().toISOString();
    this.writeRecord({ ...rec, recoveryKeyDownloadedAt: now });
    return {
      recoveryKey: formatRecoveryKey(this.masterKey),
      keyFingerprintSha256: rec.keyFingerprintSha256,
    };
  }

  /**
   * Replaces the active Master Key with a new Recovery Key and returns a copy of the previous key
   * so caller can re-encrypt files cleanly (caller MUST zero previousKey when finished).
   */
  beginKeyRotation(newRecoveryKey: string): { oldKey: Buffer; newKey: Buffer; status: VaultStatus } {
    const rec = this.readRecord();
    if (!rec || !this.masterKey) {
      throw new Error('Vault must be active and unlocked before rotating the encryption key.');
    }
    const newKey = parseRecoveryKey(newRecoveryKey);
    const newFp = computeKeyFingerprint(newKey);
    const oldKey = Buffer.from(this.masterKey);
    const wrapped = this.wrapKeyForDisk(newKey);
    const now = new Date().toISOString();

    this.writeRecord({
      ...rec,
      storageMode: wrapped.storageMode,
      keyFingerprintSha256: newFp,
      wrappedKeyBase64: wrapped.wrappedKeyBase64,
      recoveryKeyDownloadedAt: now,
      rotatedAt: now,
    });

    this.zeroMasterKey();
    this.masterKey = Buffer.from(newKey);
    this.recoveryRequired = false;
    return { oldKey, newKey, status: this.getStatus() };
  }

  markRecoveryKeyDownloaded(): void {
    const rec = this.readRecord();
    if (!rec) return;
    this.writeRecord({ ...rec, recoveryKeyDownloadedAt: new Date().toISOString() });
  }

  private zeroMasterKey(): void {
    if (this.masterKey) {
      this.masterKey.fill(0);
      this.masterKey = null;
    }
  }

  lock(): void {
    this.zeroMasterKey();
  }

  /**
   * Encrypts bytes if vault is active & unlocked; returns plaintext unchanged if vault is not yet enabled.
   */
  encryptIfEnabled(plain: Buffer | Uint8Array): Buffer {
    const buf = Buffer.isBuffer(plain) ? plain : Buffer.from(plain);
    if (!this.isEnabled()) {
      return buf;
    }
    if (!this.masterKey) {
      throw new Error('VAULT_LOCKED: Unlock your encrypted QAizen vault first.');
    }
    return encryptWithKey(buf, this.masterKey);
  }

  /**
   * Transparently decrypts QENC1 buffers using active RAM key (or returns legacy plaintext unchanged).
   */
  decryptIfEncrypted(data: Buffer | Uint8Array, overrideKey?: Buffer): Buffer {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (!isEncryptedBuffer(buf)) {
      return buf;
    }
    const key = overrideKey ?? this.masterKey;
    if (!key) {
      throw new Error('VAULT_LOCKED: File is encrypted. Unlock QAizen with Windows Security or your Recovery Key.');
    }
    return decryptWithKey(buf, key);
  }

  readFileDecrypted(filePath: string, overrideKey?: Buffer): Buffer {
    const raw = fs.readFileSync(filePath);
    return this.decryptIfEncrypted(raw, overrideKey);
  }

  writeFileEncryptedAtomic(filePath: string, plain: Buffer | Uint8Array): void {
    const out = this.encryptIfEnabled(plain);
    writeFileAtomicSync(filePath, out);
  }
}
