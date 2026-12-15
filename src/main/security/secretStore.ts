/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AiKeyInfo } from '@shared/types';

export interface OsCryptoBridge {
  isAvailable(): boolean;
  encrypt(plain: string): Buffer;
  decrypt(encrypted: Buffer): string;
}

interface StoredSecretRecord {
  version: 1;
  storageMode: 'os_dpapi' | 'aes256_local';
  keyHashSha256: string;
  maskedHint: string;
  ciphertextBase64: string;
  savedAt: string;
}

function buildMaskedHint(rawKey: string): string {
  const len = rawKey.length;
  if (len <= 6) {
    return '••••';
  }
  if (len < 12) {
    return `••••${rawKey.slice(-4)}`;
  }
  return `${rawKey.slice(0, 4)}••••${rawKey.slice(-4)}`;
}

export class SecretStore {
  private readonly filePath: string;
  private readonly dataDir: string;
  private readonly osCrypto?: OsCryptoBridge;

  constructor(dataDir: string, osCrypto?: OsCryptoBridge) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, 'ai-secrets.json');
    this.osCrypto = osCrypto;
  }

  private deriveLocalFallbackKey(): Buffer {
    let user = 'qaizen-user';
    try {
      user = os.userInfo().username || user;
    } catch {
      // Ignore if os.userInfo unavailable
    }
    const material = `${os.hostname()}|${user}|${path.resolve(this.dataDir)}|qaizen-secret-v1`;
    return crypto.scryptSync(material, 'qaizen-local-aes-salt-v1', 32);
  }

  private encryptFallback(plain: string): Buffer {
    const key = this.deriveLocalFallbackKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]);
  }

  private decryptFallback(buf: Buffer): string {
    const key = this.deriveLocalFallbackKey();
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  }

  private readRecord(): StoredSecretRecord | null {
    try {
      if (!fs.existsSync(this.filePath)) return null;
      const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as StoredSecretRecord;
      if (!parsed || typeof parsed.ciphertextBase64 !== 'string' || !parsed.keyHashSha256) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  saveKey(rawKey: string): AiKeyInfo {
    const trimmed = rawKey.trim();
    if (!trimmed) {
      throw new Error('API key cannot be empty.');
    }
    if (trimmed.length < 10) {
      throw new Error('API key looks too short. Paste a valid Groq API key.');
    }

    const keyHashSha256 = crypto.createHash('sha256').update(trimmed, 'utf8').digest('hex');
    const maskedHint = buildMaskedHint(trimmed);

    let storageMode: 'os_dpapi' | 'aes256_local';
    let cipherBuf: Buffer;

    if (this.osCrypto && this.osCrypto.isAvailable()) {
      storageMode = 'os_dpapi';
      cipherBuf = this.osCrypto.encrypt(trimmed);
    } else {
      storageMode = 'aes256_local';
      cipherBuf = this.encryptFallback(trimmed);
    }

    const record: StoredSecretRecord = {
      version: 1,
      storageMode,
      keyHashSha256,
      maskedHint,
      ciphertextBase64: cipherBuf.toString('base64'),
      savedAt: new Date().toISOString(),
    };

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);

    return this.getKeyInfo();
  }

  getKeyInfo(): AiKeyInfo {
    const rec = this.readRecord();
    if (!rec) {
      return {
        hasKey: false,
        keyHashSha256: null,
        maskedHint: null,
        storageMode: 'none',
        savedAt: null,
      };
    }
    return {
      hasKey: true,
      keyHashSha256: rec.keyHashSha256,
      maskedHint: rec.maskedHint,
      storageMode: rec.storageMode,
      savedAt: rec.savedAt,
    };
  }

  /**
   * Decrypts the stored API key solely inside the backend process for outbound API calls.
   * Never expose the returned value over IPC to the renderer.
   */
  decryptKeyForBackendUse(): string | null {
    const rec = this.readRecord();
    if (!rec) return null;
    const buf = Buffer.from(rec.ciphertextBase64, 'base64');
    if (rec.storageMode === 'os_dpapi') {
      if (!this.osCrypto || !this.osCrypto.isAvailable()) {
        throw new Error('OS secure storage is unavailable to decrypt the saved API key.');
      }
      return this.osCrypto.decrypt(buf);
    }
    return this.decryptFallback(buf);
  }

  deleteKey(): AiKeyInfo {
    if (fs.existsSync(this.filePath)) {
      fs.unlinkSync(this.filePath);
    }
    return this.getKeyInfo();
  }
}
