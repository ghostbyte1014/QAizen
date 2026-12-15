/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CALLING_COUNTRY_CODE,
  DEFAULT_CALLING_DIAL_CODE,
} from '@shared/callingCodes';
import {
  EMPTY_USER_ADDRESS,
  formatProfileAddress,
  formatProfileFullName,
  isUserProfileComplete,
  normalizeUserAddress,
  parseContactParts,
  validateUserProfileInput,
} from '@shared/profile';
import {
  DEFAULT_ROLE_PRESETS,
  DEFAULT_USER_ROLE_KEY,
  DEFAULT_USER_ROLE_TITLE,
  resolveRoleCapabilities,
} from '@shared/roles';
import type {
  DeviceIdentity,
  RolePreset,
  SaveUserProfileInput,
  UserProfile,
} from '@shared/types';
import type { DataVault } from '../security/dataVault';
import type { DeviceIdentityService } from '../security/deviceIdentity';
import {
  OFFICIAL_ROLE_SIGNING_PUBLIC_KEY_PEM,
  verifyRoleAuthorizationKey,
} from '../security/roleAuth';

/**
 * Dynamic Identity & Role Provider interface:
 * - Today: LocalIdentityProvider stores local structured profile + hashed device identity offline.
 * - Future: SupabaseIdentityProvider can implement this exact interface without modifying UI views.
 */
export interface IdentityProvider {
  readonly kind: 'local' | 'cloud';
  getProfile(): UserProfile;
  saveProfile(input: SaveUserProfileInput): UserProfile;
  applyMaintenanceRoleKey(maintenanceRoleKey: string): UserProfile;
  getDeviceIdentity(): DeviceIdentity;
  getAvailableRoles(): RolePreset[];
  reencryptProfileFile(oldKey?: Buffer): void;
}

export class LocalIdentityProvider implements IdentityProvider {
  readonly kind = 'local' as const;
  private readonly filePath: string;
  private readonly vault: DataVault;
  private readonly deviceService: DeviceIdentityService;
  private readonly rolePublicKeyPem: string;
  private cachedProfile: UserProfile | null = null;

  constructor(
    dataDir: string,
    vault: DataVault,
    deviceService: DeviceIdentityService,
    rolePublicKeyPem = OFFICIAL_ROLE_SIGNING_PUBLIC_KEY_PEM,
  ) {
    this.filePath = path.join(dataDir, 'profile.json');
    this.vault = vault;
    this.deviceService = deviceService;
    this.rolePublicKeyPem = rolePublicKeyPem;
  }

  private buildDefaultProfile(): UserProfile {
    const now = new Date().toISOString();
    return {
      profileId: crypto.randomUUID(),
      firstName: '',
      middleName: '',
      lastName: '',
      displayName: '',
      email: '',
      contactCountryCode: DEFAULT_CALLING_COUNTRY_CODE,
      contactDialCode: DEFAULT_CALLING_DIAL_CODE,
      contactLocalNumber: '',
      contactNumber: '',
      address: { ...EMPTY_USER_ADDRESS },
      formattedAddress: '',
      roleKey: DEFAULT_USER_ROLE_KEY,
      roleTitle: DEFAULT_USER_ROLE_TITLE,
      capabilities: resolveRoleCapabilities(DEFAULT_USER_ROLE_KEY),
      roleAuthorizedAt: null,
      roleAuthorizedBy: 'default',
      organization: '',
      defaultSupervisorName: '',
      profileCompleted: false,
      profileCompletedAt: null,
      externalAuthProvider: null,
      externalUserId: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  clearCache(): void {
    this.cachedProfile = null;
  }

  getProfile(): UserProfile {
    if (this.vault.isEnabled() && !this.vault.isUnlocked()) {
      return this.buildDefaultProfile();
    }
    if (this.cachedProfile) return this.cachedProfile;

    if (!fs.existsSync(this.filePath)) {
      const def = this.buildDefaultProfile();
      try {
        this.persistProfile(def);
      } catch {
        // Vault may be locked during pre-unlock appState read; return default without failing
      }
      this.cachedProfile = def;
      return def;
    }

    try {
      const rawBuf = this.vault.readFileDecrypted(this.filePath);
      const parsed = JSON.parse(rawBuf.toString('utf8')) as Partial<UserProfile>;
      const base = this.buildDefaultProfile();
      const roleKey = parsed.roleKey || DEFAULT_USER_ROLE_KEY;
      const firstName = (parsed.firstName ?? '').trim();
      const middleName = (parsed.middleName ?? '').trim();
      const lastName = (parsed.lastName ?? '').trim();
      const address = normalizeUserAddress(parsed.address);
      const computedFullName = formatProfileFullName({ firstName, middleName, lastName });
      const formattedAddress = formatProfileAddress(address);
      const contact = parseContactParts({
        contactCountryCode: parsed.contactCountryCode,
        contactDialCode: parsed.contactDialCode,
        contactLocalNumber: parsed.contactLocalNumber,
        contactNumber: parsed.contactNumber,
      });

      const candidate: UserProfile = {
        ...base,
        ...parsed,
        profileId: parsed.profileId || base.profileId,
        firstName,
        middleName,
        lastName,
        displayName: computedFullName || (parsed.displayName ?? '').trim(),
        email: (parsed.email ?? '').trim(),
        contactCountryCode: contact.contactCountryCode,
        contactDialCode: contact.contactDialCode,
        contactLocalNumber: contact.contactLocalNumber,
        contactNumber: contact.contactNumber,
        address,
        formattedAddress,
        roleKey,
        roleTitle: (parsed.roleTitle ?? DEFAULT_USER_ROLE_TITLE).trim() || DEFAULT_USER_ROLE_TITLE,
        capabilities: resolveRoleCapabilities(roleKey, parsed.capabilities),
        roleAuthorizedAt: parsed.roleAuthorizedAt ?? null,
        roleAuthorizedBy: parsed.roleAuthorizedBy ?? 'default',
        organization: (parsed.organization ?? '').trim(),
        defaultSupervisorName: (parsed.defaultSupervisorName ?? '').trim(),
        profileCompleted: Boolean(parsed.profileCompleted),
        profileCompletedAt: parsed.profileCompletedAt ?? null,
        externalAuthProvider: parsed.externalAuthProvider ?? null,
        externalUserId: parsed.externalUserId ?? null,
      };
      // Re-verify completeness against current required fields so legacy incomplete profiles prompt setup
      candidate.profileCompleted = isUserProfileComplete({
        ...candidate,
        profileCompleted: true,
      });
      this.cachedProfile = candidate;
      return candidate;
    } catch {
      // When vault is locked prior to unlock, return safe non-sensitive placeholder
      return this.buildDefaultProfile();
    }
  }

  private persistProfile(profile: UserProfile): void {
    this.vault.writeFileEncryptedAtomic(
      this.filePath,
      Buffer.from(JSON.stringify(profile, null, 2), 'utf8'),
    );
  }

  /**
   * Regular users can update personal profile fields, NEVER their assigned role.
   * Author / displayName and formattedAddress are derived automatically from the separated fields.
   */
  saveProfile(input: SaveUserProfileInput): UserProfile {
    const validation = validateUserProfileInput(input);
    if (!validation.valid) {
      throw new Error(validation.firstError || 'Please complete all required profile fields.');
    }

    const current = this.getProfile();
    const firstName = input.firstName.trim().replace(/\s+/g, ' ');
    const middleName = (input.middleName ?? '').trim().replace(/\s+/g, ' ');
    const lastName = input.lastName.trim().replace(/\s+/g, ' ');
    const address = normalizeUserAddress(input.address);
    const displayName = formatProfileFullName({ firstName, middleName, lastName });
    const formattedAddress = formatProfileAddress(address);
    const contact = parseContactParts({
      contactCountryCode: input.contactCountryCode,
      contactDialCode: input.contactDialCode,
      contactLocalNumber: input.contactLocalNumber,
      contactNumber: input.contactNumber,
    });
    const now = new Date().toISOString();

    const next: UserProfile = {
      ...current,
      firstName,
      middleName,
      lastName,
      displayName,
      email: input.email.trim(),
      contactCountryCode: contact.contactCountryCode,
      contactDialCode: contact.contactDialCode,
      contactLocalNumber: contact.contactLocalNumber,
      contactNumber: contact.contactNumber,
      address,
      formattedAddress,
      organization:
        input.organization !== undefined ? input.organization.trim() : current.organization,
      defaultSupervisorName:
        input.defaultSupervisorName !== undefined
          ? input.defaultSupervisorName.trim()
          : current.defaultSupervisorName,
      profileCompleted: true,
      profileCompletedAt: current.profileCompletedAt ?? now,
      updatedAt: now,
    };
    this.persistProfile(next);
    this.cachedProfile = next;
    return next;
  }

  /**
   * Role updates strictly require a valid Developer / System Maintenance Ed25519 Role Key.
   */
  applyMaintenanceRoleKey(maintenanceRoleKey: string): UserProfile {
    const device = this.deviceService.getIdentity();
    const grant = verifyRoleAuthorizationKey(
      maintenanceRoleKey,
      device.deviceId,
      this.rolePublicKeyPem,
    );
    const current = this.getProfile();
    const now = new Date().toISOString();
    const next: UserProfile = {
      ...current,
      roleKey: grant.roleKey,
      roleTitle: grant.roleTitle,
      capabilities: grant.capabilities,
      roleAuthorizedAt: now,
      roleAuthorizedBy: 'system_maintenance',
      updatedAt: now,
    };
    this.persistProfile(next);
    this.cachedProfile = next;
    return next;
  }

  getDeviceIdentity(): DeviceIdentity {
    return this.deviceService.getIdentity();
  }

  getAvailableRoles(): RolePreset[] {
    return [...DEFAULT_ROLE_PRESETS];
  }

  reencryptProfileFile(oldKey?: Buffer): void {
    if (!fs.existsSync(this.filePath)) return;
    const raw = this.vault.readFileDecrypted(this.filePath, oldKey);
    this.vault.writeFileEncryptedAtomic(this.filePath, raw);
  }
}
