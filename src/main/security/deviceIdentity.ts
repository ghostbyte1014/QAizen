/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DeviceIdentity } from '@shared/types';
import { writeFileAtomicSync } from './dataVault';

const DEVICE_FP_SALT = 'qaizen-device-hwid-sha256-v1';
let cachedProcessFingerprintHash: string | null = null;

function readWindowsHardwareSignals(): string[] {
  const signals: string[] = [];
  if (process.platform === 'win32') {
    try {
      const regOut = execFileSync(
        'reg.exe',
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
        { encoding: 'utf8', timeout: 2000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
      );
      const m = regOut.match(/MachineGuid\s+REG_SZ\s+([^\r\n]+)/i);
      if (m?.[1]?.trim()) {
        signals.push(`mg:${m[1].trim().toLowerCase()}`);
      }
    } catch {
      // Fallback below if registry query is blocked
    }

    try {
      const biosOut = execFileSync(
        'reg.exe',
        ['query', 'HKLM\\SYSTEM\\HardwareConfig', '/v', 'LastConfig'],
        { encoding: 'utf8', timeout: 1500, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] },
      );
      const bm = biosOut.match(/LastConfig\s+REG_SZ\s+([^\r\n]+)/i);
      if (bm?.[1]?.trim()) {
        signals.push(`hw:${bm[1].trim().toLowerCase()}`);
      }
    } catch {
      // Optional signal
    }
  }

  if (signals.length === 0) {
    signals.push(`host:${os.hostname().toLowerCase()}`);
    signals.push(`arch:${process.platform}:${os.arch()}`);
  }
  return signals;
}

function computeSaltedDeviceFingerprintHash(): string {
  if (cachedProcessFingerprintHash) return cachedProcessFingerprintHash;
  const signals = readWindowsHardwareSignals();
  cachedProcessFingerprintHash = crypto
    .createHash('sha256')
    .update(`${DEVICE_FP_SALT}|${signals.join('|')}`, 'utf8')
    .digest('hex');
  return cachedProcessFingerprintHash;
}

function buildFriendlyDeviceName(): string {
  const host = os.hostname() || 'Windows PC';
  const plat =
    process.platform === 'win32'
      ? `Windows ${os.release().split('.').slice(0, 2).join('.')}`
      : `${process.platform} ${os.release()}`;
  return `${host} · ${plat}`;
}

/**
 * Manages stable local Device Identity (deviceId UUID + one-way salted SHA-256 HWID fingerprint).
 * Strictly decoupled from DataVault encryption keys so hardware/BIOS upgrades never lock user data.
 * Ready for future Supabase "user_devices" trusted-device tracking.
 */
export class DeviceIdentityService {
  private readonly filePath: string;
  private cached: DeviceIdentity | null = null;

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, 'device.json');
  }

  getIdentity(): DeviceIdentity {
    if (this.cached) return this.cached;

    let stored: Partial<DeviceIdentity> | null = null;
    try {
      if (fs.existsSync(this.filePath)) {
        stored = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<DeviceIdentity>;
      }
    } catch {
      stored = null;
    }

    if (
      stored &&
      typeof stored.deviceId === 'string' &&
      stored.deviceId.length >= 16 &&
      typeof stored.deviceFingerprintHash === 'string' &&
      /^[a-f0-9]{64}$/.test(stored.deviceFingerprintHash)
    ) {
      this.cached = {
        deviceId: stored.deviceId,
        deviceFingerprintHash: stored.deviceFingerprintHash,
        deviceName: stored.deviceName || buildFriendlyDeviceName(),
        osPlatform: stored.osPlatform || `${process.platform}-${os.arch()}`,
        registeredAt: stored.registeredAt || new Date().toISOString(),
      };
      return this.cached;
    }

    const identity: DeviceIdentity = {
      deviceId: crypto.randomUUID(),
      deviceFingerprintHash: computeSaltedDeviceFingerprintHash(),
      deviceName: buildFriendlyDeviceName(),
      osPlatform: `${process.platform}-${os.arch()}`,
      registeredAt: new Date().toISOString(),
    };

    try {
      writeFileAtomicSync(this.filePath, JSON.stringify(identity, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only environments
    }

    this.cached = identity;
    return identity;
  }
}
