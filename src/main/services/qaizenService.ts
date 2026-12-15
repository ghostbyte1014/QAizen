/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ACCESS_STATUSES,
  APP_NAME,
  APP_THEMES,
  APP_VERSION,
  BUG_PRIORITIES,
  BUG_SEVERITIES,
  BUG_STATUSES,
  CLARITY_FLAGS,
  DEFAULT_GROUPS_IN_SCOPE,
  DEFAULT_TECHNICAL_DOCUMENTS,
  DOCUMENT_STATUSES,
  GROQ_SUGGESTED_MODELS,
  KAIZEN_IDEA_STATUSES,
  LESSON_CATEGORIES,
  MILESTONE_STATUSES,
  PROJECT_ENVIRONMENTS,
  PROJECT_STATUSES,
  RECYCLE_BIN_RETENTION_DAYS,
  RECYCLE_BIN_WARNING_DAYS,
  RUN_TYPES,
  TERMS_VERSION,
  TEST_CASE_PRIORITIES,
  TEST_CASE_STATUSES,
  TEST_GROUPS,
  TEST_RESULTS,
  VISIBILITY_OPTIONS,
  type AccessStatus,
  type AppTheme,
  type BugPriority,
  type BugSeverity,
  type BugStatus,
  type ClarityFlag,
  type DocumentStatus,
  type KaizenIdeaStatus,
  type LessonCategory,
  type MilestoneStatus,
  type ProjectEnvironment,
  type ProjectStatus,
  type RunType,
  type TestCasePriority,
  type TestCaseStatus,
  type TestGroupId,
  type TestResultStatus,
  type VisibilityFlag,
} from '@shared/constants';
import type {
  AccessItemRecord,
  AchievementRecord,
  AchievementScope,
  AiConnectionTestResult,
  AiPreviewPayload,
  AiRunRequest,
  AiRunResponse,
  AppState,
  AuthStatus,
  AuthVerifyResult,
  BackupResult,
  BugRecord,
  CloneProjectForNewVersionInput,
  CloneProjectResult,
  CreateAccessItemInput,
  CreateBugInput,
  CreateModuleInput,
  CreateProjectInput,
  CreateRequirementInput,
  CreateRoleInput,
  CreateTestCaseInput,
  CreateTestRunInput,
  DailyAutoDraftResult,
  DailyLogRecord,
  DailyMetricsSummary,
  DeletableEntityType,
  DeleteImpact,
  DeviceIdentity,
  DocumentItemRecord,
  EvidenceLinkType,
  EvidencePreviewResult,
  EvidenceRecord,
  IntakeDeliverables,
  IntakeRecord,
  KaizenIdeaRecord,
  LessonLearnedRecord,
  MediaPreviewVariant,
  MilestoneRecord,
  ModuleRecord,
  MyKaizenDeletableType,
  MyKaizenWorkspaceData,
  ProjectAiConsentState,
  ProjectStatsSnapshot,
  ProjectSummary,
  ProjectWorkspaceData,
  RangeDayBreakdown,
  RecycleBinItem,
  RecycleBinOverview,
  RequirementRecord,
  RoleAuthorizationResult,
  RolePreset,
  RoleRecord,
  SaveAchievementInput,
  SaveDailyLogInput,
  SaveDocumentItemInput,
  SaveIntakeInput,
  SaveKaizenIdeaInput,
  SaveLessonLearnedInput,
  SaveMilestoneInput,
  SaveUserProfileInput,
  SaveWeeklyReviewInput,
  SetTestResultInput,
  TestCaseRecord,
  TestResultRecord,
  TestRunRecord,
  TrashItem,
  UpdateAccessItemInput,
  UpdateBugInput,
  UpdateModuleInput,
  UpdateProjectInput,
  UpdateRequirementInput,
  UpdateRoleInput,
  UpdateTestCaseInput,
  UpdateTestRunInput,
  UserProfile,
  VaultStatus,
  WeeklyReviewRecord,
  WorkCompletedRow,
} from '@shared/types';
import { runKaizenMigrations } from '../db/kaizenMigrations';
import { runMigrations } from '../db/migrations';
import { SqliteDatabase } from '../db/sqlite';
import { isUserProfileComplete } from '@shared/profile';
import { LocalIdentityProvider } from '../providers/identityProvider';
import {
  DataVault,
  isEncryptedBuffer,
  parseRecoveryKey,
  writeFileAtomicSync,
} from '../security/dataVault';
import { DeviceIdentityService } from '../security/deviceIdentity';
import { SecretStore, type OsCryptoBridge } from '../security/secretStore';
import {
  WindowsSecurityAuthProvider,
  type AuthProvider,
  type WindowsAuthAvailability,
} from '../security/windowsAuth';
import {
  clearMediaCache,
  invalidateMediaPath,
  loadCachedImageDataUrl,
  optimizeAttachedImage,
} from '../storage/mediaCache';
import {
  detectMimeType,
  ensureDataLayout,
  ensureProjectFolders,
  sanitizeFilename,
  slugifyName,
} from '../storage/paths';
import { AddressService } from './addressService';
import { GroqAiService, maskOutgoingAiText, type FetchLike } from './aiService';

interface PersistedAppState {
  termsAcceptedVersion: string | null;
  termsAcceptedAt: string | null;
  activeProjectId: string | null;
  requireWindowsAuth: boolean;
  autoLockMinutes: number;
  theme: AppTheme;
  aiModel: string;
  aiProjectConsent: Record<string, ProjectAiConsentState>;
}

interface RegistryEntry {
  id: string;
  slug: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  previousStatus?: ProjectStatus | null;
}

const DAY_MS = 86_400_000;

export function computeBinRetention(
  deletedAt: string,
  nowMs = Date.now(),
): {
  expiresAt: string;
  daysRemaining: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
} {
  const deletedMs = new Date(deletedAt).getTime();
  const baseMs = Number.isFinite(deletedMs) ? deletedMs : nowMs;
  const expiresMs = baseMs + RECYCLE_BIN_RETENTION_DAYS * DAY_MS;
  const diffMs = expiresMs - nowMs;
  const isExpired = diffMs <= 0;
  const daysRemaining = isExpired ? 0 : Math.max(1, Math.ceil(diffMs / DAY_MS));
  const isExpiringSoon = !isExpired && daysRemaining <= RECYCLE_BIN_WARNING_DAYS;
  return {
    expiresAt: new Date(expiresMs).toISOString(),
    daysRemaining,
    isExpired,
    isExpiringSoon,
  };
}

const VALID_TEST_GROUPS = new Set<string>(TEST_GROUPS.map((g) => g.id));

function nowIso(): string {
  return new Date().toISOString();
}

function makeUuid(): string {
  return crypto.randomUUID();
}

function requireNonEmpty(value: string | undefined, fieldLabel: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) {
    throw new Error(`${fieldLabel} is required.`);
  }
  return trimmed;
}

function assertOneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
  fieldLabel: string,
): T {
  if (value === undefined || value === '') {
    return fallback;
  }
  if (!allowed.includes(value as T)) {
    throw new Error(`Invalid ${fieldLabel}: "${value}".`);
  }
  return value as T;
}

function assertTestGroup(group: string | undefined, fallback: TestGroupId = 'Functional'): TestGroupId {
  const val = group ?? fallback;
  if (!VALID_TEST_GROUPS.has(val)) {
    throw new Error(`Invalid test group: "${val}".`);
  }
  return val as TestGroupId;
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function nextIsoDay(datePrefix: string): string {
  const ms = new Date(`${datePrefix}T00:00:00Z`).getTime();
  if (!Number.isFinite(ms)) return `${datePrefix}\uffff`;
  return new Date(ms + DAY_MS).toISOString().slice(0, 10);
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  writeFileAtomicSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

export class QaizenService {
  private readonly layout: ReturnType<typeof ensureDataLayout>;
  private readonly authProvider: AuthProvider;
  private readonly secretStore: SecretStore;
  private readonly vault: DataVault;
  private readonly deviceService: DeviceIdentityService;
  private readonly identityProvider: LocalIdentityProvider;
  private readonly addressService: AddressService;
  private readonly aiService: GroqAiService;
  private readonly openDbs = new Map<string, SqliteDatabase>();
  private readonly tempOpenFiles = new Set<string>();
  private kaizenDb: SqliteDatabase | null = null;
  private appState: PersistedAppState;
  private availability: WindowsAuthAvailability = {
    supported: process.platform === 'win32',
    windowsHelloAvailable: false,
    availabilityLabel: 'Checking Windows Security...',
  };
  private isLocked = false;
  private lastUnlockedAt: string | null = null;
  private initialized = false;

  constructor(
    dataDir: string,
    authProvider?: AuthProvider,
    opts?: { osCrypto?: OsCryptoBridge; fetchFn?: FetchLike; rolePublicKeyPem?: string },
  ) {
    this.layout = ensureDataLayout(dataDir);
    this.authProvider = authProvider ?? new WindowsSecurityAuthProvider();
    this.secretStore = new SecretStore(dataDir, opts?.osCrypto);
    this.vault = new DataVault(dataDir, opts?.osCrypto);
    this.deviceService = new DeviceIdentityService(dataDir);
    this.identityProvider = new LocalIdentityProvider(
      dataDir,
      this.vault,
      this.deviceService,
      opts?.rolePublicKeyPem,
    );
    this.addressService = new AddressService(dataDir, opts?.fetchFn);
    this.aiService = new GroqAiService(opts?.fetchFn);

    const defaultRequireAuth = process.platform === 'win32';
    this.appState = readJsonFile<PersistedAppState>(this.layout.appStatePath, {
      termsAcceptedVersion: null,
      termsAcceptedAt: null,
      activeProjectId: null,
      requireWindowsAuth: defaultRequireAuth,
      autoLockMinutes: 15,
      theme: 'paper',
      aiModel: GROQ_SUGGESTED_MODELS[0].id,
      aiProjectConsent: {},
    });
    if (typeof this.appState.requireWindowsAuth !== 'boolean') {
      this.appState.requireWindowsAuth = defaultRequireAuth;
    }
    if (typeof this.appState.autoLockMinutes !== 'number') {
      this.appState.autoLockMinutes = 15;
    }
    if (!APP_THEMES.includes(this.appState.theme)) {
      this.appState.theme = 'paper';
    }
    if (!this.appState.aiModel || typeof this.appState.aiModel !== 'string') {
      this.appState.aiModel = GROQ_SUGGESTED_MODELS[0].id;
    }
    if (!this.appState.aiProjectConsent || typeof this.appState.aiProjectConsent !== 'object') {
      this.appState.aiProjectConsent = {};
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.availability = await this.authProvider.checkAvailability();
    this.isLocked = this.appState.requireWindowsAuth && this.availability.supported;
    if (!this.isLocked) {
      this.vault.tryAutoUnlock();
    }
    this.initialized = true;
    this.persistAppState();
  }

  getVault(): DataVault {
    return this.vault;
  }

  getAddressService(): AddressService {
    return this.addressService;
  }

  private persistAppState(): void {
    writeJsonAtomic(this.layout.appStatePath, this.appState);
  }

  private assertUnlocked(): void {
    if (this.isLocked) {
      throw new Error('AUTH_REQUIRED: QAizen is locked. Verify with Windows Security to continue.');
    }
    if (this.vault.isEnabled() && !this.vault.isUnlocked()) {
      throw new Error(
        'VAULT_RECOVERY_REQUIRED: Your encrypted QAizen vault requires your downloaded Recovery Key to unlock on this device.',
      );
    }
  }

  private cleanupTempOpenFiles(): void {
    for (const filePath of this.tempOpenFiles) {
      try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        // Best-effort temp cleanup
      }
    }
    this.tempOpenFiles.clear();
  }

  getAuthStatus(): AuthStatus {
    return {
      supported: this.availability.supported,
      windowsHelloAvailable: this.availability.windowsHelloAvailable,
      availabilityLabel: this.availability.availabilityLabel,
      requireWindowsAuth: this.appState.requireWindowsAuth,
      autoLockMinutes: this.appState.autoLockMinutes,
      isLocked: this.isLocked,
      lastUnlockedAt: this.lastUnlockedAt,
    };
  }

  getAppState(): AppState {
    const profile = this.identityProvider.getProfile();
    return {
      appName: APP_NAME,
      appVersion: APP_VERSION,
      termsVersion: TERMS_VERSION,
      termsAcceptedVersion: this.appState.termsAcceptedVersion,
      termsAcceptedAt: this.appState.termsAcceptedAt,
      termsNeedsAcceptance: this.appState.termsAcceptedVersion !== TERMS_VERSION,
      profileNeedsSetup: !isUserProfileComplete(profile),
      activeProjectId: this.appState.activeProjectId,
      theme: this.appState.theme,
      dataDir: this.layout.dataDir,
      projectsDir: this.layout.projectsDir,
      auth: this.getAuthStatus(),
      ai: {
        keyInfo: this.secretStore.getKeyInfo(),
        model: this.appState.aiModel,
        projectConsent: { ...this.appState.aiProjectConsent },
      },
      profile,
      device: this.identityProvider.getDeviceIdentity(),
      vault: this.vault.getStatus(),
      capabilities: {
        localEncryption: true,
        pdfPasswordProtection: true,
        cloudSync: false,
        inAppSharing: false,
      },
    };
  }

  // --- Dynamic Profile, Role Authorization & Hashed Device Identity ---
  getProfile(): UserProfile {
    return this.identityProvider.getProfile();
  }

  saveProfile(input: SaveUserProfileInput): AppState {
    this.assertUnlocked();
    this.identityProvider.saveProfile(input);
    return this.getAppState();
  }

  applyMaintenanceRoleKey(maintenanceRoleKey: string): RoleAuthorizationResult {
    this.assertUnlocked();
    try {
      const updated = this.identityProvider.applyMaintenanceRoleKey(maintenanceRoleKey);
      return {
        ok: true,
        message: `Role updated to "${updated.roleTitle}" via verified System Maintenance Key.`,
        state: this.getAppState(),
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Invalid Maintenance Role Key.',
        state: this.getAppState(),
      };
    }
  }

  getDeviceIdentity(): DeviceIdentity {
    return this.identityProvider.getDeviceIdentity();
  }

  getAvailableRoles(): RolePreset[] {
    return this.identityProvider.getAvailableRoles();
  }

  // --- At-Rest AES-256-GCM DataVault Management ---
  getVaultStatus(): VaultStatus {
    return this.vault.getStatus();
  }

  prepareVaultKey(): { recoveryKey: string; keyFingerprintSha256: string } {
    if (this.isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    return this.vault.prepareNewRecoveryKey();
  }

  private encryptDirectoryFilesRecursive(dirPath: string, oldKey?: Buffer): number {
    if (!fs.existsSync(dirPath)) return 0;
    let count = 0;
    for (const child of fs.readdirSync(dirPath)) {
      const abs = path.join(dirPath, child);
      const stat = fs.statSync(abs);
      if (stat.isDirectory()) {
        count += this.encryptDirectoryFilesRecursive(abs, oldKey);
      } else if (stat.isFile()) {
        const plain = this.vault.readFileDecrypted(abs, oldKey);
        this.vault.writeFileEncryptedAtomic(abs, plain);
        invalidateMediaPath(abs);
        count++;
      }
    }
    return count;
  }

  private migrateAllLocalDataToCurrentVaultKey(oldKey?: Buffer): number {
    // Close open SQLite WASM handles first so raw files on disk are clean & flushed
    this.closeAll();
    clearMediaCache();

    let migrated = 0;
    // 1. Registry
    if (fs.existsSync(this.layout.registryPath)) {
      const plain = this.vault.readFileDecrypted(this.layout.registryPath, oldKey);
      this.vault.writeFileEncryptedAtomic(this.layout.registryPath, plain);
      migrated++;
    }

    // 2. Profile
    this.identityProvider.reencryptProfileFile(oldKey);
    if (fs.existsSync(path.join(this.layout.dataDir, 'profile.json'))) {
      migrated++;
    }

    // 3. Global mykaizen.db & mykaizen/evidence/
    const kaizenDbPath = path.join(this.layout.dataDir, 'mykaizen.db');
    if (fs.existsSync(kaizenDbPath)) {
      const plain = this.vault.readFileDecrypted(kaizenDbPath, oldKey);
      this.vault.writeFileEncryptedAtomic(kaizenDbPath, plain);
      migrated++;
    }
    migrated += this.encryptDirectoryFilesRecursive(
      path.join(this.layout.dataDir, 'mykaizen', 'evidence'),
      oldKey,
    );

    // 4. Every project's project.db & evidence/
    if (fs.existsSync(this.layout.projectsDir)) {
      for (const folder of fs.readdirSync(this.layout.projectsDir)) {
        const projRoot = path.join(this.layout.projectsDir, folder);
        if (!fs.statSync(projRoot).isDirectory()) continue;
        const projDbPath = path.join(projRoot, 'project.db');
        if (fs.existsSync(projDbPath)) {
          const plain = this.vault.readFileDecrypted(projDbPath, oldKey);
          this.vault.writeFileEncryptedAtomic(projDbPath, plain);
          migrated++;
        }
        migrated += this.encryptDirectoryFilesRecursive(path.join(projRoot, 'evidence'), oldKey);
      }
    }

    this.identityProvider.clearCache();
    return migrated;
  }

  activateVaultEncryption(recoveryKey: string): { state: AppState; migratedFiles: number } {
    if (this.isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    if (this.vault.isEnabled()) {
      throw new Error('At-rest encryption is already active. Use Rotate Key to replace your Master Key.');
    }
    this.vault.activateWithRecoveryKey(recoveryKey, true);
    const migratedFiles = this.migrateAllLocalDataToCurrentVaultKey();
    return { state: this.getAppState(), migratedFiles };
  }

  unlockVaultWithRecoveryKey(recoveryKey: string): { ok: boolean; message: string; state: AppState } {
    if (this.isLocked) {
      return {
        ok: false,
        message: 'Unlock Windows Security first before entering your Recovery Key.',
        state: this.getAppState(),
      };
    }
    const res = this.vault.unlockWithRecoveryKey(recoveryKey);
    if (res.ok) {
      this.identityProvider.clearCache();
    }
    return { ok: res.ok, message: res.message, state: this.getAppState() };
  }

  verifyVaultRecoveryKey(recoveryKey: string): { matches: boolean; message: string } {
    if (this.isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    return this.vault.verifyRecoveryKey(recoveryKey);
  }

  async exportCurrentRecoveryKeyAuthorized(): Promise<{
    recoveryKey: string;
    keyFingerprintSha256: string;
  }> {
    this.assertUnlocked();
    if (this.availability.supported && this.appState.requireWindowsAuth) {
      const verify = await this.authProvider.verify(
        'Verify with Windows Security before downloading a copy of your QAizen Recovery Key.',
      );
      if (!verify.verified) {
        throw new Error(verify.message || 'Windows Security verification canceled.');
      }
    }
    return this.vault.exportUnlockedRecoveryKey();
  }

  async rotateVaultKey(newRecoveryKey: string): Promise<{ state: AppState; rotatedFiles: number }> {
    this.assertUnlocked();
    if (this.availability.supported && this.appState.requireWindowsAuth) {
      const verify = await this.authProvider.verify(
        'Verify with Windows Security before rotating your QAizen Master Encryption Key.',
      );
      if (!verify.verified) {
        throw new Error(verify.message || 'Windows Security verification canceled.');
      }
    }
    const { oldKey, newKey } = this.vault.beginKeyRotation(newRecoveryKey);
    try {
      const rotatedFiles = this.migrateAllLocalDataToCurrentVaultKey(oldKey);
      return { state: this.getAppState(), rotatedFiles };
    } finally {
      oldKey.fill(0);
      newKey.fill(0);
    }
  }

  setTheme(theme: AppTheme): AppState {
    const valid = assertOneOf(theme, APP_THEMES, 'paper', 'Theme');
    this.appState.theme = valid;
    this.persistAppState();
    return this.getAppState();
  }

  // --- Phase 6: Groq AI Key Management, Consent & Drafting ---
  saveAiApiKey(rawKey: string): AppState {
    this.assertUnlocked();
    this.secretStore.saveKey(rawKey);
    return this.getAppState();
  }

  deleteAiApiKey(): AppState {
    this.assertUnlocked();
    this.secretStore.deleteKey();
    return this.getAppState();
  }

  setAiModel(model: string): AppState {
    this.assertUnlocked();
    const trimmed = requireNonEmpty(model, 'AI model name');
    this.appState.aiModel = trimmed;
    this.persistAppState();
    return this.getAppState();
  }

  setProjectAiEnabled(projectId: string, enabled: boolean, consented: boolean): AppState {
    this.assertUnlocked();
    this.getRegistryEntry(projectId);
    const existing = this.appState.aiProjectConsent[projectId];
    if (enabled && !consented && !existing?.consentedAt) {
      throw new Error('Explicit AI consent is required before turning on AI features for this project.');
    }
    this.appState.aiProjectConsent[projectId] = {
      enabled,
      consentedAt: existing?.consentedAt ?? (consented ? nowIso() : null),
    };
    this.persistAppState();
    return this.getAppState();
  }

  async testAiConnection(): Promise<AiConnectionTestResult> {
    this.assertUnlocked();
    const apiKey = this.secretStore.decryptKeyForBackendUse();
    if (!apiKey) {
      return {
        ok: false,
        message: 'No Groq API key saved yet. Paste and save your key first.',
      };
    }
    return this.aiService.testConnection(apiKey, this.appState.aiModel);
  }

  previewAiMaskedInput(
    inputText: string,
    maskSensitive: boolean,
    maskTerms: string[],
  ): AiPreviewPayload {
    this.assertUnlocked();
    return maskOutgoingAiText('requirement_clarity', inputText, maskSensitive, maskTerms);
  }

  async runAiFeature(request: AiRunRequest): Promise<AiRunResponse> {
    this.assertUnlocked();
    const consent = this.appState.aiProjectConsent[request.projectId];
    if (!consent?.enabled || !consent.consentedAt) {
      throw new Error(
        'AI features are turned off for this project. Enable AI and accept the AI Features Notice first.',
      );
    }
    const apiKey = this.secretStore.decryptKeyForBackendUse();
    if (!apiKey) {
      throw new Error(
        'No Groq API key configured. Paste and save your Groq API key in Settings → AI Assistance.',
      );
    }
    return this.aiService.runFeature(
      apiKey,
      this.appState.aiModel,
      request.feature,
      request.inputText,
      request.maskSensitive,
      request.maskTerms,
    );
  }

  // --- Phase 7: Project Backup & Restore ---
  async backupProjectToFolder(projectId: string, destinationParentDir: string): Promise<BackupResult> {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    const { db, folderPath } = await this.getProjectDb(projectId);
    // Ensure latest SQLite state is flushed on disk before copying
    db.save();

    const dateStamp = new Date().toISOString().slice(0, 10);
    const baseName = `QAizen-Backup_${entry.slug}_${dateStamp}`;
    let backupPath = path.join(destinationParentDir, baseName);
    let idx = 2;
    while (fs.existsSync(backupPath)) {
      backupPath = path.join(destinationParentDir, `${baseName}-${idx++}`);
    }

    fs.mkdirSync(backupPath, { recursive: true });
    let fileCount = 0;

    const copyRecursive = (src: string, dest: string) => {
      const stat = fs.statSync(src);
      if (stat.isDirectory()) {
        fs.mkdirSync(dest, { recursive: true });
        for (const child of fs.readdirSync(src)) {
          copyRecursive(path.join(src, child), path.join(dest, child));
        }
      } else if (stat.isFile()) {
        fs.copyFileSync(src, dest);
        fileCount++;
      }
    };

    for (const item of ['project.db', 'notes', 'evidence', 'exports']) {
      const srcPath = path.join(folderPath, item);
      if (fs.existsSync(srcPath)) {
        copyRecursive(srcPath, path.join(backupPath, item));
      }
    }

    const profile = this.identityProvider.getProfile();
    const device = this.identityProvider.getDeviceIdentity();
    const vaultStatus = this.vault.getStatus();
    writeJsonAtomic(path.join(backupPath, 'qaizen-backup.json'), {
      appName: APP_NAME,
      appVersion: APP_VERSION,
      backedUpAt: nowIso(),
      projectTitle: entry.title,
      originalSlug: entry.slug,
      fileCount,
      encryptedAtRest: vaultStatus.enabled,
      vaultKeyFingerprint: vaultStatus.keyFingerprintSha256,
      ownerProfileId: profile.profileId,
      originDeviceId: device.deviceId,
      note: 'Contains project.db, notes, evidence, and exports. Never includes API keys or Master Recovery Keys.',
    });
    fileCount++;

    return { backupPath, fileCount };
  }

  async restoreProjectFromFolder(
    sourceBackupDir: string,
    recoveryKey?: string,
  ): Promise<ProjectSummary> {
    this.assertUnlocked();
    const srcDbPath = path.join(sourceBackupDir, 'project.db');
    if (!fs.existsSync(srcDbPath)) {
      throw new Error('Selected folder does not contain a valid QAizen project.db file.');
    }

    const overrideKey = recoveryKey?.trim() ? parseRecoveryKey(recoveryKey) : undefined;
    try {
      // Open & validate SQLite schema + read project title without mutating the source backup
      const inspectDb = await SqliteDatabase.open(srcDbPath, this.vault, overrideKey);
      let sourceMeta: Record<string, unknown> | undefined;
      try {
        sourceMeta = inspectDb.get<Record<string, unknown>>('SELECT * FROM project_meta LIMIT 1');
      } finally {
        inspectDb.close();
      }
      if (!sourceMeta || !sourceMeta.title) {
        throw new Error('The selected project.db file is missing valid project metadata.');
      }

      const originalTitle = String(sourceMeta.title);
      const registry = this.readRegistry();
      const titleExists = registry.some((r) => r.title.toLowerCase() === originalTitle.toLowerCase());
      const restoredTitle = titleExists ? `${originalTitle} (Restored)` : originalTitle;

      const newId = makeUuid();
      const baseSlug = slugifyName(restoredTitle);
      const usedSlugs = new Set(registry.map((e) => e.slug));
      let newSlug = baseSlug;
      let suffix = 2;
      while (usedSlugs.has(newSlug) || fs.existsSync(path.join(this.layout.projectsDir, newSlug))) {
        newSlug = `${baseSlug}-${suffix++}`;
      }

      const destFolders = ensureProjectFolders(this.layout.projectsDir, newSlug);

      const copyRecursive = (src: string, dest: string, reencrypt: boolean) => {
        const stat = fs.statSync(src);
        if (stat.isDirectory()) {
          fs.mkdirSync(dest, { recursive: true });
          for (const child of fs.readdirSync(src)) {
            copyRecursive(path.join(src, child), path.join(dest, child), reencrypt);
          }
        } else if (stat.isFile()) {
          if (reencrypt) {
            const plain = this.vault.readFileDecrypted(src, overrideKey);
            this.vault.writeFileEncryptedAtomic(dest, plain);
          } else {
            fs.copyFileSync(src, dest);
          }
        }
      };

      const plainDbBytes = this.vault.readFileDecrypted(srcDbPath, overrideKey);
      this.vault.writeFileEncryptedAtomic(destFolders.dbPath, plainDbBytes);
      for (const sub of ['notes', 'evidence', 'exports']) {
        const subSrc = path.join(sourceBackupDir, sub);
        if (fs.existsSync(subSrc)) {
          copyRecursive(subSrc, path.join(destFolders.root, sub), sub === 'evidence');
        }
      }

      const now = nowIso();
      const restoredDb = await SqliteDatabase.open(destFolders.dbPath, this.vault);
      runMigrations(restoredDb);
      restoredDb.transaction(() => {
        restoredDb.run('UPDATE project_meta SET id = ?, slug = ?, title = ?, updated_at = ?', [
          newId,
          newSlug,
          restoredTitle,
          now,
        ]);
        restoredDb.run('UPDATE project_intake SET project_id = ?', [newId]);
      });

      this.openDbs.set(newId, restoredDb);
      registry.push({ id: newId, slug: newSlug, title: restoredTitle, createdAt: now, updatedAt: now });
      this.writeRegistry(registry);

      this.appState.activeProjectId = newId;
      this.persistAppState();

      const row = restoredDb.get<Record<string, unknown>>('SELECT * FROM project_meta LIMIT 1')!;
      return this.mapProjectMeta(row, destFolders.root);
    } finally {
      if (overrideKey) overrideKey.fill(0);
    }
  }

  acceptTerms(): AppState {
    this.appState.termsAcceptedVersion = TERMS_VERSION;
    this.appState.termsAcceptedAt = nowIso();
    this.persistAppState();
    return this.getAppState();
  }

  async unlock(): Promise<{ result: AuthVerifyResult; state: AppState }> {
    if (!this.isLocked) {
      return {
        result: {
          verified: true,
          method: this.availability.windowsHelloAvailable ? 'windows_hello' : 'windows_password',
          code: 'verified',
          message: 'Already unlocked.',
        },
        state: this.getAppState(),
      };
    }

    const result = await this.authProvider.verify(
      'Verify your identity using Windows Security (fingerprint, PIN, or Windows password) to unlock QAizen.',
    );

    if (result.verified) {
      this.isLocked = false;
      this.lastUnlockedAt = nowIso();
      this.vault.tryAutoUnlock();
      this.identityProvider.clearCache();
    }

    return { result, state: this.getAppState() };
  }

  lock(): AppState {
    if (this.availability.supported) {
      this.isLocked = true;
    }
    this.closeAll();
    this.vault.lock();
    this.identityProvider.clearCache();
    clearMediaCache();
    this.cleanupTempOpenFiles();
    return this.getAppState();
  }

  async setAuthConfig(patch: {
    requireWindowsAuth?: boolean;
    autoLockMinutes?: number;
  }): Promise<{ updated: boolean; result?: AuthVerifyResult; state: AppState }> {
    this.assertUnlocked();

    let verifyResult: AuthVerifyResult | undefined;

    if (
      typeof patch.requireWindowsAuth === 'boolean' &&
      patch.requireWindowsAuth !== this.appState.requireWindowsAuth
    ) {
      if (!this.availability.supported && patch.requireWindowsAuth) {
        return {
          updated: false,
          result: {
            verified: false,
            method: 'unavailable',
            code: 'unavailable',
            message: 'Windows Security authentication is only supported on Windows.',
          },
          state: this.getAppState(),
        };
      }

      const promptReason = patch.requireWindowsAuth
        ? 'Verify with Windows Security to enable the QAizen app lock.'
        : 'Verify with Windows Security before turning off the QAizen app lock.';

      verifyResult = await this.authProvider.verify(promptReason);
      if (!verifyResult.verified) {
        return { updated: false, result: verifyResult, state: this.getAppState() };
      }

      this.appState.requireWindowsAuth = patch.requireWindowsAuth;
      this.lastUnlockedAt = nowIso();
    }

    if (typeof patch.autoLockMinutes === 'number') {
      const clamped = Math.max(0, Math.min(240, Math.floor(patch.autoLockMinutes)));
      this.appState.autoLockMinutes = clamped;
    }

    this.persistAppState();
    return { updated: true, result: verifyResult, state: this.getAppState() };
  }

  setActiveProject(projectId: string | null): AppState {
    this.assertUnlocked();
    this.appState.activeProjectId = projectId;
    this.persistAppState();
    return this.getAppState();
  }

  private readRegistry(): RegistryEntry[] {
    try {
      if (!fs.existsSync(this.layout.registryPath)) return [];
      const buf = this.vault.readFileDecrypted(this.layout.registryPath);
      const parsed = JSON.parse(buf.toString('utf8'));
      return Array.isArray(parsed) ? (parsed as RegistryEntry[]) : [];
    } catch {
      return [];
    }
  }

  private writeRegistry(entries: RegistryEntry[]): void {
    this.vault.writeFileEncryptedAtomic(
      this.layout.registryPath,
      Buffer.from(JSON.stringify(entries, null, 2), 'utf8'),
    );
  }

  private evictProjectDb(projectId: string): void {
    const db = this.openDbs.get(projectId);
    if (db) {
      try {
        db.close();
      } catch {
        // Ignore close error
      }
      this.openDbs.delete(projectId);
    }
  }

  private getRegistryEntry(projectId: string): RegistryEntry {
    const entry = this.readRegistry().find((e) => e.id === projectId);
    if (!entry) {
      throw new Error(`Project not found: ${projectId}`);
    }
    return entry;
  }

  getProjectFolderPath(projectId: string): string {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    return path.join(this.layout.projectsDir, entry.slug);
  }

  private async getKaizenDb(): Promise<{ db: SqliteDatabase; rootDir: string }> {
    const rootDir = path.join(this.layout.dataDir, 'mykaizen');
    fs.mkdirSync(path.join(rootDir, 'evidence'), { recursive: true });
    fs.mkdirSync(path.join(this.layout.dataDir, 'exports', 'daily'), { recursive: true });
    if (!this.kaizenDb) {
      const dbPath = path.join(this.layout.dataDir, 'mykaizen.db');
      this.kaizenDb = await SqliteDatabase.open(dbPath, this.vault);
      runKaizenMigrations(this.kaizenDb);
    }
    return { db: this.kaizenDb, rootDir };
  }

  getGlobalExportsDailyDir(): string {
    const dir = path.join(this.layout.dataDir, 'exports', 'daily');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  getMyKaizenRootDir(): string {
    const dir = path.join(this.layout.dataDir, 'mykaizen');
    fs.mkdirSync(path.join(dir, 'evidence'), { recursive: true });
    return dir;
  }

  private async getProjectDb(projectId: string): Promise<{ db: SqliteDatabase; slug: string; folderPath: string }> {
    const entry = this.getRegistryEntry(projectId);
    const folders = ensureProjectFolders(this.layout.projectsDir, entry.slug);
    let db = this.openDbs.get(projectId);
    if (!db) {
      db = await SqliteDatabase.open(folders.dbPath, this.vault);
      runMigrations(db);
      this.openDbs.set(projectId, db);
    }
    return { db, slug: entry.slug, folderPath: folders.root };
  }

  private nextFormattedId(db: SqliteDatabase, prefix: 'REQ' | 'TC' | 'RUN' | 'BUG'): string {
    const row = db.get<{ last_seq: number }>('SELECT last_seq FROM id_counters WHERE entity_type = ?', [
      prefix,
    ]);
    const nextSeq = row ? Number(row.last_seq) + 1 : 1;
    if (row) {
      db.run('UPDATE id_counters SET last_seq = ? WHERE entity_type = ?', [nextSeq, prefix]);
    } else {
      db.run('INSERT INTO id_counters (entity_type, last_seq) VALUES (?, ?)', [prefix, nextSeq]);
    }
    return `${prefix}-${String(nextSeq).padStart(3, '0')}`;
  }

  private mapProjectMeta(
    row: Record<string, unknown>,
    folderPath: string,
    deletedAt: string | null = null,
  ): ProjectSummary {
    let groups: TestGroupId[] = DEFAULT_GROUPS_IN_SCOPE;
    try {
      const parsed = JSON.parse(String(row.groups_in_scope || '[]'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        groups = parsed.filter((g): g is TestGroupId => VALID_TEST_GROUPS.has(String(g)));
      }
    } catch {
      groups = DEFAULT_GROUPS_IN_SCOPE;
    }

    const targetDate = String(row.target_date ?? '');
    const endDate = String(row.end_date ?? '') || targetDate;
    return {
      id: String(row.id),
      slug: String(row.slug),
      title: String(row.title),
      purpose: String(row.purpose ?? ''),
      environment: String(row.environment ?? 'Deployed') as ProjectEnvironment,
      url: String(row.url ?? ''),
      buildVersion: String(row.build_version ?? ''),
      startDate: String(row.start_date ?? ''),
      endDate,
      targetDate: endDate || targetDate,
      status: String(row.status ?? 'Active') as ProjectStatus,
      groupsInScope: groups,
      folderPath,
      deletedAt,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  async listProjects(opts?: { includeDeleted?: boolean }): Promise<ProjectSummary[]> {
    this.assertUnlocked();
    const registry = this.readRegistry();
    const results: ProjectSummary[] = [];

    for (const entry of registry) {
      if (!opts?.includeDeleted && entry.deletedAt) continue;
      const folderPath = path.join(this.layout.projectsDir, entry.slug);
      const dbPath = path.join(folderPath, 'project.db');
      if (!fs.existsSync(dbPath)) continue;
      const { db } = await this.getProjectDb(entry.id);
      const row = db.get<Record<string, unknown>>('SELECT * FROM project_meta LIMIT 1');
      if (row) {
        results.push(this.mapProjectMeta(row, folderPath, entry.deletedAt ?? null));
      }
    }

    return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createProject(input: CreateProjectInput): Promise<ProjectSummary> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Project title');
    const environment = assertOneOf(
      input.environment,
      PROJECT_ENVIRONMENTS,
      'Deployed',
      'Environment',
    );
    const status = assertOneOf(input.status, PROJECT_STATUSES, 'Active', 'Status');
    const groupsInScope =
      input.groupsInScope && input.groupsInScope.length > 0
        ? input.groupsInScope.map((g) => assertTestGroup(g))
        : [...DEFAULT_GROUPS_IN_SCOPE];

    const id = makeUuid();
    const baseSlug = slugifyName(title);
    const registry = this.readRegistry();
    const usedSlugs = new Set(registry.map((e) => e.slug));
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug) || fs.existsSync(path.join(this.layout.projectsDir, slug))) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const now = nowIso();
    const folders = ensureProjectFolders(this.layout.projectsDir, slug);
    const db = await SqliteDatabase.open(folders.dbPath, this.vault);
    runMigrations(db);

    const startDate = (input.startDate ?? '').trim();
    const endDate = (input.endDate ?? input.targetDate ?? '').trim();
    if (startDate && endDate && endDate < startDate) {
      throw new Error('Testing End Date cannot be earlier than Testing Start Date.');
    }

    db.transaction(() => {
      db.run(
        `INSERT INTO project_meta (
          id, slug, title, purpose, environment, url, build_version, start_date, end_date, target_date, status, groups_in_scope, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          slug,
          title,
          (input.purpose ?? '').trim(),
          environment,
          (input.url ?? '').trim(),
          (input.buildVersion ?? '').trim(),
          startDate,
          endDate,
          endDate,
          status,
          JSON.stringify(groupsInScope),
          now,
          now,
        ],
      );

      db.run(
        `INSERT INTO project_intake (project_id, deliverables_json, updated_at) VALUES (?, ?, ?)`,
        [id, JSON.stringify(this.defaultDeliverables()), now],
      );

      for (const docName of DEFAULT_TECHNICAL_DOCUMENTS) {
        db.run(
          'INSERT INTO document_items (id, name, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [makeUuid(), docName, 'Missing', '', now, now],
        );
      }
    });

    this.openDbs.set(id, db);
    registry.push({ id, slug, title, createdAt: now, updatedAt: now });
    this.writeRegistry(registry);

    this.appState.activeProjectId = id;
    this.persistAppState();

    const row = db.get<Record<string, unknown>>('SELECT * FROM project_meta WHERE id = ?', [id])!;
    return this.mapProjectMeta(row, folders.root);
  }

  async cloneProjectForNewVersion(
    input: CloneProjectForNewVersionInput,
  ): Promise<CloneProjectResult> {
    this.assertUnlocked();
    const source = await this.loadWorkspace(input.sourceProjectId);
    const title = requireNonEmpty(input.title, 'New project title');
    const environment = assertOneOf(
      input.environment,
      PROJECT_ENVIRONMENTS,
      source.project.environment,
      'Environment',
    );
    const startDate = (input.startDate ?? '').trim();
    const endDate = (input.endDate ?? '').trim();
    if (startDate && endDate && endDate < startDate) {
      throw new Error('Testing End Date cannot be earlier than Testing Start Date.');
    }

    // Determine latest executed outcome for each test case in source project
    const runOrder = new Map<string, number>();
    const sortedRuns = [...source.testRuns].sort((a, b) => {
      const dateCmp = a.runDate.localeCompare(b.runDate);
      return dateCmp !== 0 ? dateCmp : a.createdAt.localeCompare(b.createdAt);
    });
    sortedRuns.forEach((r, idx) => runOrder.set(r.id, idx));

    const latestResultByCase = new Map<
      string,
      { result: string; actualNote: string; order: number; ts: string }
    >();
    for (const res of source.testResults) {
      if (res.result === 'not_run') continue;
      const order = runOrder.get(res.runId) ?? -1;
      const ts = res.executedAt || res.updatedAt || '';
      const prev = latestResultByCase.get(res.testCaseId);
      if (!prev || order > prev.order || (order === prev.order && ts > prev.ts)) {
        latestResultByCase.set(res.testCaseId, {
          result: res.result,
          actualNote: res.actualNote,
          order,
          ts,
        });
      }
    }

    const activeCases = source.testCases.filter((tc) => tc.status !== 'Deprecated');
    const passedCases = activeCases.filter((tc) => latestResultByCase.get(tc.id)?.result === 'pass');
    const failedCases = activeCases.filter((tc) => latestResultByCase.get(tc.id)?.result === 'fail');
    const blockedCases = activeCases.filter(
      (tc) => latestResultByCase.get(tc.id)?.result === 'blocked',
    );
    const unexecutedCases = activeCases.filter((tc) => !latestResultByCase.has(tc.id));

    const casesToClone =
      input.mode === 'failed_blocked_only'
        ? [...failedCases, ...blockedCases, ...unexecutedCases]
        : activeCases;
    const clonedCaseIds = new Set(casesToClone.map((tc) => tc.id));

    const closedBugStatuses = new Set(['Closed', 'Rejected', 'Duplicate']);
    const bugsToClone = input.carryOverUnclosedBugs
      ? source.bugs.filter((b) => !closedBugStatuses.has(b.status))
      : [];

    const todayStr = new Date().toISOString().slice(0, 10);
    const sourceBuildLabel = source.project.buildVersion
      ? `Build ${source.project.buildVersion}`
      : 'previous build';

    const baselineLines: string[] = [
      `--- Cloned from "${source.project.title}" (${sourceBuildLabel}) on ${todayStr} ---`,
      input.mode === 'failed_blocked_only'
        ? `Mode: Retest Carry-Over (Cloned ${failedCases.length} Failed, ${blockedCases.length} Blocked, ${unexecutedCases.length} Unexecuted test case(s); ${bugsToClone.length} unclosed bug(s) carried over).`
        : `Mode: Full Regression (Cloned all ${casesToClone.length} active test case(s) with fresh runs; previously ${failedCases.length} Failed, ${blockedCases.length} Blocked, ${passedCases.length} Passed; ${bugsToClone.length} unclosed bug(s) carried over).`,
    ];

    if (input.mode === 'failed_blocked_only' && passedCases.length > 0) {
      baselineLines.push(
        `Previously Passed Baseline (${passedCases.length} test case(s) — kept here as reference notes so your active suite stays focused on retests & new features):`,
      );
      for (const tc of passedCases) {
        baselineLines.push(`• ${tc.id} [${tc.testGroup}] — ${tc.title} (Passed in ${sourceBuildLabel})`);
      }
    } else if (input.mode === 'all_active' && (failedCases.length > 0 || blockedCases.length > 0)) {
      const priorityIds = [...failedCases, ...blockedCases].map((tc) => tc.id).join(', ');
      baselineLines.push(`Priority Retest Focus from ${sourceBuildLabel}: ${priorityIds}`);
    }

    const carryOverNoteBlock = baselineLines.join('\n');
    const mergedScopeNotes = [source.intake.scopeAgreementNotes.trim(), carryOverNoteBlock]
      .filter(Boolean)
      .join('\n\n');

    const passedSkippedNote =
      input.mode === 'failed_blocked_only' && passedCases.length > 0
        ? [
            source.intake.knownBugsOrSkipped.trim(),
            `Baseline Passed (${sourceBuildLabel}): ${passedCases.length} test case(s) passed previously (${passedCases.map((c) => c.id).join(', ')}); summarized in Scope Agreement Notes.`,
          ]
            .filter(Boolean)
            .join('\n')
        : source.intake.knownBugsOrSkipped;

    // Create fresh independent project folder & SQLite DB
    const id = makeUuid();
    const baseSlug = slugifyName(title);
    const registry = this.readRegistry();
    const usedSlugs = new Set(registry.map((e) => e.slug));
    let slug = baseSlug;
    let suffix = 2;
    while (usedSlugs.has(slug) || fs.existsSync(path.join(this.layout.projectsDir, slug))) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const now = nowIso();
    const folders = ensureProjectFolders(this.layout.projectsDir, slug);
    const db = await SqliteDatabase.open(folders.dbPath, this.vault);
    runMigrations(db);

    const maxNumericId = (ids: string[]): number => {
      let max = 0;
      for (const rawId of ids) {
        const m = rawId.match(/-(\d+)$/);
        if (m) {
          const n = Number(m[1]);
          if (Number.isFinite(n) && n > max) max = n;
        }
      }
      return max;
    };

    const reqMaxSeq = maxNumericId(source.requirements.map((r) => r.id));
    const tcMaxSeq = maxNumericId(source.testCases.map((tc) => tc.id));
    const bugMaxSeq = maxNumericId(source.bugs.map((b) => b.id));

    const moduleIdMap = new Map<string, string>();
    const roleIdMap = new Map<string, string>();

    db.transaction(() => {
      db.run(
        `INSERT INTO project_meta (
          id, slug, title, purpose, environment, url, build_version, start_date, end_date, target_date, status, groups_in_scope, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          slug,
          title,
          source.project.purpose,
          environment,
          input.url !== undefined ? input.url.trim() : source.project.url,
          input.buildVersion !== undefined ? input.buildVersion.trim() : source.project.buildVersion,
          startDate,
          endDate,
          endDate,
          'Active',
          JSON.stringify(source.project.groupsInScope),
          now,
          now,
        ],
      );

      db.run(
        `INSERT INTO project_intake (
          project_id, system_readiness, integrations_summary, reports_dashboards_summary, deliverables_json,
          supported_browsers_devices, non_functional_scope, known_bugs_or_skipped, build_delivery_process,
          exit_criteria, developer_contact_sla, defense_or_submission_date, scope_agreement_notes, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          source.intake.systemReadiness,
          source.intake.integrationsSummary,
          source.intake.reportsDashboardsSummary,
          JSON.stringify(source.intake.deliverables),
          source.intake.supportedBrowsersDevices,
          source.intake.nonFunctionalScope,
          passedSkippedNote,
          source.intake.buildDeliveryProcess,
          source.intake.exitCriteria,
          source.intake.developerContactSla,
          '',
          mergedScopeNotes,
          now,
        ],
      );

      for (const doc of source.documents) {
        db.run(
          'INSERT INTO document_items (id, name, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [makeUuid(), doc.name, doc.status, doc.notes, now, now],
        );
      }

      for (const mod of source.modules) {
        const newModId = makeUuid();
        moduleIdMap.set(mod.id, newModId);
        db.run(
          'INSERT INTO modules (id, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [newModId, mod.name, mod.description, mod.sortOrder, now, now],
        );
      }

      for (const role of source.roles) {
        const newRoleId = makeUuid();
        roleIdMap.set(role.id, newRoleId);
        db.run(
          'INSERT INTO roles (id, name, test_account_status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [newRoleId, role.name, role.testAccountStatus, role.notes, now, now],
        );
      }

      for (const acc of source.accessItems) {
        db.run(
          'INSERT INTO access_items (id, role_id, description, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            makeUuid(),
            acc.roleId ? (roleIdMap.get(acc.roleId) ?? null) : null,
            acc.description,
            acc.status,
            acc.notes,
            now,
            now,
          ],
        );
      }

      for (const req of source.requirements) {
        db.run(
          `INSERT INTO requirements (
            id, module_id, title, description, acceptance_criteria, clarity_flag, open_questions, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            req.id,
            req.moduleId ? (moduleIdMap.get(req.moduleId) ?? null) : null,
            req.title,
            req.description,
            req.acceptanceCriteria,
            req.clarityFlag,
            req.openQuestions,
            now,
            now,
          ],
        );
      }

      for (const tc of casesToClone) {
        db.run(
          `INSERT INTO test_cases (
            id, title, requirement_id, module_id, role_id, test_group, preconditions, steps, expected_result, priority, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            tc.id,
            tc.title,
            tc.requirementId,
            tc.moduleId ? (moduleIdMap.get(tc.moduleId) ?? null) : null,
            tc.roleId ? (roleIdMap.get(tc.roleId) ?? null) : null,
            tc.testGroup,
            tc.preconditions,
            tc.steps,
            tc.expectedResult,
            tc.priority,
            tc.status,
            now,
            now,
          ],
        );
      }

      for (const bug of bugsToClone) {
        const envBuild = bug.environmentBuild
          ? bug.environmentBuild
          : `Carried over from ${sourceBuildLabel}`;
        db.run(
          `INSERT INTO bugs (
            id, title, test_case_id, test_run_id, requirement_id, module_id, test_group, environment_build,
            steps_to_reproduce, expected_result, actual_result, severity, priority, status, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            bug.id,
            bug.title,
            bug.testCaseId && clonedCaseIds.has(bug.testCaseId) ? bug.testCaseId : null,
            null,
            bug.requirementId,
            bug.moduleId ? (moduleIdMap.get(bug.moduleId) ?? null) : null,
            bug.testGroup,
            envBuild,
            bug.stepsToReproduce,
            bug.expectedResult,
            bug.actualResult,
            bug.severity,
            bug.priority,
            bug.status,
            now,
            now,
          ],
        );
      }

      // Seed ID counters beyond all source IDs so newly added test cases/reqs/bugs never collide with prior baseline IDs
      if (reqMaxSeq > 0) {
        db.run('INSERT OR REPLACE INTO id_counters (entity_type, last_seq) VALUES (?, ?)', [
          'REQ',
          reqMaxSeq,
        ]);
      }
      if (tcMaxSeq > 0) {
        db.run('INSERT OR REPLACE INTO id_counters (entity_type, last_seq) VALUES (?, ?)', [
          'TC',
          tcMaxSeq,
        ]);
      }
      if (bugMaxSeq > 0) {
        db.run('INSERT OR REPLACE INTO id_counters (entity_type, last_seq) VALUES (?, ?)', [
          'BUG',
          bugMaxSeq,
        ]);
      }
    });

    this.openDbs.set(id, db);
    registry.push({ id, slug, title, createdAt: now, updatedAt: now });
    this.writeRegistry(registry);

    let sourceArchived = false;
    if (input.archiveSourceProject && source.project.status !== 'Archived') {
      await this.archiveProject(input.sourceProjectId);
      sourceArchived = true;
    }

    this.appState.activeProjectId = id;
    this.persistAppState();

    const row = db.get<Record<string, unknown>>('SELECT * FROM project_meta WHERE id = ?', [id])!;
    return {
      project: this.mapProjectMeta(row, folders.root),
      summary: {
        modulesCloned: source.modules.length,
        rolesCloned: source.roles.length,
        requirementsCloned: source.requirements.length,
        testCasesCloned: casesToClone.length,
        passedSummarizedCount: input.mode === 'failed_blocked_only' ? passedCases.length : 0,
        bugsCarriedOver: bugsToClone.length,
        sourceArchived,
      },
    };
  }

  async updateProject(input: UpdateProjectInput): Promise<ProjectSummary> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(input.id);
    const current = db.get<Record<string, unknown>>('SELECT * FROM project_meta WHERE id = ?', [
      input.id,
    ]);
    if (!current) {
      throw new Error('Project metadata not found.');
    }

    const title =
      input.title !== undefined ? requireNonEmpty(input.title, 'Project title') : String(current.title);
    const environment =
      input.environment !== undefined
        ? assertOneOf(input.environment, PROJECT_ENVIRONMENTS, 'Deployed', 'Environment')
        : String(current.environment);
    const status =
      input.status !== undefined
        ? assertOneOf(input.status, PROJECT_STATUSES, 'Active', 'Status')
        : String(current.status);
    const groupsJson =
      input.groupsInScope !== undefined
        ? JSON.stringify(input.groupsInScope.map((g) => assertTestGroup(g)))
        : String(current.groups_in_scope);
    const nextStartDate =
      input.startDate !== undefined ? input.startDate.trim() : String(current.start_date ?? '');
    const nextEndDate =
      input.endDate !== undefined
        ? input.endDate.trim()
        : input.targetDate !== undefined
          ? input.targetDate.trim()
          : String(current.end_date ?? current.target_date ?? '');
    if (nextStartDate && nextEndDate && nextEndDate < nextStartDate) {
      throw new Error('Testing End Date cannot be earlier than Testing Start Date.');
    }
    const now = nowIso();

    db.run(
      `UPDATE project_meta
       SET title = ?, purpose = ?, environment = ?, url = ?, build_version = ?, start_date = ?, end_date = ?, target_date = ?, status = ?, groups_in_scope = ?, updated_at = ?
       WHERE id = ?`,
      [
        title,
        input.purpose !== undefined ? input.purpose.trim() : String(current.purpose ?? ''),
        environment,
        input.url !== undefined ? input.url.trim() : String(current.url ?? ''),
        input.buildVersion !== undefined ? input.buildVersion.trim() : String(current.build_version ?? ''),
        nextStartDate,
        nextEndDate,
        nextEndDate,
        status,
        groupsJson,
        now,
        input.id,
      ],
    );

    const registry = this.readRegistry().map((e) =>
      e.id === input.id ? { ...e, title, updatedAt: now } : e,
    );
    this.writeRegistry(registry);

    const updated = db.get<Record<string, unknown>>('SELECT * FROM project_meta WHERE id = ?', [
      input.id,
    ])!;
    const summary = this.mapProjectMeta(updated, folderPath);

    // Auto-sync a Completed Project Achievement whenever a project transitions to Completed
    if (status === 'Completed' && String(current.status) !== 'Completed') {
      try {
        await this.syncCompletedProjectAchievement(input.id);
      } catch {
        // Non-blocking: project status update still succeeds
      }
    }

    return summary;
  }

  async archiveProject(projectId: string): Promise<ProjectSummary> {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    const { db } = await this.getProjectDb(projectId);
    const current = db.get<Record<string, unknown>>('SELECT status FROM project_meta WHERE id = ?', [
      projectId,
    ]);
    const currentStatus = (String(current?.status ?? 'Active') as ProjectStatus);
    if (currentStatus !== 'Archived') {
      const registry = this.readRegistry().map((e) =>
        e.id === projectId ? { ...e, previousStatus: currentStatus } : e,
      );
      this.writeRegistry(registry);
    } else {
      void entry;
    }
    const result = await this.updateProject({ id: projectId, status: 'Archived' });
    this.evictProjectDb(projectId);
    return result;
  }

  async unarchiveProject(projectId: string): Promise<ProjectSummary> {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    const targetStatus: ProjectStatus =
      entry.previousStatus && entry.previousStatus !== 'Archived'
        ? entry.previousStatus
        : 'Active';
    const registry = this.readRegistry().map((e) =>
      e.id === projectId ? { ...e, previousStatus: null } : e,
    );
    this.writeRegistry(registry);
    return this.updateProject({ id: projectId, status: targetStatus });
  }

  async deleteProject(projectId: string, deletedAtOverride?: string): Promise<void> {
    this.assertUnlocked();
    this.getRegistryEntry(projectId);
    const deletedAt = deletedAtOverride ?? nowIso();

    const updated = this.readRegistry().map((e) =>
      e.id === projectId ? { ...e, deletedAt, updatedAt: deletedAt } : e,
    );
    this.writeRegistry(updated);

    this.evictProjectDb(projectId);
    if (this.appState.activeProjectId === projectId) {
      const nextActive = updated.find((e) => !e.deletedAt);
      this.appState.activeProjectId = nextActive?.id ?? null;
      this.persistAppState();
    }
  }

  async restoreProject(projectId: string): Promise<ProjectSummary> {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    const now = nowIso();
    const updated = this.readRegistry().map((e) =>
      e.id === projectId ? { ...e, deletedAt: null, updatedAt: now } : e,
    );
    this.writeRegistry(updated);

    const { db, folderPath } = await this.getProjectDb(projectId);
    const row = db.get<Record<string, unknown>>('SELECT * FROM project_meta LIMIT 1');
    if (!row) {
      throw new Error(`Project metadata missing for ${entry.title}`);
    }
    return this.mapProjectMeta(row, folderPath, null);
  }

  async purgeProject(projectId: string): Promise<void> {
    this.assertUnlocked();
    const entry = this.getRegistryEntry(projectId);
    const db = this.openDbs.get(projectId);
    if (db) {
      db.close();
      this.openDbs.delete(projectId);
    }

    const folderPath = path.join(this.layout.projectsDir, entry.slug);
    if (fs.existsSync(folderPath)) {
      fs.rmSync(folderPath, { recursive: true, force: true });
    }

    const remaining = this.readRegistry().filter((e) => e.id !== projectId);
    this.writeRegistry(remaining);

    this.evictProjectDb(projectId);
    if (this.appState.activeProjectId === projectId) {
      const nextActive = remaining.find((e) => !e.deletedAt);
      this.appState.activeProjectId = nextActive?.id ?? null;
      this.persistAppState();
    }
  }

  async loadWorkspace(projectId: string): Promise<ProjectWorkspaceData> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const metaRow = db.get<Record<string, unknown>>('SELECT * FROM project_meta LIMIT 1');
    if (!metaRow) {
      throw new Error('Project database is missing metadata.');
    }

    const modules = db
      .all<Record<string, unknown>>(
        'SELECT * FROM modules WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC',
      )
      .map(this.mapModule);

    const roles = db
      .all<Record<string, unknown>>('SELECT * FROM roles WHERE deleted_at IS NULL ORDER BY name ASC')
      .map(this.mapRole);

    const accessItems = db
      .all<Record<string, unknown>>(
        'SELECT * FROM access_items WHERE deleted_at IS NULL ORDER BY created_at ASC',
      )
      .map(this.mapAccessItem);

    const requirements = db
      .all<Record<string, unknown>>(
        'SELECT * FROM requirements WHERE deleted_at IS NULL ORDER BY created_at ASC',
      )
      .map(this.mapRequirement);

    const testCases = db
      .all<Record<string, unknown>>(
        'SELECT * FROM test_cases WHERE deleted_at IS NULL ORDER BY created_at ASC',
      )
      .map(this.mapTestCase);

    const testRuns = db
      .all<Record<string, unknown>>(
        'SELECT * FROM test_runs WHERE deleted_at IS NULL ORDER BY run_date DESC, created_at DESC',
      )
      .map(this.mapTestRun);

    const testResults = db
      .all<Record<string, unknown>>('SELECT * FROM test_results ORDER BY updated_at DESC')
      .map(this.mapTestResult);

    const bugs = db
      .all<Record<string, unknown>>(
        'SELECT * FROM bugs WHERE deleted_at IS NULL ORDER BY created_at DESC',
      )
      .map(this.mapBug);

    const evidence = db
      .all<Record<string, unknown>>(
        'SELECT * FROM evidence WHERE deleted_at IS NULL ORDER BY created_at DESC',
      )
      .map(this.mapEvidence);

    const dailyLogs = db
      .all<Record<string, unknown>>(
        'SELECT * FROM daily_logs WHERE deleted_at IS NULL ORDER BY log_date DESC, created_at DESC',
      )
      .map(this.mapDailyLog);

    const achievements = db
      .all<Record<string, unknown>>(
        'SELECT * FROM achievements WHERE deleted_at IS NULL ORDER BY achievement_date DESC, created_at DESC',
      )
      .map(this.mapAchievement);

    const kaizenIdeas = db
      .all<Record<string, unknown>>(
        'SELECT * FROM kaizen_ideas WHERE deleted_at IS NULL ORDER BY idea_date DESC, created_at DESC',
      )
      .map(this.mapKaizenIdea);

    const weeklyReviews = db
      .all<Record<string, unknown>>(
        'SELECT * FROM weekly_reviews ORDER BY week_start DESC, created_at DESC',
      )
      .map(this.mapWeeklyReview);

    const intake = this.ensureAndGetIntake(db, projectId);

    const documents = db
      .all<Record<string, unknown>>(
        'SELECT * FROM document_items WHERE deleted_at IS NULL ORDER BY created_at ASC',
      )
      .map(this.mapDocumentItem);

    const milestones = db
      .all<Record<string, unknown>>(
        'SELECT * FROM milestones WHERE deleted_at IS NULL ORDER BY target_date ASC, created_at ASC',
      )
      .map(this.mapMilestone);

    const lessonsLearned = db
      .all<Record<string, unknown>>(
        'SELECT * FROM lessons_learned WHERE deleted_at IS NULL ORDER BY lesson_date DESC, created_at DESC',
      )
      .map(this.mapLessonLearned);

    const trash = this.collectTrashItems(db);

    return {
      project: this.mapProjectMeta(metaRow, folderPath),
      modules,
      roles,
      accessItems,
      requirements,
      testCases,
      testRuns,
      testResults,
      bugs,
      evidence,
      dailyLogs,
      achievements,
      kaizenIdeas,
      weeklyReviews,
      intake,
      documents,
      milestones,
      lessonsLearned,
      trash,
    };
  }

  private collectTrashItems(db: SqliteDatabase, nowMs = Date.now()): TrashItem[] {
    const items: TrashItem[] = [];
    const pushRows = (
      entityType: DeletableEntityType,
      table: string,
      titleCol: string,
      subtitleFn: (r: Record<string, unknown>) => string,
    ) => {
      const rows = db.all<Record<string, unknown>>(
        `SELECT * FROM ${table} WHERE deleted_at IS NOT NULL`,
      );
      for (const r of rows) {
        const deletedAt = String(r.deleted_at);
        const retention = computeBinRetention(deletedAt, nowMs);
        items.push({
          entityType,
          id: String(r.id),
          title: String(r[titleCol]),
          subtitle: subtitleFn(r),
          deletedAt,
          ...retention,
        });
      }
    };

    pushRows('module', 'modules', 'name', () => 'Module');
    pushRows('role', 'roles', 'name', () => 'Role');
    pushRows('access_item', 'access_items', 'description', (r) => `Access Item (${String(r.status)})`);
    pushRows('requirement', 'requirements', 'title', (r) => `${String(r.id)} · Requirement`);
    pushRows('test_case', 'test_cases', 'title', (r) => `${String(r.id)} · ${String(r.test_group)}`);
    pushRows('test_run', 'test_runs', 'title', (r) => `${String(r.id)} · Build ${String(r.build_version || 'N/A')}`);
    pushRows('bug', 'bugs', 'title', (r) => `${String(r.id)} · ${String(r.severity)} · ${String(r.status)}`);
    pushRows('daily_log', 'daily_logs', 'log_date', (r) => `Daily Log · ${String(r.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential')}`);
    pushRows('achievement', 'achievements', 'title', (r) => `Achievement · ${String(r.achievement_date)}`);
    pushRows('kaizen_idea', 'kaizen_ideas', 'idea', (r) => `Kaizen Idea · ${String(r.status)}`);
    pushRows('document_item', 'document_items', 'name', (r) => `Document · ${String(r.status)}`);
    pushRows('milestone', 'milestones', 'name', (r) => `Milestone · ${String(r.target_date || 'No date')}`);
    pushRows('lesson_learned', 'lessons_learned', 'title', (r) => `Lesson · ${String(r.category)}`);

    return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  // --- Mappers ---
  private mapModule = (r: Record<string, unknown>): ModuleRecord => ({
    id: String(r.id),
    name: String(r.name),
    description: String(r.description ?? ''),
    sortOrder: Number(r.sort_order ?? 0),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapRole = (r: Record<string, unknown>): RoleRecord => ({
    id: String(r.id),
    name: String(r.name),
    testAccountStatus: String(r.test_account_status ?? 'Pending') as AccessStatus,
    notes: String(r.notes ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapAccessItem = (r: Record<string, unknown>): AccessItemRecord => ({
    id: String(r.id),
    roleId: r.role_id ? String(r.role_id) : null,
    description: String(r.description),
    status: String(r.status ?? 'Pending') as AccessStatus,
    notes: String(r.notes ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapRequirement = (r: Record<string, unknown>): RequirementRecord => ({
    id: String(r.id),
    moduleId: r.module_id ? String(r.module_id) : null,
    title: String(r.title),
    description: String(r.description ?? ''),
    acceptanceCriteria: String(r.acceptance_criteria ?? ''),
    clarityFlag: String(r.clarity_flag ?? 'Clear') as ClarityFlag,
    openQuestions: String(r.open_questions ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapTestCase = (r: Record<string, unknown>): TestCaseRecord => ({
    id: String(r.id),
    title: String(r.title),
    requirementId: r.requirement_id ? String(r.requirement_id) : null,
    moduleId: r.module_id ? String(r.module_id) : null,
    roleId: r.role_id ? String(r.role_id) : null,
    testGroup: String(r.test_group) as TestGroupId,
    preconditions: String(r.preconditions ?? ''),
    steps: String(r.steps ?? ''),
    expectedResult: String(r.expected_result ?? ''),
    priority: String(r.priority ?? 'Medium') as TestCasePriority,
    status: String(r.status ?? 'Draft') as TestCaseStatus,
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapTestRun = (r: Record<string, unknown>): TestRunRecord => ({
    id: String(r.id),
    title: String(r.title),
    buildVersion: String(r.build_version ?? ''),
    runDate: String(r.run_date),
    endDate: String(r.end_date ?? ''),
    runType: String(r.run_type ?? 'full') as RunType,
    notes: String(r.notes ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapTestResult = (r: Record<string, unknown>): TestResultRecord => ({
    id: String(r.id),
    runId: String(r.run_id),
    testCaseId: String(r.test_case_id),
    result: String(r.result ?? 'not_run') as TestResultStatus,
    actualNote: String(r.actual_note ?? ''),
    executedAt: r.executed_at ? String(r.executed_at) : null,
    updatedAt: String(r.updated_at),
  });

  private mapBug = (r: Record<string, unknown>): BugRecord => ({
    id: String(r.id),
    title: String(r.title),
    testCaseId: r.test_case_id ? String(r.test_case_id) : null,
    testRunId: r.test_run_id ? String(r.test_run_id) : null,
    requirementId: r.requirement_id ? String(r.requirement_id) : null,
    moduleId: r.module_id ? String(r.module_id) : null,
    testGroup: r.test_group ? (String(r.test_group) as TestGroupId) : null,
    environmentBuild: String(r.environment_build ?? ''),
    stepsToReproduce: String(r.steps_to_reproduce ?? ''),
    expectedResult: String(r.expected_result ?? ''),
    actualResult: String(r.actual_result ?? ''),
    severity: String(r.severity ?? 'Medium') as BugSeverity,
    priority: String(r.priority ?? 'P2') as BugPriority,
    status: String(r.status ?? 'New') as BugStatus,
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapEvidence = (r: Record<string, unknown>): EvidenceRecord => ({
    id: String(r.id),
    linkedType: String(r.linked_type) as EvidenceLinkType,
    linkedId: String(r.linked_id),
    originalName: String(r.original_name),
    storedRelPath: String(r.stored_rel_path),
    mimeType: String(r.mime_type ?? 'application/octet-stream'),
    sizeBytes: Number(r.size_bytes ?? 0),
    description: String(r.description ?? ''),
    portfolioSafe: Number(r.portfolio_safe ?? 0) === 1,
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
  });

  private mapDailyLog = (r: Record<string, unknown>): DailyLogRecord => {
    const parseArray = <T,>(raw: unknown): T[] => {
      try {
        const parsed = JSON.parse(String(raw || '[]'));
        return Array.isArray(parsed) ? (parsed as T[]) : [];
      } catch {
        return [];
      }
    };
    return {
      id: String(r.id),
      logDate: String(r.log_date),
      projectId: r.project_id ? String(r.project_id) : null,
      projectLabel: String(r.project_label ?? ''),
      buildVersion: String(r.build_version ?? ''),
      hours: Number(r.hours ?? 0),
      visibility: (String(r.visibility ?? 'confidential') === 'portfolio_safe'
        ? 'portfolio_safe'
        : 'confidential') as VisibilityFlag,
      summary: String(r.summary ?? ''),
      workCompleted: parseArray<WorkCompletedRow>(r.work_completed_json),
      learnings: String(r.learnings ?? ''),
      todaysKaizenAction: String(r.todays_kaizen_action ?? ''),
      todaysKaizenWhy: String(r.todays_kaizen_why ?? ''),
      questionsGaps: String(r.questions_gaps ?? ''),
      skills: parseArray<string>(r.skills_json),
      tools: parseArray<string>(r.tools_json),
      planTomorrow: String(r.plan_tomorrow ?? ''),
      deletedAt: r.deleted_at ? String(r.deleted_at) : null,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  };

  private mapAchievement = (r: Record<string, unknown>): AchievementRecord => ({
    id: String(r.id),
    scope: (String(r.scope ?? 'daily') === 'project' ? 'project' : 'daily') as AchievementScope,
    projectId: r.project_id ? String(r.project_id) : null,
    projectLabel: String(r.project_label ?? ''),
    logEntryId: r.log_entry_id ? String(r.log_entry_id) : null,
    achievementDate: String(r.achievement_date),
    title: String(r.title),
    situation: String(r.situation ?? ''),
    task: String(r.task ?? ''),
    action: String(r.action ?? ''),
    result: String(r.result ?? ''),
    metricsNote: String(r.metrics_note ?? ''),
    visibility: (String(r.visibility ?? 'confidential') === 'portfolio_safe'
      ? 'portfolio_safe'
      : 'confidential') as VisibilityFlag,
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapKaizenIdea = (r: Record<string, unknown>): KaizenIdeaRecord => ({
    id: String(r.id),
    ideaDate: String(r.idea_date),
    idea: String(r.idea),
    reason: String(r.reason ?? ''),
    status: String(r.status ?? 'Trying') as KaizenIdeaStatus,
    resultNote: String(r.result_note ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapWeeklyReview = (r: Record<string, unknown>): WeeklyReviewRecord => ({
    id: String(r.id),
    weekStart: String(r.week_start),
    weekEnd: String(r.week_end),
    visibility: (String(r.visibility ?? 'confidential') === 'portfolio_safe'
      ? 'portfolio_safe'
      : 'confidential') as VisibilityFlag,
    highlights: String(r.highlights ?? ''),
    whatWentWrong: String(r.what_went_wrong ?? ''),
    doDifferently: String(r.do_differently ?? ''),
    nextWeekChange: String(r.next_week_change ?? ''),
    feedbackReceived: String(r.feedback_received ?? ''),
    nextWeekGoals: String(r.next_week_goals ?? ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private defaultDeliverables(): IntakeDeliverables {
    return {
      functionalTesting: true,
      negativeTesting: true,
      uiUxTesting: true,
      testCasesAndResults: true,
      formalBugReports: true,
      signedEvaluation: false,
      retestingRequired: true,
    };
  }

  private ensureAndGetIntake(db: SqliteDatabase, projectId: string): IntakeRecord {
    let row = db.get<Record<string, unknown>>('SELECT * FROM project_intake WHERE project_id = ?', [
      projectId,
    ]);
    if (!row) {
      const now = nowIso();
      db.run('INSERT INTO project_intake (project_id, deliverables_json, updated_at) VALUES (?, ?, ?)', [
        projectId,
        JSON.stringify(this.defaultDeliverables()),
        now,
      ]);
      row = db.get<Record<string, unknown>>('SELECT * FROM project_intake WHERE project_id = ?', [
        projectId,
      ])!;
    }
    let parsedDeliv: Partial<IntakeDeliverables> = {};
    try {
      parsedDeliv = JSON.parse(String(row.deliverables_json || '{}')) as Partial<IntakeDeliverables>;
    } catch {
      parsedDeliv = {};
    }
    return {
      projectId: String(row.project_id),
      systemReadiness: String(row.system_readiness ?? ''),
      integrationsSummary: String(row.integrations_summary ?? ''),
      reportsDashboardsSummary: String(row.reports_dashboards_summary ?? ''),
      deliverables: { ...this.defaultDeliverables(), ...parsedDeliv },
      supportedBrowsersDevices: String(row.supported_browsers_devices ?? ''),
      nonFunctionalScope: String(row.non_functional_scope ?? ''),
      knownBugsOrSkipped: String(row.known_bugs_or_skipped ?? ''),
      buildDeliveryProcess: String(row.build_delivery_process ?? ''),
      exitCriteria: String(row.exit_criteria ?? ''),
      developerContactSla: String(row.developer_contact_sla ?? ''),
      defenseOrSubmissionDate: String(row.defense_or_submission_date ?? ''),
      scopeAgreementNotes: String(row.scope_agreement_notes ?? ''),
      updatedAt: String(row.updated_at),
    };
  }

  private mapDocumentItem = (r: Record<string, unknown>): DocumentItemRecord => ({
    id: String(r.id),
    name: String(r.name),
    status: String(r.status ?? 'Missing') as DocumentStatus,
    notes: String(r.notes ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapMilestone = (r: Record<string, unknown>): MilestoneRecord => ({
    id: String(r.id),
    name: String(r.name),
    targetDate: String(r.target_date ?? ''),
    status: String(r.status ?? 'Upcoming') as MilestoneStatus,
    notes: String(r.notes ?? ''),
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  private mapLessonLearned = (r: Record<string, unknown>): LessonLearnedRecord => ({
    id: String(r.id),
    lessonDate: String(r.lesson_date),
    category: String(r.category ?? 'Testing Technique') as LessonCategory,
    title: String(r.title),
    whatHappened: String(r.what_happened ?? ''),
    takeaway: String(r.takeaway ?? ''),
    actionToStandardize: String(r.action_to_standardize ?? ''),
    visibility: (String(r.visibility ?? 'portfolio_safe') === 'portfolio_safe'
      ? 'portfolio_safe'
      : 'confidential') as VisibilityFlag,
    deletedAt: r.deleted_at ? String(r.deleted_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  });

  // --- Modules ---
  async createModule(projectId: string, input: CreateModuleInput): Promise<ModuleRecord> {
    this.assertUnlocked();
    const name = requireNonEmpty(input.name, 'Module name');
    const { db } = await this.getProjectDb(projectId);
    const id = makeUuid();
    const now = nowIso();
    const countRow = db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM modules');
    const sortOrder = Number(countRow?.cnt ?? 0);

    db.run(
      'INSERT INTO modules (id, name, description, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, name, (input.description ?? '').trim(), sortOrder, now, now],
    );
    return this.mapModule(db.get('SELECT * FROM modules WHERE id = ?', [id])!);
  }

  async updateModule(projectId: string, input: UpdateModuleInput): Promise<ModuleRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM modules WHERE id = ?', [input.id]);
    if (!existing) throw new Error('Module not found.');

    const name = input.name !== undefined ? requireNonEmpty(input.name, 'Module name') : String(existing.name);
    const description =
      input.description !== undefined ? input.description.trim() : String(existing.description ?? '');
    const now = nowIso();

    db.run('UPDATE modules SET name = ?, description = ?, updated_at = ? WHERE id = ?', [
      name,
      description,
      now,
      input.id,
    ]);
    return this.mapModule(db.get('SELECT * FROM modules WHERE id = ?', [input.id])!);
  }

  // --- Roles & Access Items ---
  async createRole(
    projectId: string,
    input: CreateRoleInput,
  ): Promise<{ role: RoleRecord; accessItem: AccessItemRecord }> {
    this.assertUnlocked();
    const name = requireNonEmpty(input.name, 'Role name');
    const status = assertOneOf(input.testAccountStatus, ACCESS_STATUSES, 'Pending', 'Account status');
    const { db } = await this.getProjectDb(projectId);
    const roleId = makeUuid();
    const accessId = makeUuid();
    const now = nowIso();

    db.transaction(() => {
      db.run(
        'INSERT INTO roles (id, name, test_account_status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [roleId, name, status, (input.notes ?? '').trim(), now, now],
      );
      // Section 10.3: + Add Role creates both the role for tagging and an access checklist item
      db.run(
        'INSERT INTO access_items (id, role_id, description, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [accessId, roleId, `Test account for ${name} role`, status, '', now, now],
      );
    });

    return {
      role: this.mapRole(db.get('SELECT * FROM roles WHERE id = ?', [roleId])!),
      accessItem: this.mapAccessItem(db.get('SELECT * FROM access_items WHERE id = ?', [accessId])!),
    };
  }

  async updateRole(projectId: string, input: UpdateRoleInput): Promise<RoleRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM roles WHERE id = ?', [input.id]);
    if (!existing) throw new Error('Role not found.');

    const name = input.name !== undefined ? requireNonEmpty(input.name, 'Role name') : String(existing.name);
    const status =
      input.testAccountStatus !== undefined
        ? assertOneOf(input.testAccountStatus, ACCESS_STATUSES, 'Pending', 'Account status')
        : (String(existing.test_account_status) as AccessStatus);
    const notes = input.notes !== undefined ? input.notes.trim() : String(existing.notes ?? '');
    const now = nowIso();

    db.transaction(() => {
      db.run('UPDATE roles SET name = ?, test_account_status = ?, notes = ?, updated_at = ? WHERE id = ?', [
        name,
        status,
        notes,
        now,
        input.id,
      ]);
      if (input.testAccountStatus !== undefined) {
        db.run('UPDATE access_items SET status = ?, updated_at = ? WHERE role_id = ? AND deleted_at IS NULL', [
          status,
          now,
          input.id,
        ]);
      }
    });

    return this.mapRole(db.get('SELECT * FROM roles WHERE id = ?', [input.id])!);
  }

  async createAccessItem(projectId: string, input: CreateAccessItemInput): Promise<AccessItemRecord> {
    this.assertUnlocked();
    const description = requireNonEmpty(input.description, 'Access item description');
    const status = assertOneOf(input.status, ACCESS_STATUSES, 'Pending', 'Status');
    const { db } = await this.getProjectDb(projectId);
    const id = makeUuid();
    const now = nowIso();

    db.run(
      'INSERT INTO access_items (id, role_id, description, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, input.roleId ?? null, description, status, (input.notes ?? '').trim(), now, now],
    );
    return this.mapAccessItem(db.get('SELECT * FROM access_items WHERE id = ?', [id])!);
  }

  async updateAccessItem(projectId: string, input: UpdateAccessItemInput): Promise<AccessItemRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM access_items WHERE id = ?', [
      input.id,
    ]);
    if (!existing) throw new Error('Access item not found.');

    const description =
      input.description !== undefined
        ? requireNonEmpty(input.description, 'Access item description')
        : String(existing.description);
    const status =
      input.status !== undefined
        ? assertOneOf(input.status, ACCESS_STATUSES, 'Pending', 'Status')
        : (String(existing.status) as AccessStatus);
    const notes = input.notes !== undefined ? input.notes.trim() : String(existing.notes ?? '');
    const now = nowIso();

    db.transaction(() => {
      db.run('UPDATE access_items SET description = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?', [
        description,
        status,
        notes,
        now,
        input.id,
      ]);
      if (existing.role_id && input.status !== undefined) {
        db.run('UPDATE roles SET test_account_status = ?, updated_at = ? WHERE id = ?', [
          status,
          now,
          String(existing.role_id),
        ]);
      }
    });

    return this.mapAccessItem(db.get('SELECT * FROM access_items WHERE id = ?', [input.id])!);
  }

  // --- Requirements ---
  async createRequirement(projectId: string, input: CreateRequirementInput): Promise<RequirementRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Requirement title');
    const clarityFlag = assertOneOf(input.clarityFlag, CLARITY_FLAGS, 'Clear', 'Clarity flag');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const id = db.transaction(() => {
      const reqId = this.nextFormattedId(db, 'REQ');
      db.run(
        `INSERT INTO requirements (
          id, module_id, title, description, acceptance_criteria, clarity_flag, open_questions, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          reqId,
          input.moduleId ?? null,
          title,
          (input.description ?? '').trim(),
          (input.acceptanceCriteria ?? '').trim(),
          clarityFlag,
          (input.openQuestions ?? '').trim(),
          now,
          now,
        ],
      );
      return reqId;
    });

    return this.mapRequirement(db.get('SELECT * FROM requirements WHERE id = ?', [id])!);
  }

  async updateRequirement(projectId: string, input: UpdateRequirementInput): Promise<RequirementRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM requirements WHERE id = ?', [
      input.id,
    ]);
    if (!existing) throw new Error('Requirement not found.');

    const title =
      input.title !== undefined ? requireNonEmpty(input.title, 'Requirement title') : String(existing.title);
    const clarityFlag =
      input.clarityFlag !== undefined
        ? assertOneOf(input.clarityFlag, CLARITY_FLAGS, 'Clear', 'Clarity flag')
        : (String(existing.clarity_flag) as ClarityFlag);
    const now = nowIso();

    db.run(
      `UPDATE requirements
       SET module_id = ?, title = ?, description = ?, acceptance_criteria = ?, clarity_flag = ?, open_questions = ?, updated_at = ?
       WHERE id = ?`,
      [
        input.moduleId !== undefined ? input.moduleId : (existing.module_id as string | null),
        title,
        input.description !== undefined ? input.description.trim() : String(existing.description ?? ''),
        input.acceptanceCriteria !== undefined
          ? input.acceptanceCriteria.trim()
          : String(existing.acceptance_criteria ?? ''),
        clarityFlag,
        input.openQuestions !== undefined ? input.openQuestions.trim() : String(existing.open_questions ?? ''),
        now,
        input.id,
      ],
    );

    return this.mapRequirement(db.get('SELECT * FROM requirements WHERE id = ?', [input.id])!);
  }

  // --- Test Cases ---
  async createTestCase(projectId: string, input: CreateTestCaseInput): Promise<TestCaseRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Test case title');
    const testGroup = assertTestGroup(input.testGroup);
    const priority = assertOneOf(input.priority, TEST_CASE_PRIORITIES, 'Medium', 'Priority');
    const status = assertOneOf(input.status, TEST_CASE_STATUSES, 'Draft', 'Status');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const id = db.transaction(() => {
      const tcId = this.nextFormattedId(db, 'TC');
      db.run(
        `INSERT INTO test_cases (
          id, title, requirement_id, module_id, role_id, test_group, preconditions, steps, expected_result, priority, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tcId,
          title,
          input.requirementId ?? null,
          input.moduleId ?? null,
          input.roleId ?? null,
          testGroup,
          (input.preconditions ?? '').trim(),
          (input.steps ?? '').trim(),
          (input.expectedResult ?? '').trim(),
          priority,
          status,
          now,
          now,
        ],
      );
      return tcId;
    });

    return this.mapTestCase(db.get('SELECT * FROM test_cases WHERE id = ?', [id])!);
  }

  async updateTestCase(projectId: string, input: UpdateTestCaseInput): Promise<TestCaseRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM test_cases WHERE id = ?', [
      input.id,
    ]);
    if (!existing) throw new Error('Test case not found.');

    const title =
      input.title !== undefined ? requireNonEmpty(input.title, 'Test case title') : String(existing.title);
    const testGroup =
      input.testGroup !== undefined ? assertTestGroup(input.testGroup) : (String(existing.test_group) as TestGroupId);
    const priority =
      input.priority !== undefined
        ? assertOneOf(input.priority, TEST_CASE_PRIORITIES, 'Medium', 'Priority')
        : (String(existing.priority) as TestCasePriority);
    const status =
      input.status !== undefined
        ? assertOneOf(input.status, TEST_CASE_STATUSES, 'Draft', 'Status')
        : (String(existing.status) as TestCaseStatus);
    const now = nowIso();

    db.run(
      `UPDATE test_cases
       SET title = ?, requirement_id = ?, module_id = ?, role_id = ?, test_group = ?, preconditions = ?, steps = ?, expected_result = ?, priority = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      [
        title,
        input.requirementId !== undefined ? input.requirementId : (existing.requirement_id as string | null),
        input.moduleId !== undefined ? input.moduleId : (existing.module_id as string | null),
        input.roleId !== undefined ? input.roleId : (existing.role_id as string | null),
        testGroup,
        input.preconditions !== undefined ? input.preconditions.trim() : String(existing.preconditions ?? ''),
        input.steps !== undefined ? input.steps.trim() : String(existing.steps ?? ''),
        input.expectedResult !== undefined
          ? input.expectedResult.trim()
          : String(existing.expected_result ?? ''),
        priority,
        status,
        now,
        input.id,
      ],
    );

    return this.mapTestCase(db.get('SELECT * FROM test_cases WHERE id = ?', [input.id])!);
  }

  async duplicateTestCase(projectId: string, testCaseId: string): Promise<TestCaseRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM test_cases WHERE id = ?', [
      testCaseId,
    ]);
    if (!existing) throw new Error('Test case not found.');

    return this.createTestCase(projectId, {
      title: `${String(existing.title)} (Copy)`,
      requirementId: existing.requirement_id ? String(existing.requirement_id) : null,
      moduleId: existing.module_id ? String(existing.module_id) : null,
      roleId: existing.role_id ? String(existing.role_id) : null,
      testGroup: String(existing.test_group) as TestGroupId,
      preconditions: String(existing.preconditions ?? ''),
      steps: String(existing.steps ?? ''),
      expectedResult: String(existing.expected_result ?? ''),
      priority: String(existing.priority) as TestCasePriority,
      status: 'Draft',
    });
  }

  // --- Test Runs & Results ---
  async createTestRun(projectId: string, input: CreateTestRunInput): Promise<TestRunRecord> {
    this.assertUnlocked();
    const runType = assertOneOf(input.runType, RUN_TYPES, 'full', 'Run type');
    const buildVersion = (input.buildVersion ?? '').trim();
    const runDate = (input.runDate ?? '').trim() || new Date().toISOString().slice(0, 10);
    const endDate = (input.endDate ?? '').trim();
    if (endDate && endDate < runDate) {
      throw new Error('Test Run End Date cannot be earlier than Start Date.');
    }
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const id = db.transaction(() => {
      const runId = this.nextFormattedId(db, 'RUN');
      const title =
        (input.title ?? '').trim() ||
        `${runType.charAt(0).toUpperCase() + runType.slice(1)} Run — ${buildVersion || runDate}`;

      db.run(
        `INSERT INTO test_runs (id, title, build_version, run_date, end_date, run_type, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [runId, title, buildVersion, runDate, endDate, runType, (input.notes ?? '').trim(), now, now],
      );

      const uniqueCaseIds = Array.from(new Set(input.testCaseIds ?? []));
      for (const caseId of uniqueCaseIds) {
        const exists = db.get<{ id: string }>(
          'SELECT id FROM test_cases WHERE id = ? AND deleted_at IS NULL',
          [caseId],
        );
        if (exists) {
          db.run(
            `INSERT INTO test_results (id, run_id, test_case_id, result, actual_note, executed_at, updated_at)
             VALUES (?, ?, ?, 'not_run', '', NULL, ?)`,
            [makeUuid(), runId, caseId, now],
          );
        }
      }
      return runId;
    });

    return this.mapTestRun(db.get('SELECT * FROM test_runs WHERE id = ?', [id])!);
  }

  async updateTestRun(projectId: string, input: UpdateTestRunInput): Promise<TestRunRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM test_runs WHERE id = ?', [input.id]);
    if (!existing) throw new Error('Test run not found.');

    const title =
      input.title !== undefined ? requireNonEmpty(input.title, 'Run title') : String(existing.title);
    const runType =
      input.runType !== undefined
        ? assertOneOf(input.runType, RUN_TYPES, 'full', 'Run type')
        : (String(existing.run_type) as RunType);
    const nextRunDate =
      input.runDate !== undefined ? input.runDate.trim() : String(existing.run_date);
    const nextEndDate =
      input.endDate !== undefined ? input.endDate.trim() : String(existing.end_date ?? '');
    if (nextEndDate && nextEndDate < nextRunDate) {
      throw new Error('Test Run End Date cannot be earlier than Start Date.');
    }
    const now = nowIso();

    db.run(
      'UPDATE test_runs SET title = ?, build_version = ?, run_date = ?, end_date = ?, run_type = ?, notes = ?, updated_at = ? WHERE id = ?',
      [
        title,
        input.buildVersion !== undefined ? input.buildVersion.trim() : String(existing.build_version ?? ''),
        nextRunDate,
        nextEndDate,
        runType,
        input.notes !== undefined ? input.notes.trim() : String(existing.notes ?? ''),
        now,
        input.id,
      ],
    );

    return this.mapTestRun(db.get('SELECT * FROM test_runs WHERE id = ?', [input.id])!);
  }

  async addCasesToRun(projectId: string, runId: string, testCaseIds: string[]): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const run = db.get('SELECT id FROM test_runs WHERE id = ? AND deleted_at IS NULL', [runId]);
    if (!run) throw new Error('Test run not found.');

    const now = nowIso();
    db.transaction(() => {
      for (const caseId of Array.from(new Set(testCaseIds))) {
        const exists = db.get('SELECT id FROM test_results WHERE run_id = ? AND test_case_id = ?', [
          runId,
          caseId,
        ]);
        if (!exists) {
          db.run(
            `INSERT INTO test_results (id, run_id, test_case_id, result, actual_note, executed_at, updated_at)
             VALUES (?, ?, ?, 'not_run', '', NULL, ?)`,
            [makeUuid(), runId, caseId, now],
          );
        }
      }
      db.run('UPDATE test_runs SET updated_at = ? WHERE id = ?', [now, runId]);
    });
  }

  async setTestResult(projectId: string, input: SetTestResultInput): Promise<TestResultRecord> {
    this.assertUnlocked();
    const resultStatus = assertOneOf(input.result, TEST_RESULTS, 'not_run', 'Test result');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const existing = db.get<Record<string, unknown>>(
      'SELECT * FROM test_results WHERE run_id = ? AND test_case_id = ?',
      [input.runId, input.testCaseId],
    );

    const executedAt = resultStatus === 'not_run' ? null : now;
    if (existing) {
      const note =
        input.actualNote !== undefined ? input.actualNote.trim() : String(existing.actual_note ?? '');
      db.transaction(() => {
        db.run(
          'UPDATE test_results SET result = ?, actual_note = ?, executed_at = ?, updated_at = ? WHERE id = ?',
          [resultStatus, note, executedAt, now, String(existing.id)],
        );
        db.run('UPDATE test_runs SET updated_at = ? WHERE id = ?', [now, input.runId]);
      });
      return this.mapTestResult(
        db.get('SELECT * FROM test_results WHERE id = ?', [String(existing.id)])!,
      );
    }

    const id = makeUuid();
    db.transaction(() => {
      db.run(
        `INSERT INTO test_results (id, run_id, test_case_id, result, actual_note, executed_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.runId, input.testCaseId, resultStatus, (input.actualNote ?? '').trim(), executedAt, now],
      );
      db.run('UPDATE test_runs SET updated_at = ? WHERE id = ?', [now, input.runId]);
    });

    return this.mapTestResult(db.get('SELECT * FROM test_results WHERE id = ?', [id])!);
  }

  // --- Bugs ---
  async createBug(projectId: string, input: CreateBugInput): Promise<BugRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Bug title');
    const severity = assertOneOf(input.severity, BUG_SEVERITIES, 'Medium', 'Severity');
    const priority = assertOneOf(input.priority, BUG_PRIORITIES, 'P2', 'Priority');
    const status = assertOneOf(input.status, BUG_STATUSES, 'New', 'Status');
    const testGroup = input.testGroup ? assertTestGroup(input.testGroup) : null;
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const id = db.transaction(() => {
      const bugId = this.nextFormattedId(db, 'BUG');
      db.run(
        `INSERT INTO bugs (
          id, title, test_case_id, test_run_id, requirement_id, module_id, test_group,
          environment_build, steps_to_reproduce, expected_result, actual_result,
          severity, priority, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          bugId,
          title,
          input.testCaseId ?? null,
          input.testRunId ?? null,
          input.requirementId ?? null,
          input.moduleId ?? null,
          testGroup,
          (input.environmentBuild ?? '').trim(),
          (input.stepsToReproduce ?? '').trim(),
          (input.expectedResult ?? '').trim(),
          (input.actualResult ?? '').trim(),
          severity,
          priority,
          status,
          now,
          now,
        ],
      );
      return bugId;
    });

    return this.mapBug(db.get('SELECT * FROM bugs WHERE id = ?', [id])!);
  }

  async updateBug(projectId: string, input: UpdateBugInput): Promise<BugRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM bugs WHERE id = ?', [input.id]);
    if (!existing) throw new Error('Bug not found.');

    const title =
      input.title !== undefined ? requireNonEmpty(input.title, 'Bug title') : String(existing.title);
    const severity =
      input.severity !== undefined
        ? assertOneOf(input.severity, BUG_SEVERITIES, 'Medium', 'Severity')
        : (String(existing.severity) as BugSeverity);
    const priority =
      input.priority !== undefined
        ? assertOneOf(input.priority, BUG_PRIORITIES, 'P2', 'Priority')
        : (String(existing.priority) as BugPriority);
    const status =
      input.status !== undefined
        ? assertOneOf(input.status, BUG_STATUSES, 'New', 'Status')
        : (String(existing.status) as BugStatus);
    const testGroup =
      input.testGroup !== undefined
        ? input.testGroup
          ? assertTestGroup(input.testGroup)
          : null
        : (existing.test_group as TestGroupId | null);
    const now = nowIso();

    db.run(
      `UPDATE bugs
       SET title = ?, test_case_id = ?, test_run_id = ?, requirement_id = ?, module_id = ?, test_group = ?,
           environment_build = ?, steps_to_reproduce = ?, expected_result = ?, actual_result = ?,
           severity = ?, priority = ?, status = ?, updated_at = ?
       WHERE id = ?`,
      [
        title,
        input.testCaseId !== undefined ? input.testCaseId : (existing.test_case_id as string | null),
        input.testRunId !== undefined ? input.testRunId : (existing.test_run_id as string | null),
        input.requirementId !== undefined ? input.requirementId : (existing.requirement_id as string | null),
        input.moduleId !== undefined ? input.moduleId : (existing.module_id as string | null),
        testGroup,
        input.environmentBuild !== undefined
          ? input.environmentBuild.trim()
          : String(existing.environment_build ?? ''),
        input.stepsToReproduce !== undefined
          ? input.stepsToReproduce.trim()
          : String(existing.steps_to_reproduce ?? ''),
        input.expectedResult !== undefined
          ? input.expectedResult.trim()
          : String(existing.expected_result ?? ''),
        input.actualResult !== undefined
          ? input.actualResult.trim()
          : String(existing.actual_result ?? ''),
        severity,
        priority,
        status,
        now,
        input.id,
      ],
    );

    return this.mapBug(db.get('SELECT * FROM bugs WHERE id = ?', [input.id])!);
  }

  async duplicateBug(projectId: string, bugId: string): Promise<BugRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM bugs WHERE id = ?', [bugId]);
    if (!existing) throw new Error('Bug not found.');

    return this.createBug(projectId, {
      title: `${String(existing.title)} (Copy)`,
      testCaseId: existing.test_case_id ? String(existing.test_case_id) : null,
      testRunId: existing.test_run_id ? String(existing.test_run_id) : null,
      requirementId: existing.requirement_id ? String(existing.requirement_id) : null,
      moduleId: existing.module_id ? String(existing.module_id) : null,
      testGroup: existing.test_group ? (String(existing.test_group) as TestGroupId) : null,
      environmentBuild: String(existing.environment_build ?? ''),
      stepsToReproduce: String(existing.steps_to_reproduce ?? ''),
      expectedResult: String(existing.expected_result ?? ''),
      actualResult: String(existing.actual_result ?? ''),
      severity: String(existing.severity) as BugSeverity,
      priority: String(existing.priority) as BugPriority,
      status: 'New',
    });
  }

  // --- Evidence (Copied into project's local evidence/ folder) ---
  async attachEvidenceFiles(
    projectId: string,
    linkedType: EvidenceLinkType,
    linkedId: string,
    sourcePaths: string[],
    description = '',
    portfolioSafe = false,
  ): Promise<EvidenceRecord[]> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const safeRecordDir = sanitizeFilename(linkedId);
    const destDir = path.join(folderPath, 'evidence', safeRecordDir);
    fs.mkdirSync(destDir, { recursive: true });

    const created: EvidenceRecord[] = [];
    const now = nowIso();

    db.transaction(() => {
      for (const srcPath of sourcePaths) {
        if (!fs.existsSync(srcPath)) continue;
        const stat = fs.statSync(srcPath);
        if (!stat.isFile()) continue;

        const id = makeUuid();
        const originalName = path.basename(srcPath);
        const rawBytes = fs.readFileSync(srcPath);
        const detectedMime = detectMimeType(srcPath);
        const optimized = optimizeAttachedImage(rawBytes, detectedMime);
        const safeBase = sanitizeFilename(originalName);
        const finalSafeName = optimized.extensionOverride
          ? `${safeBase.replace(/\.[^.]+$/, '')}${optimized.extensionOverride}`
          : safeBase;
        const storedFilename = `${Date.now()}-${id.slice(0, 8)}-${finalSafeName}`;
        const destAbsPath = path.join(destDir, storedFilename);
        this.vault.writeFileEncryptedAtomic(destAbsPath, optimized.buffer);
        invalidateMediaPath(destAbsPath);

        const storedRelPath = path.posix.join('evidence', safeRecordDir, storedFilename);
        const mimeType = optimized.mimeType;

        db.run(
          `INSERT INTO evidence (
            id, linked_type, linked_id, original_name, stored_rel_path, mime_type, size_bytes, description, portfolio_safe, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            linkedType,
            linkedId,
            originalName,
            storedRelPath,
            mimeType,
            optimized.buffer.length,
            description.trim(),
            portfolioSafe ? 1 : 0,
            now,
          ],
        );

        const row = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [id])!;
        created.push(this.mapEvidence(row));
      }
    });

    return created;
  }

  async updateEvidenceMeta(
    projectId: string,
    evidenceId: string,
    patch: { description?: string; portfolioSafe?: boolean },
  ): Promise<EvidenceRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');

    const description =
      patch.description !== undefined ? patch.description.trim() : String(existing.description ?? '');
    const portfolioSafe =
      patch.portfolioSafe !== undefined ? (patch.portfolioSafe ? 1 : 0) : Number(existing.portfolio_safe ?? 0);

    db.run('UPDATE evidence SET description = ?, portfolio_safe = ? WHERE id = ?', [
      description,
      portfolioSafe,
      evidenceId,
    ]);

    return this.mapEvidence(db.get('SELECT * FROM evidence WHERE id = ?', [evidenceId])!);
  }

  async removeEvidence(projectId: string, evidenceId: string): Promise<void> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) return;

    const absPath = path.resolve(folderPath, String(existing.stored_rel_path));
    if (absPath.startsWith(path.resolve(folderPath)) && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
      invalidateMediaPath(absPath);
    }
    db.run('DELETE FROM evidence WHERE id = ?', [evidenceId]);
  }

  private materializeTempIfEncrypted(absPath: string, originalName: string): string {
    const raw = fs.readFileSync(absPath);
    if (!isEncryptedBuffer(raw)) {
      return absPath;
    }
    const plain = this.vault.decryptIfEncrypted(raw);
    const tempDir = path.join(os.tmpdir(), `qaizen-view-${process.pid}`);
    fs.mkdirSync(tempDir, { recursive: true });
    const tempPath = path.join(tempDir, `${Date.now()}-${sanitizeFilename(originalName)}`);
    fs.writeFileSync(tempPath, plain);
    this.tempOpenFiles.add(tempPath);
    return tempPath;
  }

  async resolveEvidenceAbsolutePath(projectId: string, evidenceId: string): Promise<string> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');
    const absPath = path.resolve(folderPath, String(existing.stored_rel_path));
    if (!absPath.startsWith(path.resolve(folderPath))) {
      throw new Error('Invalid evidence path.');
    }
    return absPath;
  }

  async resolveEvidenceOpenablePath(projectId: string, evidenceId: string): Promise<string> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');
    const absPath = path.resolve(folderPath, String(existing.stored_rel_path));
    if (!absPath.startsWith(path.resolve(folderPath)) || !fs.existsSync(absPath)) {
      throw new Error('Evidence file not found on disk.');
    }
    return this.materializeTempIfEncrypted(absPath, String(existing.original_name));
  }

  async getEvidencePreview(
    projectId: string,
    evidenceId: string,
    variant: MediaPreviewVariant = 'thumb',
  ): Promise<EvidencePreviewResult> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');

    const mimeType = String(existing.mime_type ?? 'application/octet-stream');
    const fileName = String(existing.original_name);
    const sizeBytes = Number(existing.size_bytes ?? 0);
    const absPath = path.resolve(folderPath, String(existing.stored_rel_path));
    const dataUrl = loadCachedImageDataUrl(absPath, mimeType, variant, this.vault);
    return { mimeType, dataUrl, fileName, sizeBytes };
  }

  // --- Soft Delete, Linked Impact Warning, Trash Restore & Purge (Section 8.3) ---
  private tableForEntity(entityType: DeletableEntityType): { table: string; titleCol: string } {
    switch (entityType) {
      case 'module':
        return { table: 'modules', titleCol: 'name' };
      case 'role':
        return { table: 'roles', titleCol: 'name' };
      case 'access_item':
        return { table: 'access_items', titleCol: 'description' };
      case 'requirement':
        return { table: 'requirements', titleCol: 'title' };
      case 'test_case':
        return { table: 'test_cases', titleCol: 'title' };
      case 'test_run':
        return { table: 'test_runs', titleCol: 'title' };
      case 'bug':
        return { table: 'bugs', titleCol: 'title' };
      case 'daily_log':
        return { table: 'daily_logs', titleCol: 'log_date' };
      case 'achievement':
        return { table: 'achievements', titleCol: 'title' };
      case 'kaizen_idea':
        return { table: 'kaizen_ideas', titleCol: 'idea' };
      case 'document_item':
        return { table: 'document_items', titleCol: 'name' };
      case 'milestone':
        return { table: 'milestones', titleCol: 'name' };
      case 'lesson_learned':
        return { table: 'lessons_learned', titleCol: 'title' };
    }
  }

  async getDeleteImpact(
    projectId: string,
    entityType: DeletableEntityType,
    id: string,
  ): Promise<DeleteImpact> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const { table, titleCol } = this.tableForEntity(entityType);
    const row = db.get<Record<string, unknown>>(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    if (!row) throw new Error('Record not found.');

    const warnings: string[] = [];
    const countQuery = (sql: string, params: string[]) =>
      Number(db.get<{ cnt: number }>(sql, params)?.cnt ?? 0);

    if (entityType === 'module') {
      const reqs = countQuery(
        'SELECT COUNT(*) as cnt FROM requirements WHERE module_id = ? AND deleted_at IS NULL',
        [id],
      );
      const tcs = countQuery(
        'SELECT COUNT(*) as cnt FROM test_cases WHERE module_id = ? AND deleted_at IS NULL',
        [id],
      );
      const bugs = countQuery(
        'SELECT COUNT(*) as cnt FROM bugs WHERE module_id = ? AND deleted_at IS NULL',
        [id],
      );
      if (reqs > 0) warnings.push(`${reqs} requirement(s) are linked to this module.`);
      if (tcs > 0) warnings.push(`${tcs} test case(s) belong to this module.`);
      if (bugs > 0) warnings.push(`${bugs} bug report(s) reference this module.`);
    } else if (entityType === 'role') {
      const tcs = countQuery(
        'SELECT COUNT(*) as cnt FROM test_cases WHERE role_id = ? AND deleted_at IS NULL',
        [id],
      );
      const access = countQuery(
        'SELECT COUNT(*) as cnt FROM access_items WHERE role_id = ? AND deleted_at IS NULL',
        [id],
      );
      if (tcs > 0) warnings.push(`${tcs} test case(s) target this user role.`);
      if (access > 0) warnings.push(`${access} access checklist item(s) belong to this role.`);
    } else if (entityType === 'requirement') {
      const tcs = countQuery(
        'SELECT COUNT(*) as cnt FROM test_cases WHERE requirement_id = ? AND deleted_at IS NULL',
        [id],
      );
      const bugs = countQuery(
        'SELECT COUNT(*) as cnt FROM bugs WHERE requirement_id = ? AND deleted_at IS NULL',
        [id],
      );
      if (tcs > 0) warnings.push(`${tcs} test case(s) trace back to this requirement.`);
      if (bugs > 0) warnings.push(`${bugs} bug report(s) reference this requirement.`);
    } else if (entityType === 'test_case') {
      const results = countQuery('SELECT COUNT(*) as cnt FROM test_results WHERE test_case_id = ?', [
        id,
      ]);
      const bugs = countQuery(
        'SELECT COUNT(*) as cnt FROM bugs WHERE test_case_id = ? AND deleted_at IS NULL',
        [id],
      );
      const ev = countQuery(
        'SELECT COUNT(*) as cnt FROM evidence WHERE linked_type = ? AND linked_id = ? AND deleted_at IS NULL',
        ['test_case', id],
      );
      if (results > 0) warnings.push(`Appears in ${results} test run result(s).`);
      if (bugs > 0) warnings.push(`${bugs} bug report(s) were logged from this test case.`);
      if (ev > 0) warnings.push(`${ev} evidence attachment(s) are linked to this test case.`);
    } else if (entityType === 'test_run') {
      const results = countQuery('SELECT COUNT(*) as cnt FROM test_results WHERE run_id = ?', [id]);
      const bugs = countQuery(
        'SELECT COUNT(*) as cnt FROM bugs WHERE test_run_id = ? AND deleted_at IS NULL',
        [id],
      );
      if (results > 0) warnings.push(`Contains ${results} recorded test case result(s).`);
      if (bugs > 0) warnings.push(`${bugs} bug report(s) are linked to this test run.`);
    } else if (entityType === 'bug') {
      const ev = countQuery(
        'SELECT COUNT(*) as cnt FROM evidence WHERE linked_type = ? AND linked_id = ? AND deleted_at IS NULL',
        ['bug', id],
      );
      if (ev > 0) warnings.push(`${ev} evidence attachment(s) are linked to this bug.`);
    } else if (entityType === 'daily_log') {
      const achs = countQuery(
        'SELECT COUNT(*) as cnt FROM achievements WHERE log_entry_id = ? AND deleted_at IS NULL',
        [id],
      );
      const ev = countQuery(
        'SELECT COUNT(*) as cnt FROM evidence WHERE linked_type = ? AND linked_id = ? AND deleted_at IS NULL',
        ['log_entry', id],
      );
      if (achs > 0) warnings.push(`${achs} achievement(s) are linked to this daily log.`);
      if (ev > 0) warnings.push(`${ev} evidence attachment(s) are linked to this daily log.`);
    }

    return {
      entityType,
      id,
      title: String(row[titleCol]),
      warnings,
    };
  }

  async softDelete(
    projectId: string,
    entityType: DeletableEntityType,
    id: string,
    deletedAtOverride?: string,
  ): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const { table } = this.tableForEntity(entityType);
    const ts = deletedAtOverride ?? nowIso();
    db.run(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ?`, [ts, ts, id]);
  }

  async restoreFromTrash(
    projectId: string,
    entityType: DeletableEntityType,
    id: string,
  ): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const { table } = this.tableForEntity(entityType);
    const now = nowIso();
    db.run(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`, [now, id]);
  }

  async purgeFromTrash(projectId: string, entityType: DeletableEntityType, id: string): Promise<void> {
    this.assertUnlocked();
    const { db, folderPath } = await this.getProjectDb(projectId);
    const { table } = this.tableForEntity(entityType);

    db.transaction(() => {
      if (
        entityType === 'bug' ||
        entityType === 'test_case' ||
        entityType === 'requirement' ||
        entityType === 'daily_log'
      ) {
        const evLinkType = entityType === 'daily_log' ? 'log_entry' : entityType;
        const evRows = db.all<Record<string, unknown>>(
          'SELECT * FROM evidence WHERE linked_type = ? AND linked_id = ?',
          [evLinkType, id],
        );
        for (const ev of evRows) {
          const absPath = path.resolve(folderPath, String(ev.stored_rel_path));
          if (absPath.startsWith(path.resolve(folderPath)) && fs.existsSync(absPath)) {
            fs.unlinkSync(absPath);
          }
        }
        db.run('DELETE FROM evidence WHERE linked_type = ? AND linked_id = ?', [evLinkType, id]);
      }
      // Note: id_counters is NEVER decremented — IDs are never reused after deletion (Section 8.2)
      db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
    });
  }

  // --- Global Personal MyKaizen (outside projects, stored in mykaizen.db) ---
  async loadMyKaizen(): Promise<MyKaizenWorkspaceData> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();

    const dailyLogs = db
      .all<Record<string, unknown>>(
        'SELECT * FROM daily_logs WHERE deleted_at IS NULL ORDER BY log_date DESC, created_at DESC',
      )
      .map(this.mapDailyLog);

    const achievements = db
      .all<Record<string, unknown>>(
        'SELECT * FROM achievements WHERE deleted_at IS NULL ORDER BY achievement_date DESC, created_at DESC',
      )
      .map(this.mapAchievement);

    const kaizenIdeas = db
      .all<Record<string, unknown>>(
        'SELECT * FROM kaizen_ideas WHERE deleted_at IS NULL ORDER BY idea_date DESC, created_at DESC',
      )
      .map(this.mapKaizenIdea);

    const weeklyReviews = db
      .all<Record<string, unknown>>(
        'SELECT * FROM weekly_reviews ORDER BY week_start DESC, created_at DESC',
      )
      .map(this.mapWeeklyReview);

    const evidence = db
      .all<Record<string, unknown>>(
        'SELECT * FROM evidence WHERE deleted_at IS NULL ORDER BY created_at DESC',
      )
      .map(this.mapEvidence);

    // Aggregate cross-project stats via lightweight SQL counts (avoiding full 17-table loadWorkspace per project)
    const projects = await this.listProjects();
    const projectStats: ProjectStatsSnapshot[] = [];
    let totalTestCases = 0;
    let totalExecuted = 0;
    let totalBugs = 0;
    let totalBugsClosed = 0;
    let totalReqGaps = 0;

    for (const p of projects) {
      const { db: projDb } = await this.getProjectDb(p.id);
      const countSql = (sql: string) => Number(projDb.get<{ cnt: number }>(sql)?.cnt ?? 0);

      const modulesCount = countSql('SELECT COUNT(*) as cnt FROM modules WHERE deleted_at IS NULL');
      const requirementsCount = countSql(
        'SELECT COUNT(*) as cnt FROM requirements WHERE deleted_at IS NULL',
      );
      const reqGaps = countSql(
        `SELECT COUNT(*) as cnt FROM requirements
         WHERE deleted_at IS NULL AND (clarity_flag != 'Clear' OR TRIM(open_questions) != '')`,
      );
      const testCasesCount = countSql(
        'SELECT COUNT(*) as cnt FROM test_cases WHERE deleted_at IS NULL',
      );
      const testRunsCount = countSql(
        'SELECT COUNT(*) as cnt FROM test_runs WHERE deleted_at IS NULL',
      );

      const resultGrouped = projDb.all<{ result: string; cnt: number }>(
        `SELECT tr.result, COUNT(*) as cnt
         FROM test_results tr
         INNER JOIN test_runs r ON r.id = tr.run_id AND r.deleted_at IS NULL
         INNER JOIN test_cases tc ON tc.id = tr.test_case_id AND tc.deleted_at IS NULL
         WHERE tr.result != 'not_run'
         GROUP BY tr.result`,
      );
      let executedCount = 0;
      let passedCount = 0;
      let failedCount = 0;
      for (const row of resultGrouped) {
        const c = Number(row.cnt ?? 0);
        executedCount += c;
        if (row.result === 'pass') passedCount = c;
        else if (row.result === 'fail') failedCount = c;
      }

      const bugsCount = countSql('SELECT COUNT(*) as cnt FROM bugs WHERE deleted_at IS NULL');
      const bugsClosedCount = countSql(
        "SELECT COUNT(*) as cnt FROM bugs WHERE deleted_at IS NULL AND status = 'Closed'",
      );
      const groupsTested = projDb
        .all<{ test_group: string }>(
          'SELECT DISTINCT test_group FROM test_cases WHERE deleted_at IS NULL',
        )
        .map((r) => String(r.test_group))
        .filter((g): g is TestGroupId => VALID_TEST_GROUPS.has(g));

      projectStats.push({
        projectId: p.id,
        projectTitle: p.title,
        status: p.status,
        buildVersion: p.buildVersion,
        modulesCount,
        requirementsCount,
        testCasesCount,
        testRunsCount,
        executedCount,
        passedCount,
        failedCount,
        bugsCount,
        bugsClosedCount,
        groupsTested,
      });

      totalTestCases += testCasesCount;
      totalExecuted += executedCount;
      totalBugs += bugsCount;
      totalBugsClosed += bugsClosedCount;
      totalReqGaps += reqGaps;
    }

    return {
      dailyLogs,
      achievements,
      kaizenIdeas,
      weeklyReviews,
      evidence,
      projectStats,
      crossProjectTotals: {
        totalProjects: projects.length,
        completedProjects: projects.filter((p) => p.status === 'Completed').length,
        totalTestCases,
        totalExecuted,
        totalBugs,
        totalBugsClosed,
        totalReqGaps,
      },
    };
  }

  async getGlobalDailyMetrics(
    logDate: string,
    projectId?: string | null,
  ): Promise<DailyMetricsSummary> {
    this.assertUnlocked();
    const datePrefix = requireNonEmpty(logDate, 'Log date').slice(0, 10);
    if (projectId) {
      return this.getDailyMetrics(projectId, datePrefix);
    }

    const projects = await this.listProjects();
    const totals: DailyMetricsSummary = {
      requirementsReviewed: 0,
      testCasesWritten: 0,
      testCasesExecuted: 0,
      passed: 0,
      failed: 0,
      blocked: 0,
      bugsCritical: 0,
      bugsHigh: 0,
      bugsMedium: 0,
      bugsLow: 0,
      retestsCompleted: 0,
      evidenceAdded: 0,
    };

    for (const p of projects) {
      const m = await this.getDailyMetrics(p.id, datePrefix);
      totals.requirementsReviewed += m.requirementsReviewed;
      totals.testCasesWritten += m.testCasesWritten;
      totals.testCasesExecuted += m.testCasesExecuted;
      totals.passed += m.passed;
      totals.failed += m.failed;
      totals.blocked += m.blocked;
      totals.bugsCritical += m.bugsCritical;
      totals.bugsHigh += m.bugsHigh;
      totals.bugsMedium += m.bugsMedium;
      totals.bugsLow += m.bugsLow;
      totals.retestsCompleted += m.retestsCompleted;
      totals.evidenceAdded += m.evidenceAdded;
    }

    return totals;
  }

  async saveGlobalDailyLog(input: SaveDailyLogInput): Promise<DailyLogRecord> {
    this.assertUnlocked();
    const logDate = requireNonEmpty(input.logDate, 'Log date').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'confidential', 'Visibility');
    const hours =
      typeof input.hours === 'number' && Number.isFinite(input.hours)
        ? Math.max(0, Math.min(24, input.hours))
        : 8;
    const workRows = (input.workCompleted ?? [])
      .filter((row) => row.whatIDid.trim() || row.output.trim())
      .map((row) => ({
        testGroup: assertTestGroup(row.testGroup),
        whatIDid: row.whatIDid.trim(),
        output: row.output.trim(),
      }));
    const skills = Array.from(new Set((input.skills ?? []).map((s) => s.trim()).filter(Boolean)));
    const tools = Array.from(new Set((input.tools ?? []).map((t) => t.trim()).filter(Boolean)));

    const { db } = await this.getKaizenDb();
    const now = nowIso();

    const targetProjId = input.projectId ?? null;
    const existing = input.id
      ? db.get<Record<string, unknown>>('SELECT * FROM daily_logs WHERE id = ?', [input.id])
      : targetProjId
        ? db.get<Record<string, unknown>>(
            'SELECT * FROM daily_logs WHERE log_date = ? AND project_id = ? AND deleted_at IS NULL',
            [logDate, targetProjId],
          )
        : db.get<Record<string, unknown>>(
            'SELECT * FROM daily_logs WHERE log_date = ? AND (project_id IS NULL OR project_id = "") AND deleted_at IS NULL',
            [logDate],
          );

    if (existing) {
      const id = String(existing.id);
      db.run(
        `UPDATE daily_logs
         SET log_date = ?, project_id = ?, project_label = ?, build_version = ?, hours = ?, visibility = ?, summary = ?,
             work_completed_json = ?, learnings = ?, todays_kaizen_action = ?, todays_kaizen_why = ?,
             questions_gaps = ?, skills_json = ?, tools_json = ?, plan_tomorrow = ?, updated_at = ?
         WHERE id = ?`,
        [
          logDate,
          input.projectId ?? null,
          (input.projectLabel ?? '').trim(),
          (input.buildVersion ?? '').trim(),
          hours,
          visibility,
          (input.summary ?? '').trim(),
          JSON.stringify(workRows),
          (input.learnings ?? '').trim(),
          (input.todaysKaizenAction ?? '').trim(),
          (input.todaysKaizenWhy ?? '').trim(),
          (input.questionsGaps ?? '').trim(),
          JSON.stringify(skills),
          JSON.stringify(tools),
          (input.planTomorrow ?? '').trim(),
          now,
          id,
        ],
      );
      return this.mapDailyLog(db.get('SELECT * FROM daily_logs WHERE id = ?', [id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO daily_logs (
        id, log_date, project_id, project_label, build_version, hours, visibility, summary, work_completed_json,
        learnings, todays_kaizen_action, todays_kaizen_why, questions_gaps,
        skills_json, tools_json, plan_tomorrow, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        logDate,
        input.projectId ?? null,
        (input.projectLabel ?? '').trim(),
        (input.buildVersion ?? '').trim(),
        hours,
        visibility,
        (input.summary ?? '').trim(),
        JSON.stringify(workRows),
        (input.learnings ?? '').trim(),
        (input.todaysKaizenAction ?? '').trim(),
        (input.todaysKaizenWhy ?? '').trim(),
        (input.questionsGaps ?? '').trim(),
        JSON.stringify(skills),
        JSON.stringify(tools),
        (input.planTomorrow ?? '').trim(),
        now,
        now,
      ],
    );
    return this.mapDailyLog(db.get('SELECT * FROM daily_logs WHERE id = ?', [id])!);
  }

  async deleteGlobalDailyLog(id: string, deletedAtOverride?: string): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();
    const ts = deletedAtOverride ?? nowIso();
    db.run('UPDATE daily_logs SET deleted_at = ?, updated_at = ? WHERE id = ?', [ts, ts, id]);
  }

  async saveGlobalAchievement(input: SaveAchievementInput): Promise<AchievementRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Achievement title');
    const achievementDate = requireNonEmpty(input.achievementDate, 'Achievement date').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'portfolio_safe', 'Visibility');
    const scope: AchievementScope = input.scope === 'project' ? 'project' : 'daily';
    const { db } = await this.getKaizenDb();
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM achievements WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Achievement not found.');
      db.run(
        `UPDATE achievements
         SET scope = ?, project_id = ?, project_label = ?, log_entry_id = ?, achievement_date = ?, title = ?,
             situation = ?, task = ?, action = ?, result = ?, metrics_note = ?, visibility = ?, updated_at = ?
         WHERE id = ?`,
        [
          scope,
          input.projectId ?? null,
          (input.projectLabel ?? '').trim(),
          input.logEntryId ?? null,
          achievementDate,
          title,
          (input.situation ?? '').trim(),
          (input.task ?? '').trim(),
          (input.action ?? '').trim(),
          (input.result ?? '').trim(),
          (input.metricsNote ?? '').trim(),
          visibility,
          now,
          input.id,
        ],
      );
      return this.mapAchievement(db.get('SELECT * FROM achievements WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO achievements (
        id, scope, project_id, project_label, log_entry_id, achievement_date, title,
        situation, task, action, result, metrics_note, visibility, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        scope,
        input.projectId ?? null,
        (input.projectLabel ?? '').trim(),
        input.logEntryId ?? null,
        achievementDate,
        title,
        (input.situation ?? '').trim(),
        (input.task ?? '').trim(),
        (input.action ?? '').trim(),
        (input.result ?? '').trim(),
        (input.metricsNote ?? '').trim(),
        visibility,
        now,
        now,
      ],
    );
    return this.mapAchievement(db.get('SELECT * FROM achievements WHERE id = ?', [id])!);
  }

  async deleteGlobalAchievement(id: string, deletedAtOverride?: string): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();
    const ts = deletedAtOverride ?? nowIso();
    db.run('UPDATE achievements SET deleted_at = ?, updated_at = ? WHERE id = ?', [ts, ts, id]);
  }

  async saveGlobalKaizenIdea(input: SaveKaizenIdeaInput): Promise<KaizenIdeaRecord> {
    this.assertUnlocked();
    const idea = requireNonEmpty(input.idea, 'Kaizen idea');
    const status = assertOneOf(input.status, KAIZEN_IDEA_STATUSES, 'Trying', 'Kaizen status');
    const ideaDate = (input.ideaDate ?? '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
    const { db } = await this.getKaizenDb();
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM kaizen_ideas WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Kaizen idea not found.');
      db.run(
        'UPDATE kaizen_ideas SET idea_date = ?, idea = ?, reason = ?, status = ?, result_note = ?, updated_at = ? WHERE id = ?',
        [
          ideaDate,
          idea,
          (input.reason ?? '').trim(),
          status,
          (input.resultNote ?? '').trim(),
          now,
          input.id,
        ],
      );
      return this.mapKaizenIdea(db.get('SELECT * FROM kaizen_ideas WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      'INSERT INTO kaizen_ideas (id, idea_date, idea, reason, status, result_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, ideaDate, idea, (input.reason ?? '').trim(), status, (input.resultNote ?? '').trim(), now, now],
    );
    return this.mapKaizenIdea(db.get('SELECT * FROM kaizen_ideas WHERE id = ?', [id])!);
  }

  async deleteGlobalKaizenIdea(id: string, deletedAtOverride?: string): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();
    const ts = deletedAtOverride ?? nowIso();
    db.run('UPDATE kaizen_ideas SET deleted_at = ?, updated_at = ? WHERE id = ?', [ts, ts, id]);
  }

  private globalTableForType(entityType: MyKaizenDeletableType): string {
    if (entityType === 'daily_log') return 'daily_logs';
    if (entityType === 'achievement') return 'achievements';
    return 'kaizen_ideas';
  }

  async restoreGlobalItem(entityType: MyKaizenDeletableType, id: string): Promise<void> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();
    const table = this.globalTableForType(entityType);
    db.run(`UPDATE ${table} SET deleted_at = NULL, updated_at = ? WHERE id = ?`, [nowIso(), id]);
  }

  async purgeGlobalItem(entityType: MyKaizenDeletableType, id: string): Promise<void> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const table = this.globalTableForType(entityType);

    db.transaction(() => {
      if (entityType === 'daily_log') {
        const evRows = db.all<Record<string, unknown>>(
          "SELECT * FROM evidence WHERE linked_type = 'log_entry' AND linked_id = ?",
          [id],
        );
        for (const ev of evRows) {
          const absPath = path.resolve(rootDir, String(ev.stored_rel_path));
          if (absPath.startsWith(path.resolve(rootDir)) && fs.existsSync(absPath)) {
            fs.unlinkSync(absPath);
          }
        }
        db.run("DELETE FROM evidence WHERE linked_type = 'log_entry' AND linked_id = ?", [id]);
      }
      db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
    });
  }

  async getRecycleBinOverview(nowMs = Date.now()): Promise<RecycleBinOverview> {
    this.assertUnlocked();
    const items: RecycleBinItem[] = [];

    // 1. Deleted Whole Projects
    const registry = this.readRegistry();
    for (const entry of registry) {
      if (entry.deletedAt) {
        const folderPath = path.join(this.layout.projectsDir, entry.slug);
        let subtitle = 'QA Project Workspace';
        if (fs.existsSync(path.join(folderPath, 'project.db'))) {
          const { db } = await this.getProjectDb(entry.id);
          const tcCount = Number(
            db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM test_cases WHERE deleted_at IS NULL')
              ?.cnt ?? 0,
          );
          const bugCount = Number(
            db.get<{ cnt: number }>('SELECT COUNT(*) as cnt FROM bugs WHERE deleted_at IS NULL')
              ?.cnt ?? 0,
          );
          subtitle = `Entire Project · ${tcCount} test cases · ${bugCount} bugs`;
        }
        items.push({
          scope: 'project',
          id: entry.id,
          entityType: 'project',
          projectId: entry.id,
          projectTitle: entry.title,
          title: entry.title,
          subtitle,
          deletedAt: entry.deletedAt,
          ...computeBinRetention(entry.deletedAt, nowMs),
        });
      }
    }

    // 2. Deleted Whole-App / Per-Project MyKaizen Records
    const { db: kaizenDb } = await this.getKaizenDb();
    const deletedLogs = kaizenDb.all<Record<string, unknown>>(
      'SELECT * FROM daily_logs WHERE deleted_at IS NOT NULL',
    );
    for (const r of deletedLogs) {
      const deletedAt = String(r.deleted_at);
      const projLabel = String(r.project_label ?? '').trim();
      items.push({
        scope: 'mykaizen',
        id: String(r.id),
        entityType: 'daily_log',
        projectId: r.project_id ? String(r.project_id) : null,
        projectTitle: projLabel || null,
        title: `Daily Log · ${String(r.log_date)}`,
        subtitle: `MyKaizen Daily Log${projLabel ? ` (${projLabel})` : ' (OJT General)'}`,
        deletedAt,
        ...computeBinRetention(deletedAt, nowMs),
      });
    }

    const deletedAchs = kaizenDb.all<Record<string, unknown>>(
      'SELECT * FROM achievements WHERE deleted_at IS NOT NULL',
    );
    for (const r of deletedAchs) {
      const deletedAt = String(r.deleted_at);
      const projLabel = String(r.project_label ?? '').trim();
      items.push({
        scope: 'mykaizen',
        id: String(r.id),
        entityType: 'achievement',
        projectId: r.project_id ? String(r.project_id) : null,
        projectTitle: projLabel || null,
        title: String(r.title),
        subtitle: `MyKaizen Achievement (${String(r.achievement_date)})${projLabel ? ` · ${projLabel}` : ''}`,
        deletedAt,
        ...computeBinRetention(deletedAt, nowMs),
      });
    }

    const deletedIdeas = kaizenDb.all<Record<string, unknown>>(
      'SELECT * FROM kaizen_ideas WHERE deleted_at IS NOT NULL',
    );
    for (const r of deletedIdeas) {
      const deletedAt = String(r.deleted_at);
      items.push({
        scope: 'mykaizen',
        id: String(r.id),
        entityType: 'kaizen_idea',
        projectId: null,
        projectTitle: null,
        title: String(r.idea),
        subtitle: `MyKaizen Idea (${String(r.status)})`,
        deletedAt,
        ...computeBinRetention(deletedAt, nowMs),
      });
    }

    // 3. Deleted Project Records inside non-deleted Projects
    for (const entry of registry) {
      if (entry.deletedAt) continue;
      const folderPath = path.join(this.layout.projectsDir, entry.slug);
      if (!fs.existsSync(path.join(folderPath, 'project.db'))) continue;
      const { db } = await this.getProjectDb(entry.id);
      const projTrash = this.collectTrashItems(db, nowMs);
      for (const t of projTrash) {
        items.push({
          scope: 'project_record',
          id: t.id,
          entityType: t.entityType,
          projectId: entry.id,
          projectTitle: entry.title,
          title: t.title,
          subtitle: `${entry.title} · ${t.subtitle}`,
          deletedAt: t.deletedAt,
          expiresAt: t.expiresAt,
          daysRemaining: t.daysRemaining,
          isExpired: t.isExpired,
          isExpiringSoon: t.isExpiringSoon,
        });
      }
    }

    // Sort expired first, then fewest days remaining, then newest deletedAt
    items.sort((a, b) => {
      if (a.isExpired !== b.isExpired) return a.isExpired ? -1 : 1;
      if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
      return b.deletedAt.localeCompare(a.deletedAt);
    });

    return {
      retentionDays: RECYCLE_BIN_RETENTION_DAYS,
      warningDays: RECYCLE_BIN_WARNING_DAYS,
      items,
      totalCount: items.length,
      expiredCount: items.filter((i) => i.isExpired).length,
      expiringSoonCount: items.filter((i) => i.isExpiringSoon).length,
    };
  }

  async purgeExpiredRecycleBinItems(nowMs = Date.now()): Promise<{ purgedCount: number }> {
    this.assertUnlocked();
    const overview = await this.getRecycleBinOverview(nowMs);
    const expired = overview.items.filter((i) => i.isExpired);
    for (const item of expired) {
      if (item.scope === 'project') {
        await this.purgeProject(item.id);
      } else if (item.scope === 'mykaizen') {
        await this.purgeGlobalItem(item.entityType as MyKaizenDeletableType, item.id);
      } else if (item.scope === 'project_record' && item.projectId) {
        await this.purgeFromTrash(
          item.projectId,
          item.entityType as DeletableEntityType,
          item.id,
        );
      }
    }
    return { purgedCount: expired.length };
  }

  // --- Single-Day Activity Auto-Fill (Offline) + Groq AI Summarize Daily + Completed Project Auto-Sync ---
  private async collectSingleDayFacts(
    logDate: string,
    projectId?: string | null,
  ): Promise<{
    datePrefix: string;
    projectLabel: string;
    buildVersion: string;
    projectsTouched: string[];
    requirementsTouched: Array<{ projectTitle: string; id: string; title: string; openQuestions: string }>;
    testCasesWritten: Array<{ projectTitle: string; id: string; title: string; testGroup: TestGroupId }>;
    testResultsExecuted: Array<{
      projectTitle: string;
      testCaseId: string;
      title: string;
      testGroup: TestGroupId;
      result: string;
    }>;
    bugsReported: Array<{
      projectTitle: string;
      id: string;
      title: string;
      severity: string;
      testGroup: TestGroupId;
    }>;
    retestsCompleted: Array<{ projectTitle: string; id: string; title: string; status: string }>;
    lessonsAdded: Array<{ projectTitle: string; title: string; takeaway: string; actionToStandardize: string }>;
    pendingRetests: Array<{ projectTitle: string; id: string; title: string }>;
    openBugsCount: number;
  }> {
    const datePrefix = requireNonEmpty(logDate, 'Log date').slice(0, 10);
    const nextDay = nextIsoDay(datePrefix);
    const allProjects = await this.listProjects();
    const targetProjects = projectId
      ? allProjects.filter((p) => p.id === projectId)
      : allProjects;

    const projectsTouchedSet = new Set<string>();
    const requirementsTouched: Array<{
      projectTitle: string;
      id: string;
      title: string;
      openQuestions: string;
    }> = [];
    const testCasesWritten: Array<{
      projectTitle: string;
      id: string;
      title: string;
      testGroup: TestGroupId;
    }> = [];
    const testResultsExecuted: Array<{
      projectTitle: string;
      testCaseId: string;
      title: string;
      testGroup: TestGroupId;
      result: string;
    }> = [];
    const bugsReported: Array<{
      projectTitle: string;
      id: string;
      title: string;
      severity: string;
      testGroup: TestGroupId;
    }> = [];
    const retestsCompleted: Array<{
      projectTitle: string;
      id: string;
      title: string;
      status: string;
    }> = [];
    const lessonsAdded: Array<{
      projectTitle: string;
      title: string;
      takeaway: string;
      actionToStandardize: string;
    }> = [];
    const pendingRetests: Array<{ projectTitle: string; id: string; title: string }> = [];
    let openBugsCount = 0;

    for (const p of targetProjects) {
      const { db } = await this.getProjectDb(p.id);
      let touchedThisProject = false;

      const reqs = db.all<Record<string, unknown>>(
        `SELECT id, title, open_questions FROM requirements
         WHERE deleted_at IS NULL
           AND ((created_at >= ? AND created_at < ?) OR (updated_at >= ? AND updated_at < ?))`,
        [datePrefix, nextDay, datePrefix, nextDay],
      );
      for (const r of reqs) {
        touchedThisProject = true;
        requirementsTouched.push({
          projectTitle: p.title,
          id: String(r.id),
          title: String(r.title),
          openQuestions: String(r.open_questions ?? '').trim(),
        });
      }

      const tcs = db.all<Record<string, unknown>>(
        `SELECT id, title, test_group FROM test_cases
         WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [datePrefix, nextDay],
      );
      for (const tc of tcs) {
        touchedThisProject = true;
        const g = VALID_TEST_GROUPS.has(String(tc.test_group))
          ? (String(tc.test_group) as TestGroupId)
          : 'Functional';
        testCasesWritten.push({
          projectTitle: p.title,
          id: String(tc.id),
          title: String(tc.title),
          testGroup: g,
        });
      }

      const execRows = db.all<Record<string, unknown>>(
        `SELECT tr.test_case_id, tr.result, tc.title, tc.test_group
         FROM test_results tr
         INNER JOIN test_runs r ON r.id = tr.run_id AND r.deleted_at IS NULL
         INNER JOIN test_cases tc ON tc.id = tr.test_case_id AND tc.deleted_at IS NULL
         WHERE tr.result != 'not_run'
           AND ((tr.executed_at >= ? AND tr.executed_at < ?) OR (tr.executed_at IS NULL AND r.run_date = ?))`,
        [datePrefix, nextDay, datePrefix],
      );
      for (const ex of execRows) {
        touchedThisProject = true;
        const g = VALID_TEST_GROUPS.has(String(ex.test_group))
          ? (String(ex.test_group) as TestGroupId)
          : 'Functional';
        testResultsExecuted.push({
          projectTitle: p.title,
          testCaseId: String(ex.test_case_id),
          title: String(ex.title),
          testGroup: g,
          result: String(ex.result),
        });
      }

      const bugRows = db.all<Record<string, unknown>>(
        `SELECT id, title, severity, test_group FROM bugs
         WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [datePrefix, nextDay],
      );
      for (const b of bugRows) {
        touchedThisProject = true;
        const g = VALID_TEST_GROUPS.has(String(b.test_group))
          ? (String(b.test_group) as TestGroupId)
          : 'Functional';
        bugsReported.push({
          projectTitle: p.title,
          id: String(b.id),
          title: String(b.title),
          severity: String(b.severity ?? 'Medium'),
          testGroup: g,
        });
      }

      const retestRows = db.all<Record<string, unknown>>(
        `SELECT id, title, status FROM bugs
         WHERE deleted_at IS NULL AND status IN ('Closed', 'Reopened')
           AND updated_at >= ? AND updated_at < ?`,
        [datePrefix, nextDay],
      );
      for (const rt of retestRows) {
        touchedThisProject = true;
        retestsCompleted.push({
          projectTitle: p.title,
          id: String(rt.id),
          title: String(rt.title),
          status: String(rt.status),
        });
      }

      const lessonRows = db.all<Record<string, unknown>>(
        `SELECT title, takeaway, action_to_standardize FROM lessons_learned
         WHERE deleted_at IS NULL AND (lesson_date = ? OR (created_at >= ? AND created_at < ?))`,
        [datePrefix, datePrefix, nextDay],
      );
      for (const l of lessonRows) {
        touchedThisProject = true;
        lessonsAdded.push({
          projectTitle: p.title,
          title: String(l.title),
          takeaway: String(l.takeaway ?? '').trim(),
          actionToStandardize: String(l.action_to_standardize ?? '').trim(),
        });
      }

      const waitRetest = db.all<Record<string, unknown>>(
        `SELECT id, title FROM bugs
         WHERE deleted_at IS NULL AND status IN ('Fixed', 'Ready for Retest')`,
      );
      for (const w of waitRetest) {
        pendingRetests.push({
          projectTitle: p.title,
          id: String(w.id),
          title: String(w.title),
        });
      }

      openBugsCount += Number(
        db.get<{ cnt: number }>(
          `SELECT COUNT(*) as cnt FROM bugs
           WHERE deleted_at IS NULL AND status NOT IN ('Closed', 'Rejected', 'Duplicate')`,
        )?.cnt ?? 0,
      );

      if (touchedThisProject) {
        projectsTouchedSet.add(p.title);
      }
    }

    const projectsTouched = Array.from(projectsTouchedSet);
    const selectedProj = projectId ? targetProjects[0] : null;
    const projectLabel = selectedProj
      ? selectedProj.title
      : projectsTouched.length > 0
        ? projectsTouched.join(' + ')
        : '';
    const buildVersion =
      selectedProj?.buildVersion ||
      Array.from(new Set(targetProjects.map((p) => p.buildVersion).filter(Boolean))).join(', ');

    return {
      datePrefix,
      projectLabel,
      buildVersion,
      projectsTouched,
      requirementsTouched,
      testCasesWritten,
      testResultsExecuted,
      bugsReported,
      retestsCompleted,
      lessonsAdded,
      pendingRetests,
      openBugsCount,
    };
  }

  async generateDailyDraftOffline(
    logDate: string,
    projectId?: string | null,
  ): Promise<DailyAutoDraftResult> {
    this.assertUnlocked();
    const facts = await this.collectSingleDayFacts(logDate, projectId);
    return this.buildOfflineDraftFromFacts(facts, projectId ?? null);
  }

  private buildOfflineDraftFromFacts(
    facts: Awaited<ReturnType<QaizenService['collectSingleDayFacts']>>,
    projectId: string | null,
  ): DailyAutoDraftResult {
    const passed = facts.testResultsExecuted.filter((r) => r.result === 'pass').length;
    const failed = facts.testResultsExecuted.filter((r) => r.result === 'fail').length;
    const blocked = facts.testResultsExecuted.filter((r) => r.result === 'blocked').length;

    const hasActivity =
      facts.requirementsTouched.length > 0 ||
      facts.testCasesWritten.length > 0 ||
      facts.testResultsExecuted.length > 0 ||
      facts.bugsReported.length > 0 ||
      facts.retestsCompleted.length > 0 ||
      facts.lessonsAdded.length > 0;

    // Group work completed strictly by Test Type Groups touched on this date
    const groupBucket = new Map<
      TestGroupId,
      { written: number; executed: number; passed: number; failed: number; blocked: number; bugs: number }
    >();
    const bump = (g: TestGroupId) => {
      const existing = groupBucket.get(g) ?? {
        written: 0,
        executed: 0,
        passed: 0,
        failed: 0,
        blocked: 0,
        bugs: 0,
      };
      groupBucket.set(g, existing);
      return existing;
    };

    for (const tc of facts.testCasesWritten) bump(tc.testGroup).written++;
    for (const ex of facts.testResultsExecuted) {
      const b = bump(ex.testGroup);
      b.executed++;
      if (ex.result === 'pass') b.passed++;
      else if (ex.result === 'fail') b.failed++;
      else if (ex.result === 'blocked') b.blocked++;
    }
    for (const bg of facts.bugsReported) bump(bg.testGroup).bugs++;

    const workCompleted: WorkCompletedRow[] = [];
    for (const [group, counts] of groupBucket.entries()) {
      const didParts: string[] = [];
      const outParts: string[] = [];
      if (counts.written > 0) {
        didParts.push(`Designed ${counts.written} test case(s)`);
        outParts.push(`${counts.written} TC written`);
      }
      if (counts.executed > 0) {
        didParts.push(`Executed ${counts.executed} check(s)`);
        outParts.push(`${counts.passed}P/${counts.failed}F/${counts.blocked}B`);
      }
      if (counts.bugs > 0) {
        didParts.push(`Reported ${counts.bugs} defect(s)`);
        outParts.push(`${counts.bugs} bug(s)`);
      }
      workCompleted.push({
        testGroup: group,
        whatIDid: didParts.join('; '),
        output: outParts.join(' · '),
      });
    }

    if (facts.requirementsTouched.length > 0) {
      workCompleted.unshift({
        testGroup: 'Documentation-Review',
        whatIDid: `Reviewed and documented ${facts.requirementsTouched.length} requirement(s): ${facts.requirementsTouched
          .slice(0, 3)
          .map((r) => r.title)
          .join(', ')}`,
        output: `${facts.requirementsTouched.length} req(s) reviewed`,
      });
    }

    if (facts.retestsCompleted.length > 0) {
      const closedCnt = facts.retestsCompleted.filter((r) => r.status === 'Closed').length;
      const reopenedCnt = facts.retestsCompleted.filter((r) => r.status === 'Reopened').length;
      workCompleted.push({
        testGroup: 'Smoke-Regression',
        whatIDid: `Retested ${facts.retestsCompleted.length} developer fix(es)`,
        output: `${closedCnt} closed · ${reopenedCnt} reopened`,
      });
    }

    // Infer skills automatically from the real Test Groups & actions done today
    const inferredSkills = new Set<string>();
    const groupSkillMap: Partial<Record<TestGroupId, string>> = {
      'Frontend-UI': 'UI/UX testing',
      Functional: 'Test case design',
      API: 'API testing',
      Database: 'Database verification',
      'Negative-Validation': 'Negative testing',
      Security: 'Security / RBAC checks',
      Compatibility: 'Cross-browser testing',
      Usability: 'Usability testing',
      Accessibility: 'Accessibility checks',
      Performance: 'Performance testing',
      'Smoke-Regression': 'Regression testing',
      'Documentation-Review': 'Requirement analysis',
    };
    for (const g of groupBucket.keys()) {
      const mapped = groupSkillMap[g];
      if (mapped) inferredSkills.add(mapped);
    }
    if (facts.requirementsTouched.length > 0) inferredSkills.add('Requirement analysis');
    if (facts.testCasesWritten.length > 0) inferredSkills.add('Test case design');
    if (facts.bugsReported.length > 0) inferredSkills.add('Bug reporting');
    if (facts.retestsCompleted.length > 0) inferredSkills.add('Regression testing');

    // Summary sentence built strictly from this single date's numbers
    const summaryParts: string[] = [];
    if (facts.requirementsTouched.length > 0) {
      summaryParts.push(`reviewed ${facts.requirementsTouched.length} requirement(s)`);
    }
    if (facts.testCasesWritten.length > 0) {
      summaryParts.push(`authored ${facts.testCasesWritten.length} test case(s)`);
    }
    if (facts.testResultsExecuted.length > 0) {
      summaryParts.push(
        `executed ${facts.testResultsExecuted.length} test case(s) (${passed} passed, ${failed} failed, ${blocked} blocked)`,
      );
    }
    if (facts.bugsReported.length > 0) {
      summaryParts.push(`logged ${facts.bugsReported.length} bug report(s)`);
    }
    if (facts.retestsCompleted.length > 0) {
      summaryParts.push(`completed ${facts.retestsCompleted.length} retest verification(s)`);
    }

    const scopeText =
      facts.projectsTouched.length > 0
        ? `on ${facts.projectsTouched.join(', ')}`
        : 'in QAizen';

    const summary = hasActivity
      ? `On ${facts.datePrefix}, ${summaryParts.join(', ')} ${scopeText}.`
      : `No QA records were saved or executed on ${facts.datePrefix}.`;

    const questionsGaps = facts.requirementsTouched
      .filter((r) => r.openQuestions)
      .map((r) => `- ${r.id} (${r.title}): ${r.openQuestions}`)
      .join('\n');

    const learnings = facts.lessonsAdded
      .map((l) => `- ${l.title}${l.takeaway ? `: ${l.takeaway}` : ''}`)
      .join('\n');

    const todaysKaizenAction = facts.lessonsAdded[0]?.actionToStandardize || '';
    const todaysKaizenWhy = facts.lessonsAdded[0]?.takeaway || '';

    const planLines: string[] = [];
    if (facts.pendingRetests.length > 0) {
      planLines.push(
        `- Retest ${facts.pendingRetests.length} bug(s) waiting for verification (${facts.pendingRetests
          .slice(0, 3)
          .map((b) => b.id)
          .join(', ')}).`,
      );
    }
    if (failed > 0 && facts.bugsReported.length === 0) {
      planLines.push(`- File structured bug reports for the ${failed} failed test case(s) from today.`);
    }
    if (facts.openBugsCount > 0) {
      planLines.push(`- Follow up on ${facts.openBugsCount} open defect(s) and continue remaining test execution.`);
    }

    const metricsNote = [
      facts.requirementsTouched.length > 0 ? `${facts.requirementsTouched.length} reqs` : null,
      facts.testCasesWritten.length > 0 ? `${facts.testCasesWritten.length} cases written` : null,
      facts.testResultsExecuted.length > 0
        ? `${facts.testResultsExecuted.length} executed (${passed}P/${failed}F/${blocked}B)`
        : null,
      facts.bugsReported.length > 0 ? `${facts.bugsReported.length} bugs reported` : null,
      facts.retestsCompleted.length > 0 ? `${facts.retestsCompleted.length} retests` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const suggestedAchievement = hasActivity
      ? {
          title:
            facts.bugsReported.length > 0
              ? `Identified ${facts.bugsReported.length} defect(s) during ${facts.datePrefix} QA verification`
              : `Completed ${facts.datePrefix} QA testing milestones (${facts.projectsTouched[0] || 'QA'})`,
          situation: `Conducted scheduled QA checks ${scopeText} on ${facts.datePrefix}.`,
          task: `Verify planned scope across ${Math.max(1, groupBucket.size)} test type group(s) and document defects clearly.`,
          action: `Executed QA work covering ${summaryParts.join(', ')}.`,
          result:
            facts.bugsReported.length > 0
              ? `Surfaced ${facts.bugsReported.length} actionable bug(s) (${facts.bugsReported
                  .slice(0, 2)
                  .map((b) => `${b.severity}: ${b.title}`)
                  .join('; ')}) with clear reproduction evidence.`
              : `Delivered verified QA execution results (${passed} passed out of ${facts.testResultsExecuted.length} run) and kept traceability up to date.`,
          metricsNote,
        }
      : null;

    return {
      logDate: facts.datePrefix,
      projectId: projectId ?? null,
      projectLabel: facts.projectLabel,
      buildVersion: facts.buildVersion,
      source: 'offline',
      hasActivity,
      activityCounts: {
        projectsTouched: facts.projectsTouched.length,
        requirementsTouched: facts.requirementsTouched.length,
        testCasesWritten: facts.testCasesWritten.length,
        testCasesExecuted: facts.testResultsExecuted.length,
        passed,
        failed,
        blocked,
        bugsReported: facts.bugsReported.length,
        retestsCompleted: facts.retestsCompleted.length,
        lessonsAdded: facts.lessonsAdded.length,
      },
      summary,
      workCompleted:
        workCompleted.length > 0
          ? workCompleted
          : [{ testGroup: 'Functional', whatIDid: '', output: '' }],
      learnings,
      todaysKaizenAction,
      todaysKaizenWhy,
      questionsGaps,
      skills: Array.from(inferredSkills),
      tools: [],
      planTomorrow: planLines.join('\n'),
      suggestedAchievement,
    };
  }

  async summarizeDailyWithAi(input: {
    logDate: string;
    projectId?: string | null;
    maskSensitive?: boolean;
    maskTerms?: string[];
  }): Promise<DailyAutoDraftResult> {
    this.assertUnlocked();
    const apiKey = this.secretStore.decryptKeyForBackendUse();
    if (!apiKey) {
      throw new Error(
        'No Groq API key saved yet. Paste your key in Settings → AI Assistance, or use "Auto-Fill (Offline)" anytime.',
      );
    }

    const offline = await this.generateDailyDraftOffline(input.logDate, input.projectId);
    if (!offline.hasActivity) {
      throw new Error(
        `No QA records were saved or executed on ${offline.logDate}. Add or run at least one Requirement, Test Case, Test Run, or Bug on that date first.`,
      );
    }

    const facts = await this.collectSingleDayFacts(input.logDate, input.projectId);
    const factsLines = [
      `Date: ${facts.datePrefix}`,
      `Projects worked on today: ${facts.projectsTouched.join(', ') || 'General QA'}`,
      `Build version(s): ${facts.buildVersion || 'N/A'}`,
      `Metrics on ${facts.datePrefix}: ${offline.activityCounts.requirementsTouched} requirements touched, ${offline.activityCounts.testCasesWritten} test cases written, ${offline.activityCounts.testCasesExecuted} executed (${offline.activityCounts.passed} pass, ${offline.activityCounts.failed} fail, ${offline.activityCounts.blocked} blocked), ${offline.activityCounts.bugsReported} bugs reported, ${offline.activityCounts.retestsCompleted} retests completed.`,
      facts.requirementsTouched.length > 0
        ? `Requirements reviewed today:\n${facts.requirementsTouched
            .map(
              (r) =>
                `- [${r.projectTitle}] ${r.id}: ${r.title}${r.openQuestions ? ` (Open Question: ${r.openQuestions})` : ''}`,
            )
            .join('\n')}`
        : '',
      facts.testCasesWritten.length > 0
        ? `Test cases written today:\n${facts.testCasesWritten
            .map((tc) => `- [${tc.projectTitle}] ${tc.id} (${tc.testGroup}): ${tc.title}`)
            .join('\n')}`
        : '',
      facts.testResultsExecuted.length > 0
        ? `Test results executed today:\n${facts.testResultsExecuted
            .map(
              (ex) =>
                `- [${ex.projectTitle}] ${ex.testCaseId} (${ex.testGroup}) -> ${ex.result.toUpperCase()}: ${ex.title}`,
            )
            .join('\n')}`
        : '',
      facts.bugsReported.length > 0
        ? `Bugs reported today:\n${facts.bugsReported
            .map(
              (b) =>
                `- [${b.projectTitle}] ${b.id} (${b.severity} · ${b.testGroup}): ${b.title}`,
            )
            .join('\n')}`
        : '',
      facts.retestsCompleted.length > 0
        ? `Retests completed today:\n${facts.retestsCompleted
            .map((r) => `- [${r.projectTitle}] ${r.id} -> ${r.status}: ${r.title}`)
            .join('\n')}`
        : '',
      facts.lessonsAdded.length > 0
        ? `Lessons recorded today:\n${facts.lessonsAdded
            .map((l) => `- [${l.projectTitle}] ${l.title}: ${l.takeaway}`)
            .join('\n')}`
        : '',
      facts.pendingRetests.length > 0
        ? `Pending retests for tomorrow: ${facts.pendingRetests.map((w) => `${w.id} (${w.title})`).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const aiRes = await this.aiService.summarizeDailyActivity(
      apiKey,
      this.appState.aiModel,
      factsLines,
      input.maskSensitive ?? true,
      input.maskTerms ?? [],
    );

    return {
      ...offline,
      source: 'ai',
      summary: aiRes.summary || offline.summary,
      workCompleted: aiRes.workCompleted.length > 0 ? aiRes.workCompleted : offline.workCompleted,
      learnings: aiRes.learnings || offline.learnings,
      todaysKaizenAction: aiRes.todaysKaizenAction || offline.todaysKaizenAction,
      todaysKaizenWhy: aiRes.todaysKaizenWhy || offline.todaysKaizenWhy,
      questionsGaps: aiRes.questionsGaps || offline.questionsGaps,
      planTomorrow: aiRes.planTomorrow || offline.planTomorrow,
      suggestedAchievement: aiRes.suggestedAchievement || offline.suggestedAchievement,
      redactionsApplied: aiRes.redactionsApplied,
      model: aiRes.model,
    };
  }

  async syncCompletedProjectAchievement(projectId: string): Promise<AchievementRecord> {
    this.assertUnlocked();
    const ws = await this.loadWorkspace(projectId);
    const { db } = await this.getKaizenDb();

    const executedRows = ws.testResults.filter((r) => r.result !== 'not_run');
    const bugsClosedCount = ws.bugs.filter((b) => b.status === 'Closed').length;
    const groupsTested = Array.from(new Set(ws.testCases.map((tc) => tc.testGroup)));
    const periodText =
      ws.project.startDate || ws.project.endDate
        ? ` (${ws.project.startDate || 'start'} to ${ws.project.endDate || 'completion'})`
        : '';

    const existing = db.get<Record<string, unknown>>(
      "SELECT id FROM achievements WHERE scope = 'project' AND project_id = ? AND deleted_at IS NULL",
      [projectId],
    );

    return this.saveGlobalAchievement({
      id: existing ? String(existing.id) : undefined,
      scope: 'project',
      projectId,
      projectLabel: ws.project.title,
      achievementDate: ws.project.endDate || new Date().toISOString().slice(0, 10),
      title: `Completed End-to-End QA: ${ws.project.title}`,
      situation: `Executed structured Quality Assurance on ${ws.project.title}${periodText} covering ${ws.modules.length} module(s) and ${ws.requirements.length} requirement(s) on build ${ws.project.buildVersion || '1.0'}.`,
      task: `Plan, design, and execute test coverage across ${Math.max(1, groupsTested.length)} test type group(s) and verify defect resolutions through retest.`,
      action: `Authored ${ws.testCases.length} reusable test case(s)${groupsTested.length > 0 ? ` (${groupsTested.join(', ')})` : ''}, executed ${executedRows.length} test result(s) across ${ws.testRuns.length} run(s), and documented defect reports with evidence.`,
      result: `Identified ${ws.bugs.length} defect(s) (${bugsClosedCount} verified closed on retest) and delivered a complete QA evaluation summary.`,
      metricsNote: `${ws.modules.length} modules · ${ws.testCases.length} test cases · ${executedRows.length} executed · ${ws.bugs.length} bugs reported · ${bugsClosedCount} closed`,
      visibility: 'portfolio_safe',
    });
  }

  /**
   * Single-pass range breakdown: opens each target project DB ONCE for [start, nextDay(end))
   * and buckets metrics + unlogged activity in memory (O(projects) instead of O(days × projects)).
   */
  async collectDateRangeBreakdown(
    startDate: string,
    endDate: string,
    projectId: string | null = null,
    includeUnloggedActivity = true,
    preloadedMyKaizen?: MyKaizenWorkspaceData,
  ): Promise<{ days: RangeDayBreakdown[]; totals: DailyMetricsSummary }> {
    this.assertUnlocked();
    const start = requireNonEmpty(startDate, 'Start date').slice(0, 10);
    const end = requireNonEmpty(endDate, 'End date').slice(0, 10);
    if (end < start) {
      throw new Error('End Date cannot be earlier than Start Date.');
    }

    const startMs = new Date(`${start}T00:00:00Z`).getTime();
    const endMs = new Date(`${end}T00:00:00Z`).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      throw new Error('Invalid date range.');
    }
    const daySpan = Math.floor((endMs - startMs) / DAY_MS) + 1;
    if (daySpan > 366) {
      throw new Error('Date range cannot exceed 366 days.');
    }

    const endExclusive = nextIsoDay(end);
    const myKaizen = preloadedMyKaizen ?? (await this.loadMyKaizen());
    const logsByDate = new Map<string, DailyLogRecord[]>();
    for (const log of myKaizen.dailyLogs) {
      if (log.logDate < start || log.logDate > end) continue;
      if (projectId && log.projectId !== projectId) continue;
      const arr = logsByDate.get(log.logDate) ?? [];
      arr.push(log);
      logsByDate.set(log.logDate, arr);
    }

    const emptyMetrics = (): DailyMetricsSummary => ({
      requirementsReviewed: 0,
      testCasesWritten: 0,
      testCasesExecuted: 0,
      passed: 0,
      failed: 0,
      blocked: 0,
      bugsCritical: 0,
      bugsHigh: 0,
      bugsMedium: 0,
      bugsLow: 0,
      retestsCompleted: 0,
      evidenceAdded: 0,
    });

    interface DayBucket {
      metrics: DailyMetricsSummary;
      projectsTouched: Set<string>;
      requirementsTouched: Array<{ projectTitle: string; id: string; title: string; openQuestions: string }>;
      testCasesWritten: Array<{ projectTitle: string; id: string; title: string; testGroup: TestGroupId }>;
      testResultsExecuted: Array<{ projectTitle: string; testCaseId: string; title: string; testGroup: TestGroupId; result: string }>;
      bugsReported: Array<{ projectTitle: string; id: string; title: string; severity: string; testGroup: TestGroupId }>;
      retestsCompleted: Array<{ projectTitle: string; id: string; title: string; status: string }>;
      lessonsAdded: Array<{ projectTitle: string; title: string; takeaway: string; actionToStandardize: string }>;
    }

    const buckets = new Map<string, DayBucket>();
    const getBucket = (dt: string): DayBucket => {
      let b = buckets.get(dt);
      if (!b) {
        b = {
          metrics: emptyMetrics(),
          projectsTouched: new Set<string>(),
          requirementsTouched: [],
          testCasesWritten: [],
          testResultsExecuted: [],
          bugsReported: [],
          retestsCompleted: [],
          lessonsAdded: [],
        };
        buckets.set(dt, b);
      }
      return b;
    };

    const allProjects = await this.listProjects();
    const targetProjects = projectId
      ? allProjects.filter((p) => p.id === projectId)
      : allProjects;
    const selectedProj = projectId ? targetProjects[0] : null;
    const combinedBuildVersion =
      selectedProj?.buildVersion ||
      Array.from(new Set(targetProjects.map((p) => p.buildVersion).filter(Boolean))).join(', ');

    const pendingRetestsAll: Array<{ projectTitle: string; id: string; title: string }> = [];
    let openBugsAll = 0;

    for (const p of targetProjects) {
      const { db } = await this.getProjectDb(p.id);

      // 1. Requirements touched in [start, endExclusive)
      const reqRows = db.all<Record<string, unknown>>(
        `SELECT id, title, open_questions, created_at, updated_at FROM requirements
         WHERE deleted_at IS NULL
           AND ((created_at >= ? AND created_at < ?) OR (updated_at >= ? AND updated_at < ?))`,
        [start, endExclusive, start, endExclusive],
      );
      for (const r of reqRows) {
        const dates = new Set<string>();
        const cDay = String(r.created_at ?? '').slice(0, 10);
        const uDay = String(r.updated_at ?? '').slice(0, 10);
        if (cDay >= start && cDay <= end) dates.add(cDay);
        if (uDay >= start && uDay <= end) dates.add(uDay);
        for (const dt of dates) {
          const b = getBucket(dt);
          b.metrics.requirementsReviewed++;
          b.projectsTouched.add(p.title);
          b.requirementsTouched.push({
            projectTitle: p.title,
            id: String(r.id),
            title: String(r.title),
            openQuestions: String(r.open_questions ?? '').trim(),
          });
        }
      }

      // 2. Test cases written
      const tcRows = db.all<Record<string, unknown>>(
        `SELECT id, title, test_group, created_at FROM test_cases
         WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [start, endExclusive],
      );
      for (const tc of tcRows) {
        const dt = String(tc.created_at ?? '').slice(0, 10);
        if (dt < start || dt > end) continue;
        const g = VALID_TEST_GROUPS.has(String(tc.test_group))
          ? (String(tc.test_group) as TestGroupId)
          : 'Functional';
        const b = getBucket(dt);
        b.metrics.testCasesWritten++;
        b.projectsTouched.add(p.title);
        b.testCasesWritten.push({
          projectTitle: p.title,
          id: String(tc.id),
          title: String(tc.title),
          testGroup: g,
        });
      }

      // 3. Test results executed
      const execRows = db.all<Record<string, unknown>>(
        `SELECT tr.test_case_id, tr.result, tr.executed_at, r.run_date, tc.title, tc.test_group
         FROM test_results tr
         INNER JOIN test_runs r ON r.id = tr.run_id AND r.deleted_at IS NULL
         INNER JOIN test_cases tc ON tc.id = tr.test_case_id AND tc.deleted_at IS NULL
         WHERE tr.result != 'not_run'
           AND ((tr.executed_at >= ? AND tr.executed_at < ?) OR (r.run_date >= ? AND r.run_date <= ?))`,
        [start, endExclusive, start, end],
      );
      for (const ex of execRows) {
        const execDay = ex.executed_at ? String(ex.executed_at).slice(0, 10) : '';
        const runDay = String(ex.run_date ?? '').slice(0, 10);
        const dt = execDay >= start && execDay <= end ? execDay : runDay;
        if (dt < start || dt > end) continue;
        const g = VALID_TEST_GROUPS.has(String(ex.test_group))
          ? (String(ex.test_group) as TestGroupId)
          : 'Functional';
        const resStr = String(ex.result);
        const b = getBucket(dt);
        b.metrics.testCasesExecuted++;
        if (resStr === 'pass') b.metrics.passed++;
        else if (resStr === 'fail') b.metrics.failed++;
        else if (resStr === 'blocked') b.metrics.blocked++;
        b.projectsTouched.add(p.title);
        b.testResultsExecuted.push({
          projectTitle: p.title,
          testCaseId: String(ex.test_case_id),
          title: String(ex.title),
          testGroup: g,
          result: resStr,
        });
      }

      // 4. Bugs reported
      const bugRows = db.all<Record<string, unknown>>(
        `SELECT id, title, severity, test_group, created_at FROM bugs
         WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [start, endExclusive],
      );
      for (const bg of bugRows) {
        const dt = String(bg.created_at ?? '').slice(0, 10);
        if (dt < start || dt > end) continue;
        const sev = String(bg.severity ?? 'Medium');
        const g = VALID_TEST_GROUPS.has(String(bg.test_group))
          ? (String(bg.test_group) as TestGroupId)
          : 'Functional';
        const b = getBucket(dt);
        if (sev === 'Critical') b.metrics.bugsCritical++;
        else if (sev === 'High') b.metrics.bugsHigh++;
        else if (sev === 'Medium') b.metrics.bugsMedium++;
        else b.metrics.bugsLow++;
        b.projectsTouched.add(p.title);
        b.bugsReported.push({
          projectTitle: p.title,
          id: String(bg.id),
          title: String(bg.title),
          severity: sev,
          testGroup: g,
        });
      }

      // 5. Retests completed
      const retestRows = db.all<Record<string, unknown>>(
        `SELECT id, title, status, updated_at FROM bugs
         WHERE deleted_at IS NULL AND status IN ('Closed', 'Reopened')
           AND updated_at >= ? AND updated_at < ?`,
        [start, endExclusive],
      );
      for (const rt of retestRows) {
        const dt = String(rt.updated_at ?? '').slice(0, 10);
        if (dt < start || dt > end) continue;
        const b = getBucket(dt);
        b.metrics.retestsCompleted++;
        b.projectsTouched.add(p.title);
        b.retestsCompleted.push({
          projectTitle: p.title,
          id: String(rt.id),
          title: String(rt.title),
          status: String(rt.status),
        });
      }

      // 6. Lessons learned
      const lessonRows = db.all<Record<string, unknown>>(
        `SELECT title, takeaway, action_to_standardize, lesson_date, created_at FROM lessons_learned
         WHERE deleted_at IS NULL
           AND ((lesson_date >= ? AND lesson_date <= ?) OR (created_at >= ? AND created_at < ?))`,
        [start, end, start, endExclusive],
      );
      for (const l of lessonRows) {
        const lDay = String(l.lesson_date ?? '').slice(0, 10);
        const cDay = String(l.created_at ?? '').slice(0, 10);
        const dt = lDay >= start && lDay <= end ? lDay : cDay;
        if (dt < start || dt > end) continue;
        const b = getBucket(dt);
        b.projectsTouched.add(p.title);
        b.lessonsAdded.push({
          projectTitle: p.title,
          title: String(l.title),
          takeaway: String(l.takeaway ?? '').trim(),
          actionToStandardize: String(l.action_to_standardize ?? '').trim(),
        });
      }

      // 7. Evidence added
      const evRows = db.all<{ created_at: string }>(
        `SELECT created_at FROM evidence
         WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?`,
        [start, endExclusive],
      );
      for (const ev of evRows) {
        const dt = String(ev.created_at ?? '').slice(0, 10);
        if (dt < start || dt > end) continue;
        getBucket(dt).metrics.evidenceAdded++;
      }

      if (includeUnloggedActivity) {
        const waitRetest = db.all<Record<string, unknown>>(
          "SELECT id, title FROM bugs WHERE deleted_at IS NULL AND status IN ('Fixed', 'Ready for Retest')",
        );
        for (const w of waitRetest) {
          pendingRetestsAll.push({ projectTitle: p.title, id: String(w.id), title: String(w.title) });
        }
        openBugsAll += Number(
          db.get<{ cnt: number }>(
            "SELECT COUNT(*) as cnt FROM bugs WHERE deleted_at IS NULL AND status NOT IN ('Closed', 'Rejected', 'Duplicate')",
          )?.cnt ?? 0,
        );
      }
    }

    const totals = emptyMetrics();
    const days: RangeDayBreakdown[] = [];

    for (let i = 0; i < daySpan; i++) {
      const dt = new Date(startMs + i * DAY_MS).toISOString().slice(0, 10);
      const savedLogs = logsByDate.get(dt) ?? [];
      const bucket = buckets.get(dt);
      const metrics = bucket ? bucket.metrics : emptyMetrics();
      const hasActivity = Boolean(
        bucket &&
          (bucket.requirementsTouched.length > 0 ||
            bucket.testCasesWritten.length > 0 ||
            bucket.testResultsExecuted.length > 0 ||
            bucket.bugsReported.length > 0 ||
            bucket.retestsCompleted.length > 0 ||
            bucket.lessonsAdded.length > 0),
      );

      if (savedLogs.length === 0 && (!includeUnloggedActivity || !hasActivity)) {
        continue;
      }

      let autoDraft: DailyAutoDraftResult | null = null;
      if (savedLogs.length === 0 && includeUnloggedActivity && bucket) {
        const projectsTouched = Array.from(bucket.projectsTouched);
        const projectLabel = selectedProj
          ? selectedProj.title
          : projectsTouched.length > 0
            ? projectsTouched.join(' + ')
            : '';
        autoDraft = this.buildOfflineDraftFromFacts(
          {
            datePrefix: dt,
            projectLabel,
            buildVersion: combinedBuildVersion,
            projectsTouched,
            requirementsTouched: bucket.requirementsTouched,
            testCasesWritten: bucket.testCasesWritten,
            testResultsExecuted: bucket.testResultsExecuted,
            bugsReported: bucket.bugsReported,
            retestsCompleted: bucket.retestsCompleted,
            lessonsAdded: bucket.lessonsAdded,
            pendingRetests: pendingRetestsAll,
            openBugsCount: openBugsAll,
          },
          projectId,
        );
        if (!autoDraft.hasActivity) continue;
      }

      totals.requirementsReviewed += metrics.requirementsReviewed;
      totals.testCasesWritten += metrics.testCasesWritten;
      totals.testCasesExecuted += metrics.testCasesExecuted;
      totals.passed += metrics.passed;
      totals.failed += metrics.failed;
      totals.blocked += metrics.blocked;
      totals.bugsCritical += metrics.bugsCritical;
      totals.bugsHigh += metrics.bugsHigh;
      totals.bugsMedium += metrics.bugsMedium;
      totals.bugsLow += metrics.bugsLow;
      totals.retestsCompleted += metrics.retestsCompleted;
      totals.evidenceAdded += metrics.evidenceAdded;

      days.push({
        logDate: dt,
        savedLogs,
        autoDraft,
        metrics,
      });
    }

    return { days, totals };
  }

  async saveGlobalWeeklyReview(input: SaveWeeklyReviewInput): Promise<WeeklyReviewRecord> {
    this.assertUnlocked();
    const weekStart = requireNonEmpty(input.weekStart, 'Week start').slice(0, 10);
    const weekEnd = requireNonEmpty(input.weekEnd, 'Week end').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'confidential', 'Visibility');
    const { db } = await this.getKaizenDb();
    const now = nowIso();

    if (input.id) {
      db.run(
        `UPDATE weekly_reviews
         SET week_start = ?, week_end = ?, visibility = ?, highlights = ?, what_went_wrong = ?,
             do_differently = ?, next_week_change = ?, feedback_received = ?, next_week_goals = ?, updated_at = ?
         WHERE id = ?`,
        [
          weekStart,
          weekEnd,
          visibility,
          (input.highlights ?? '').trim(),
          (input.whatWentWrong ?? '').trim(),
          (input.doDifferently ?? '').trim(),
          (input.nextWeekChange ?? '').trim(),
          (input.feedbackReceived ?? '').trim(),
          (input.nextWeekGoals ?? '').trim(),
          now,
          input.id,
        ],
      );
      return this.mapWeeklyReview(db.get('SELECT * FROM weekly_reviews WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO weekly_reviews (
        id, week_start, week_end, visibility, highlights, what_went_wrong,
        do_differently, next_week_change, feedback_received, next_week_goals, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        weekStart,
        weekEnd,
        visibility,
        (input.highlights ?? '').trim(),
        (input.whatWentWrong ?? '').trim(),
        (input.doDifferently ?? '').trim(),
        (input.nextWeekChange ?? '').trim(),
        (input.feedbackReceived ?? '').trim(),
        (input.nextWeekGoals ?? '').trim(),
        now,
        now,
      ],
    );
    return this.mapWeeklyReview(db.get('SELECT * FROM weekly_reviews WHERE id = ?', [id])!);
  }

  async attachGlobalEvidenceFiles(
    linkedId: string,
    sourcePaths: string[],
    description = '',
    portfolioSafe = false,
    linkedType: 'log_entry' | 'achievement' = 'log_entry',
  ): Promise<EvidenceRecord[]> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const safeRecordDir = sanitizeFilename(linkedId);
    const destDir = path.join(rootDir, 'evidence', safeRecordDir);
    fs.mkdirSync(destDir, { recursive: true });

    const created: EvidenceRecord[] = [];
    const now = nowIso();

    db.transaction(() => {
      for (const srcPath of sourcePaths) {
        if (!fs.existsSync(srcPath)) continue;
        const stat = fs.statSync(srcPath);
        if (!stat.isFile()) continue;

        const id = makeUuid();
        const originalName = path.basename(srcPath);
        const rawBytes = fs.readFileSync(srcPath);
        const detectedMime = detectMimeType(srcPath);
        const optimized = optimizeAttachedImage(rawBytes, detectedMime);
        const safeBase = sanitizeFilename(originalName);
        const finalSafeName = optimized.extensionOverride
          ? `${safeBase.replace(/\.[^.]+$/, '')}${optimized.extensionOverride}`
          : safeBase;
        const storedFilename = `${Date.now()}-${id.slice(0, 8)}-${finalSafeName}`;
        const destAbsPath = path.join(destDir, storedFilename);
        this.vault.writeFileEncryptedAtomic(destAbsPath, optimized.buffer);
        invalidateMediaPath(destAbsPath);
        const storedRelPath = path.posix.join('evidence', safeRecordDir, storedFilename);
        const mimeType = optimized.mimeType;

        db.run(
          `INSERT INTO evidence (
            id, linked_type, linked_id, original_name, stored_rel_path, mime_type, size_bytes, description, portfolio_safe, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            linkedType,
            linkedId,
            originalName,
            storedRelPath,
            mimeType,
            optimized.buffer.length,
            description.trim(),
            portfolioSafe ? 1 : 0,
            now,
          ],
        );
        created.push(this.mapEvidence(db.get('SELECT * FROM evidence WHERE id = ?', [id])!));
      }
    });

    return created;
  }

  async updateGlobalEvidenceMeta(
    evidenceId: string,
    patch: { description?: string; portfolioSafe?: boolean },
  ): Promise<EvidenceRecord> {
    this.assertUnlocked();
    const { db } = await this.getKaizenDb();
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');

    db.run('UPDATE evidence SET description = ?, portfolio_safe = ? WHERE id = ?', [
      patch.description !== undefined ? patch.description.trim() : String(existing.description ?? ''),
      patch.portfolioSafe !== undefined ? (patch.portfolioSafe ? 1 : 0) : Number(existing.portfolio_safe ?? 0),
      evidenceId,
    ]);
    return this.mapEvidence(db.get('SELECT * FROM evidence WHERE id = ?', [evidenceId])!);
  }

  async removeGlobalEvidence(evidenceId: string): Promise<void> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) return;
    const absPath = path.resolve(rootDir, String(existing.stored_rel_path));
    if (absPath.startsWith(path.resolve(rootDir)) && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
      invalidateMediaPath(absPath);
    }
    db.run('DELETE FROM evidence WHERE id = ?', [evidenceId]);
  }

  async resolveGlobalEvidencePath(evidenceId: string): Promise<string> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');
    const absPath = path.resolve(rootDir, String(existing.stored_rel_path));
    if (!absPath.startsWith(path.resolve(rootDir))) {
      throw new Error('Invalid evidence path.');
    }
    return absPath;
  }

  async resolveGlobalEvidenceOpenablePath(evidenceId: string): Promise<string> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');
    const absPath = path.resolve(rootDir, String(existing.stored_rel_path));
    if (!absPath.startsWith(path.resolve(rootDir)) || !fs.existsSync(absPath)) {
      throw new Error('Evidence file not found on disk.');
    }
    return this.materializeTempIfEncrypted(absPath, String(existing.original_name));
  }

  async getGlobalEvidencePreview(
    evidenceId: string,
    variant: MediaPreviewVariant = 'thumb',
  ): Promise<EvidencePreviewResult> {
    this.assertUnlocked();
    const { db, rootDir } = await this.getKaizenDb();
    const existing = db.get<Record<string, unknown>>('SELECT * FROM evidence WHERE id = ?', [
      evidenceId,
    ]);
    if (!existing) throw new Error('Evidence item not found.');
    const mimeType = String(existing.mime_type ?? 'application/octet-stream');
    const fileName = String(existing.original_name);
    const sizeBytes = Number(existing.size_bytes ?? 0);
    const absPath = path.resolve(rootDir, String(existing.stored_rel_path));
    const dataUrl = loadCachedImageDataUrl(absPath, mimeType, variant, this.vault);
    return { mimeType, dataUrl, fileName, sizeBytes };
  }

  // --- Phase 2: Daily Logs, Auto Metrics, Achievements, Kaizen Ideas & Weekly Hansei ---
  async getDailyMetrics(projectId: string, logDate: string): Promise<DailyMetricsSummary> {
    this.assertUnlocked();
    const datePrefix = requireNonEmpty(logDate, 'Log date').slice(0, 10);
    const nextDay = nextIsoDay(datePrefix);
    const { db } = await this.getProjectDb(projectId);

    const countOf = (sql: string, params: string[]) =>
      Number(db.get<{ cnt: number }>(sql, params)?.cnt ?? 0);

    const requirementsReviewed = countOf(
      `SELECT COUNT(*) as cnt FROM requirements
       WHERE deleted_at IS NULL
         AND ((created_at >= ? AND created_at < ?) OR (updated_at >= ? AND updated_at < ?))`,
      [datePrefix, nextDay, datePrefix, nextDay],
    );
    const testCasesWritten = countOf(
      'SELECT COUNT(*) as cnt FROM test_cases WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?',
      [datePrefix, nextDay],
    );

    const resultRows = db.all<{ result: string }>(
      `SELECT tr.result FROM test_results tr
       INNER JOIN test_runs r ON r.id = tr.run_id AND r.deleted_at IS NULL
       WHERE tr.result != 'not_run'
         AND ((tr.executed_at >= ? AND tr.executed_at < ?) OR r.run_date = ?)`,
      [datePrefix, nextDay, datePrefix],
    );
    const passed = resultRows.filter((r) => r.result === 'pass').length;
    const failed = resultRows.filter((r) => r.result === 'fail').length;
    const blocked = resultRows.filter((r) => r.result === 'blocked').length;
    const testCasesExecuted = resultRows.length;

    const bugRows = db.all<{ severity: string }>(
      'SELECT severity FROM bugs WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?',
      [datePrefix, nextDay],
    );
    const bugsCritical = bugRows.filter((b) => b.severity === 'Critical').length;
    const bugsHigh = bugRows.filter((b) => b.severity === 'High').length;
    const bugsMedium = bugRows.filter((b) => b.severity === 'Medium').length;
    const bugsLow = bugRows.filter((b) => b.severity === 'Low').length;

    const retestsCompleted = countOf(
      `SELECT COUNT(*) as cnt FROM bugs
       WHERE deleted_at IS NULL AND status IN ('Closed', 'Reopened')
         AND updated_at >= ? AND updated_at < ?`,
      [datePrefix, nextDay],
    );

    const evidenceAdded = countOf(
      'SELECT COUNT(*) as cnt FROM evidence WHERE deleted_at IS NULL AND created_at >= ? AND created_at < ?',
      [datePrefix, nextDay],
    );

    return {
      requirementsReviewed,
      testCasesWritten,
      testCasesExecuted,
      passed,
      failed,
      blocked,
      bugsCritical,
      bugsHigh,
      bugsMedium,
      bugsLow,
      retestsCompleted,
      evidenceAdded,
    };
  }

  async saveDailyLog(projectId: string, input: SaveDailyLogInput): Promise<DailyLogRecord> {
    this.assertUnlocked();
    const logDate = requireNonEmpty(input.logDate, 'Log date').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'confidential', 'Visibility');
    const hours =
      typeof input.hours === 'number' && Number.isFinite(input.hours)
        ? Math.max(0, Math.min(24, input.hours))
        : 8;
    const workRows = (input.workCompleted ?? [])
      .filter((row) => row.whatIDid.trim() || row.output.trim())
      .map((row) => ({
        testGroup: assertTestGroup(row.testGroup),
        whatIDid: row.whatIDid.trim(),
        output: row.output.trim(),
      }));
    const skills = Array.from(new Set((input.skills ?? []).map((s) => s.trim()).filter(Boolean)));
    const tools = Array.from(new Set((input.tools ?? []).map((t) => t.trim()).filter(Boolean)));

    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    const existing = input.id
      ? db.get<Record<string, unknown>>('SELECT * FROM daily_logs WHERE id = ?', [input.id])
      : db.get<Record<string, unknown>>(
          'SELECT * FROM daily_logs WHERE log_date = ? AND deleted_at IS NULL',
          [logDate],
        );

    if (existing) {
      const id = String(existing.id);
      db.run(
        `UPDATE daily_logs
         SET log_date = ?, build_version = ?, hours = ?, visibility = ?, summary = ?,
             work_completed_json = ?, learnings = ?, todays_kaizen_action = ?, todays_kaizen_why = ?,
             questions_gaps = ?, skills_json = ?, tools_json = ?, plan_tomorrow = ?, updated_at = ?
         WHERE id = ?`,
        [
          logDate,
          (input.buildVersion ?? '').trim(),
          hours,
          visibility,
          (input.summary ?? '').trim(),
          JSON.stringify(workRows),
          (input.learnings ?? '').trim(),
          (input.todaysKaizenAction ?? '').trim(),
          (input.todaysKaizenWhy ?? '').trim(),
          (input.questionsGaps ?? '').trim(),
          JSON.stringify(skills),
          JSON.stringify(tools),
          (input.planTomorrow ?? '').trim(),
          now,
          id,
        ],
      );
      return this.mapDailyLog(db.get('SELECT * FROM daily_logs WHERE id = ?', [id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO daily_logs (
        id, log_date, build_version, hours, visibility, summary, work_completed_json,
        learnings, todays_kaizen_action, todays_kaizen_why, questions_gaps,
        skills_json, tools_json, plan_tomorrow, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        logDate,
        (input.buildVersion ?? '').trim(),
        hours,
        visibility,
        (input.summary ?? '').trim(),
        JSON.stringify(workRows),
        (input.learnings ?? '').trim(),
        (input.todaysKaizenAction ?? '').trim(),
        (input.todaysKaizenWhy ?? '').trim(),
        (input.questionsGaps ?? '').trim(),
        JSON.stringify(skills),
        JSON.stringify(tools),
        (input.planTomorrow ?? '').trim(),
        now,
        now,
      ],
    );
    return this.mapDailyLog(db.get('SELECT * FROM daily_logs WHERE id = ?', [id])!);
  }

  async saveAchievement(projectId: string, input: SaveAchievementInput): Promise<AchievementRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Achievement title');
    const achievementDate = requireNonEmpty(input.achievementDate, 'Achievement date').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'confidential', 'Visibility');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM achievements WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Achievement not found.');
      db.run(
        `UPDATE achievements
         SET log_entry_id = ?, achievement_date = ?, title = ?, situation = ?, task = ?, action = ?, result = ?, metrics_note = ?, visibility = ?, updated_at = ?
         WHERE id = ?`,
        [
          input.logEntryId ?? null,
          achievementDate,
          title,
          (input.situation ?? '').trim(),
          (input.task ?? '').trim(),
          (input.action ?? '').trim(),
          (input.result ?? '').trim(),
          (input.metricsNote ?? '').trim(),
          visibility,
          now,
          input.id,
        ],
      );
      return this.mapAchievement(db.get('SELECT * FROM achievements WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO achievements (
        id, log_entry_id, achievement_date, title, situation, task, action, result, metrics_note, visibility, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        input.logEntryId ?? null,
        achievementDate,
        title,
        (input.situation ?? '').trim(),
        (input.task ?? '').trim(),
        (input.action ?? '').trim(),
        (input.result ?? '').trim(),
        (input.metricsNote ?? '').trim(),
        visibility,
        now,
        now,
      ],
    );
    return this.mapAchievement(db.get('SELECT * FROM achievements WHERE id = ?', [id])!);
  }

  async saveKaizenIdea(projectId: string, input: SaveKaizenIdeaInput): Promise<KaizenIdeaRecord> {
    this.assertUnlocked();
    const idea = requireNonEmpty(input.idea, 'Kaizen idea');
    const status = assertOneOf(input.status, KAIZEN_IDEA_STATUSES, 'Trying', 'Kaizen status');
    const ideaDate = (input.ideaDate ?? '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM kaizen_ideas WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Kaizen idea not found.');
      db.run(
        'UPDATE kaizen_ideas SET idea_date = ?, idea = ?, reason = ?, status = ?, result_note = ?, updated_at = ? WHERE id = ?',
        [
          ideaDate,
          idea,
          (input.reason ?? '').trim(),
          status,
          (input.resultNote ?? '').trim(),
          now,
          input.id,
        ],
      );
      return this.mapKaizenIdea(db.get('SELECT * FROM kaizen_ideas WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      'INSERT INTO kaizen_ideas (id, idea_date, idea, reason, status, result_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, ideaDate, idea, (input.reason ?? '').trim(), status, (input.resultNote ?? '').trim(), now, now],
    );
    return this.mapKaizenIdea(db.get('SELECT * FROM kaizen_ideas WHERE id = ?', [id])!);
  }

  async saveWeeklyReview(projectId: string, input: SaveWeeklyReviewInput): Promise<WeeklyReviewRecord> {
    this.assertUnlocked();
    const weekStart = requireNonEmpty(input.weekStart, 'Week start').slice(0, 10);
    const weekEnd = requireNonEmpty(input.weekEnd, 'Week end').slice(0, 10);
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'confidential', 'Visibility');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      db.run(
        `UPDATE weekly_reviews
         SET week_start = ?, week_end = ?, visibility = ?, highlights = ?, what_went_wrong = ?,
             do_differently = ?, next_week_change = ?, feedback_received = ?, next_week_goals = ?, updated_at = ?
         WHERE id = ?`,
        [
          weekStart,
          weekEnd,
          visibility,
          (input.highlights ?? '').trim(),
          (input.whatWentWrong ?? '').trim(),
          (input.doDifferently ?? '').trim(),
          (input.nextWeekChange ?? '').trim(),
          (input.feedbackReceived ?? '').trim(),
          (input.nextWeekGoals ?? '').trim(),
          now,
          input.id,
        ],
      );
      return this.mapWeeklyReview(db.get('SELECT * FROM weekly_reviews WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO weekly_reviews (
        id, week_start, week_end, visibility, highlights, what_went_wrong,
        do_differently, next_week_change, feedback_received, next_week_goals, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        weekStart,
        weekEnd,
        visibility,
        (input.highlights ?? '').trim(),
        (input.whatWentWrong ?? '').trim(),
        (input.doDifferently ?? '').trim(),
        (input.nextWeekChange ?? '').trim(),
        (input.feedbackReceived ?? '').trim(),
        (input.nextWeekGoals ?? '').trim(),
        now,
        now,
      ],
    );
    return this.mapWeeklyReview(db.get('SELECT * FROM weekly_reviews WHERE id = ?', [id])!);
  }

  // --- Phase 4 & 5: Intake Questionnaire, Documents, Milestones & Lessons Learned ---
  async saveIntake(projectId: string, input: SaveIntakeInput): Promise<IntakeRecord> {
    this.assertUnlocked();
    const { db } = await this.getProjectDb(projectId);
    const current = this.ensureAndGetIntake(db, projectId);
    const mergedDeliverables: IntakeDeliverables = {
      ...current.deliverables,
      ...(input.deliverables ?? {}),
    };
    const now = nowIso();

    db.run(
      `UPDATE project_intake
       SET system_readiness = ?, integrations_summary = ?, reports_dashboards_summary = ?,
           deliverables_json = ?, supported_browsers_devices = ?, non_functional_scope = ?,
           known_bugs_or_skipped = ?, build_delivery_process = ?, exit_criteria = ?,
           developer_contact_sla = ?, defense_or_submission_date = ?, scope_agreement_notes = ?,
           updated_at = ?
       WHERE project_id = ?`,
      [
        input.systemReadiness !== undefined ? input.systemReadiness.trim() : current.systemReadiness,
        input.integrationsSummary !== undefined ? input.integrationsSummary.trim() : current.integrationsSummary,
        input.reportsDashboardsSummary !== undefined
          ? input.reportsDashboardsSummary.trim()
          : current.reportsDashboardsSummary,
        JSON.stringify(mergedDeliverables),
        input.supportedBrowsersDevices !== undefined
          ? input.supportedBrowsersDevices.trim()
          : current.supportedBrowsersDevices,
        input.nonFunctionalScope !== undefined ? input.nonFunctionalScope.trim() : current.nonFunctionalScope,
        input.knownBugsOrSkipped !== undefined ? input.knownBugsOrSkipped.trim() : current.knownBugsOrSkipped,
        input.buildDeliveryProcess !== undefined ? input.buildDeliveryProcess.trim() : current.buildDeliveryProcess,
        input.exitCriteria !== undefined ? input.exitCriteria.trim() : current.exitCriteria,
        input.developerContactSla !== undefined ? input.developerContactSla.trim() : current.developerContactSla,
        input.defenseOrSubmissionDate !== undefined
          ? input.defenseOrSubmissionDate.trim()
          : current.defenseOrSubmissionDate,
        input.scopeAgreementNotes !== undefined ? input.scopeAgreementNotes.trim() : current.scopeAgreementNotes,
        now,
        projectId,
      ],
    );

    return this.ensureAndGetIntake(db, projectId);
  }

  async saveDocumentItem(projectId: string, input: SaveDocumentItemInput): Promise<DocumentItemRecord> {
    this.assertUnlocked();
    const name = requireNonEmpty(input.name, 'Document name');
    const status = assertOneOf(input.status, DOCUMENT_STATUSES, 'Missing', 'Document status');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM document_items WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Document item not found.');
      db.run('UPDATE document_items SET name = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?', [
        name,
        status,
        (input.notes ?? '').trim(),
        now,
        input.id,
      ]);
      return this.mapDocumentItem(db.get('SELECT * FROM document_items WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      'INSERT INTO document_items (id, name, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, name, status, (input.notes ?? '').trim(), now, now],
    );
    return this.mapDocumentItem(db.get('SELECT * FROM document_items WHERE id = ?', [id])!);
  }

  async saveMilestone(projectId: string, input: SaveMilestoneInput): Promise<MilestoneRecord> {
    this.assertUnlocked();
    const name = requireNonEmpty(input.name, 'Milestone name');
    const status = assertOneOf(input.status, MILESTONE_STATUSES, 'Upcoming', 'Milestone status');
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM milestones WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Milestone not found.');
      db.run(
        'UPDATE milestones SET name = ?, target_date = ?, status = ?, notes = ?, updated_at = ? WHERE id = ?',
        [name, (input.targetDate ?? '').trim(), status, (input.notes ?? '').trim(), now, input.id],
      );
      return this.mapMilestone(db.get('SELECT * FROM milestones WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      'INSERT INTO milestones (id, name, target_date, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, (input.targetDate ?? '').trim(), status, (input.notes ?? '').trim(), now, now],
    );
    return this.mapMilestone(db.get('SELECT * FROM milestones WHERE id = ?', [id])!);
  }

  async saveLessonLearned(projectId: string, input: SaveLessonLearnedInput): Promise<LessonLearnedRecord> {
    this.assertUnlocked();
    const title = requireNonEmpty(input.title, 'Lesson title');
    const category = assertOneOf(input.category, LESSON_CATEGORIES, 'Testing Technique', 'Lesson category');
    const visibility = assertOneOf(input.visibility, VISIBILITY_OPTIONS, 'portfolio_safe', 'Visibility');
    const lessonDate = (input.lessonDate ?? '').trim().slice(0, 10) || new Date().toISOString().slice(0, 10);
    const { db } = await this.getProjectDb(projectId);
    const now = nowIso();

    if (input.id) {
      const existing = db.get('SELECT id FROM lessons_learned WHERE id = ?', [input.id]);
      if (!existing) throw new Error('Lesson not found.');
      db.run(
        `UPDATE lessons_learned
         SET lesson_date = ?, category = ?, title = ?, what_happened = ?, takeaway = ?, action_to_standardize = ?, visibility = ?, updated_at = ?
         WHERE id = ?`,
        [
          lessonDate,
          category,
          title,
          (input.whatHappened ?? '').trim(),
          (input.takeaway ?? '').trim(),
          (input.actionToStandardize ?? '').trim(),
          visibility,
          now,
          input.id,
        ],
      );
      return this.mapLessonLearned(db.get('SELECT * FROM lessons_learned WHERE id = ?', [input.id])!);
    }

    const id = makeUuid();
    db.run(
      `INSERT INTO lessons_learned (
        id, lesson_date, category, title, what_happened, takeaway, action_to_standardize, visibility, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        lessonDate,
        category,
        title,
        (input.whatHappened ?? '').trim(),
        (input.takeaway ?? '').trim(),
        (input.actionToStandardize ?? '').trim(),
        visibility,
        now,
        now,
      ],
    );
    return this.mapLessonLearned(db.get('SELECT * FROM lessons_learned WHERE id = ?', [id])!);
  }

  // --- Fictional Sample Project (matches Daily_Achievements_Log.md Section 12) ---
  async seedSampleProject(): Promise<ProjectSummary> {
    this.assertUnlocked();
    const project = await this.createProject({
      title: 'Sample Records System (Fictional)',
      purpose:
        'Fictional demonstration web application for testing resident registration, certificate requests, and role-based access control.',
      environment: 'Staging',
      url: 'https://staging.sample-records.example',
      buildVersion: '1.2',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      targetDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      status: 'Active',
      groupsInScope: [
        'Frontend-UI',
        'Functional',
        'API',
        'Database',
        'Negative-Validation',
        'Security',
        'Smoke-Regression',
      ],
    });

    const { db: projDb } = await this.getProjectDb(project.id);
    const { db: kzDb } = await this.getKaizenDb();
    await projDb.deferSaves(() =>
      kzDb.deferSaves(async () => {
        const regMod = await this.createModule(project.id, {
      name: 'Resident Registration',
      description: 'New resident profile creation, validation rules, and profile lookup.',
    });
    const certMod = await this.createModule(project.id, {
      name: 'Certificate Requests',
      description: 'Resident request submission, staff review, and approval workflow.',
    });
    const adminMod = await this.createModule(project.id, {
      name: 'Admin & Access Control',
      description: 'User authentication, session expiry, and role-based permissions.',
    });

    const { role: adminRole } = await this.createRole(project.id, {
      name: 'Admin',
      testAccountStatus: 'Received',
      notes: 'Full access to all modules and system settings.',
    });
    const { role: staffRole } = await this.createRole(project.id, {
      name: 'Staff',
      testAccountStatus: 'Received',
      notes: 'Can register residents and process certificate requests.',
    });
    const { role: residentRole } = await this.createRole(project.id, {
      name: 'Resident',
      testAccountStatus: 'Pending',
      notes: 'Self-service portal role; awaiting staging seed account.',
    });

    const req1 = await this.createRequirement(project.id, {
      moduleId: regMod.id,
      title: 'Resident registration form validation',
      description: 'Staff can create a resident record with required personal details and valid formats.',
      acceptanceCriteria:
        '1. Full name, birthdate, and address are required.\n2. Invalid email/phone formats show clear inline messages.\n3. Saved record persists accurately in the database.',
      clarityFlag: 'Needs Clarification',
      openQuestions: 'Does the system allow duplicate resident names with the same birthdate?',
    });

    const req2 = await this.createRequirement(project.id, {
      moduleId: certMod.id,
      title: 'Certificate request approval flow',
      description: 'Staff reviews pending certificate requests and approves or returns them.',
      acceptanceCriteria:
        '1. Pending request transitions to Approved.\n2. Already-approved requests cannot be approved a second time.',
      clarityFlag: 'Clear',
      openQuestions: '',
    });

    const req3 = await this.createRequirement(project.id, {
      moduleId: adminMod.id,
      title: 'Role-based API access enforcement',
      description: 'Protected endpoints verify caller role before returning sensitive records.',
      acceptanceCriteria:
        '1. Unauthorized roles receive HTTP 403 Forbidden.\n2. Expired or missing tokens receive HTTP 401.',
      clarityFlag: 'Clear',
      openQuestions: '',
    });

    const tc1 = await this.createTestCase(project.id, {
      title: 'Verify registration form buttons and field layout',
      requirementId: req1.id,
      moduleId: regMod.id,
      roleId: staffRole.id,
      testGroup: 'Frontend-UI',
      preconditions: 'Signed in as Staff on /residents/new',
      steps: '1. Open Resident Registration form.\n2. Inspect all field labels, buttons, and tab order.\n3. Resize viewport to 1280px and 768px.',
      expectedResult: 'All inputs, labels, and Submit/Cancel buttons remain visible, aligned, and interactive.',
      priority: 'Medium',
      status: 'Reviewed',
    });

    const tc2 = await this.createTestCase(project.id, {
      title: 'Reject registration when required fields are empty',
      requirementId: req1.id,
      moduleId: regMod.id,
      roleId: staffRole.id,
      testGroup: 'Negative-Validation',
      preconditions: 'Signed in as Staff on /residents/new',
      steps: '1. Leave Full Name and Address empty.\n2. Click Save Resident.',
      expectedResult: 'Submission is blocked and clear inline validation messages appear on required fields.',
      priority: 'High',
      status: 'Reviewed',
    });

    const tc3 = await this.createTestCase(project.id, {
      title: 'Handle maximum length text boundary in Full Name field',
      requirementId: req1.id,
      moduleId: regMod.id,
      roleId: staffRole.id,
      testGroup: 'Negative-Validation',
      preconditions: 'Signed in as Staff on /residents/new',
      steps: '1. Enter 100 chars (at limit), 99 chars (below), and 101 chars (above) in Full Name.\n2. Attempt to submit each.',
      expectedResult: '99 and 100 chars succeed; 101 chars shows a length validation error without truncating silently.',
      priority: 'Medium',
      status: 'Ready',
    });

    const tc4 = await this.createTestCase(project.id, {
      title: 'POST /api/residents returns 201 and saves payload',
      requirementId: req1.id,
      moduleId: regMod.id,
      roleId: staffRole.id,
      testGroup: 'API',
      preconditions: 'Valid Staff auth token available',
      steps: '1. Send POST /api/residents with valid fictional resident JSON.\n2. Inspect HTTP status and response body.\n3. Query residents table.',
      expectedResult: 'Returns HTTP 201 Created with generated resident ID; database row matches submitted fields.',
      priority: 'High',
      status: 'Reviewed',
    });

    const tc5 = await this.createTestCase(project.id, {
      title: 'Complete end-to-end certificate request approval',
      requirementId: req2.id,
      moduleId: certMod.id,
      roleId: staffRole.id,
      testGroup: 'Functional',
      preconditions: 'At least one Pending certificate request exists',
      steps: '1. Open Certificate Requests queue.\n2. Select a Pending request.\n3. Click Approve and confirm.',
      expectedResult: 'Status changes to Approved, approval timestamp is stored, and Approve button becomes disabled.',
      priority: 'High',
      status: 'Reviewed',
    });

    const tc6 = await this.createTestCase(project.id, {
      title: 'Block Staff role from accessing Admin records endpoint',
      requirementId: req3.id,
      moduleId: adminMod.id,
      roleId: staffRole.id,
      testGroup: 'Security',
      preconditions: 'Valid Staff session token',
      steps: '1. Send GET /api/admin/audit-logs using Staff token.\n2. Inspect HTTP status code and payload.',
      expectedResult: 'API returns HTTP 403 Forbidden with no audit log data leaked.',
      priority: 'High',
      status: 'Reviewed',
    });

    const tc7 = await this.createTestCase(project.id, {
      title: 'Resident role portal login smoke check',
      requirementId: null,
      moduleId: adminMod.id,
      roleId: residentRole.id,
      testGroup: 'Smoke-Regression',
      preconditions: 'Resident staging account provisioned',
      steps: '1. Navigate to /login.\n2. Enter Resident test credentials.\n3. Verify dashboard loads.',
      expectedResult: 'Resident lands on personal certificate status page with zero console errors.',
      priority: 'High',
      status: 'Ready',
    });

    const tc8 = await this.createTestCase(project.id, {
      title: 'Verify Admin role can export resident directory without data loss',
      requirementId: req1.id,
      moduleId: regMod.id,
      roleId: adminRole.id,
      testGroup: 'Database',
      preconditions: 'At least 20 fictional resident records seeded',
      steps: '1. Trigger directory query as Admin.\n2. Compare count and field values against database query.',
      expectedResult: 'All 20 records match database values including special characters and dates.',
      priority: 'Medium',
      status: 'Draft',
    });

    const run1 = await this.createTestRun(project.id, {
      title: 'Build 1.2 — Registration & Access Verification',
      buildVersion: '1.2',
      runDate: new Date().toISOString().slice(0, 10),
      runType: 'full',
      notes: 'Initial execution on staging build 1.2 covering registration validation, API, and RBAC.',
      testCaseIds: [tc1.id, tc2.id, tc3.id, tc4.id, tc5.id, tc6.id, tc7.id],
    });

    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc1.id, result: 'pass', actualNote: 'UI layout clean at desktop and tablet widths.' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc2.id, result: 'fail', actualNote: 'Form submitted when Full Name contained only spaces.' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc3.id, result: 'fail', actualNote: '101-character name silently truncated without validation message.' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc4.id, result: 'pass', actualNote: 'HTTP 201 returned; DB record verified.' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc5.id, result: 'pass', actualNote: 'Approval flow works; second click prevented.' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc6.id, result: 'fail', actualNote: 'Returned HTTP 200 with partial audit records for Staff token!' });
    await this.setTestResult(project.id, { runId: run1.id, testCaseId: tc7.id, result: 'blocked', actualNote: 'Blocked: Resident test account still Pending in Access Checklist.' });

    await this.createBug(project.id, {
      title: '[Registration] Submit accepts whitespace-only Full Name',
      testCaseId: tc2.id,
      testRunId: run1.id,
      requirementId: req1.id,
      moduleId: regMod.id,
      testGroup: 'Negative-Validation',
      environmentBuild: 'Staging — Build 1.2',
      stepsToReproduce: '1. Open Resident Registration form.\n2. Enter spaces ("   ") in Full Name and valid values in other fields.\n3. Click Save Resident.',
      expectedResult: 'Form trims whitespace and blocks submission with a required-field validation error.',
      actualResult: 'Form accepted whitespace-only Full Name and created an unnamed resident row.',
      severity: 'High',
      priority: 'P1',
      status: 'Ready for Retest',
    });

    await this.createBug(project.id, {
      title: '[Admin API] Staff token receives HTTP 200 on GET /api/admin/audit-logs',
      testCaseId: tc6.id,
      testRunId: run1.id,
      requirementId: req3.id,
      moduleId: adminMod.id,
      testGroup: 'Security',
      environmentBuild: 'Staging — Build 1.2',
      stepsToReproduce: '1. Authenticate as Staff user.\n2. Call GET /api/admin/audit-logs with Staff bearer token.',
      expectedResult: 'Endpoint returns HTTP 403 Forbidden.',
      actualResult: 'Endpoint returned HTTP 200 OK with 10 audit log entries.',
      severity: 'Critical',
      priority: 'P1',
      status: 'Fixed',
    });

    await this.createBug(project.id, {
      title: '[Registration] 101-character Full Name truncates silently instead of showing error',
      testCaseId: tc3.id,
      testRunId: run1.id,
      requirementId: req1.id,
      moduleId: regMod.id,
      testGroup: 'Negative-Validation',
      environmentBuild: 'Staging — Build 1.2',
      stepsToReproduce: '1. Enter 101 characters in Full Name.\n2. Submit registration form.',
      expectedResult: 'Inline validation message warns that maximum length is 100 characters.',
      actualResult: 'Submission succeeds and silently drops the 101st character.',
      severity: 'Medium',
      priority: 'P2',
      status: 'Open',
    });

    // Keep tc8 in draft state to showcase Draft status + untested cell
    void tc8;

    // Seed sample Daily Log, Achievement, and Kaizen Ideas (matches Daily_Achievements_Log.md Sections 12 & 15)
    const today = new Date().toISOString().slice(0, 10);
    const sampleLog = await this.saveDailyLog(project.id, {
      logDate: today,
      buildVersion: '1.2',
      hours: 8,
      visibility: 'portfolio_safe',
      summary:
        'Focused on testing the resident registration module: form behavior, negative validation, and role-based API endpoints on staging build 1.2.',
      workCompleted: [
        {
          testGroup: 'Frontend-UI',
          whatIDid: 'Checked all buttons, field alignment, and responsive widths on the registration form',
          output: '1 UI case executed (Pass)',
        },
        {
          testGroup: 'Negative-Validation',
          whatIDid: 'Tested whitespace-only required fields and boundary-length names (99/100/101 chars)',
          output: '2 cases executed, 2 validation bugs reported',
        },
        {
          testGroup: 'Security',
          whatIDid: 'Tested Admin audit-logs endpoint using a Staff bearer token',
          output: '1 Critical RBAC access bug reported',
        },
      ],
      learnings:
        '- Boundary values for text fields should be checked at the exact limit, one below, and one above.\n- Error messages should be tested for clarity as well as for appearing.',
      todaysKaizenAction:
        'Write the expected result for every negative test case before running it.',
      todaysKaizenWhy:
        'Results are judged against a fixed standard rather than improvised afterward.',
      questionsGaps:
        '- Requirement REQ-001 does not state whether duplicate resident names with the same birthdate are allowed. Raised with the business analyst.',
      skills: ['Test case design', 'Negative testing', 'Boundary testing', 'API testing', 'Bug reporting'],
      tools: ['Browser developer tools', 'API client', 'Screenshot tool'],
      planTomorrow:
        '- Retest fixed Critical RBAC bug (BUG-002) and whitespace validation bug (BUG-001) on build 1.3.\n- Begin remaining certificate request negative cases.',
    });

    await this.saveAchievement(project.id, {
      logEntryId: sampleLog.id,
      achievementDate: today,
      title: 'Uncovered validation & role-based access defects before release',
      situation:
        'The resident registration form and admin audit endpoint were ready for staging verification, with validation rules only partly documented.',
      task: 'Verify invalid input handling and role-based access enforcement on build 1.2.',
      action:
        'Designed and executed negative, boundary, and API role-access test cases covering empty/whitespace inputs, 101-character limits, and unauthorized Staff token requests.',
      result:
        'Identified 3 defects (1 Critical RBAC leak, 1 High validation bypass, 1 Medium silent truncation) with structured reproduction steps before release.',
      metricsNote: '8 test cases written · 7 executed · 3 bugs found (1 Critical, 1 High, 1 Medium)',
      visibility: 'portfolio_safe',
    });

    await this.saveKaizenIdea(project.id, {
      ideaDate: today,
      idea: 'Write the expected result for every negative test case before running it.',
      reason: 'Prevents bias when reviewing actual behavior.',
      status: 'Trying',
      resultNote: 'Applied across registration negative cases today.',
    });

    await this.saveKaizenIdea(project.id, {
      ideaDate: today,
      idea: 'Use one standard bug title format: [Module] Action: what went wrong.',
      reason: 'Makes bug lists scannable for developers and faster to triage.',
      status: 'Adopted',
      resultNote: 'All 3 bugs logged cleanly without follow-up title questions.',
    });

    // Seed Phase 4 Intake answers, Document statuses, Milestones, and Phase 5 Lessons Learned
    await this.saveIntake(project.id, {
      systemReadiness: 'Staging build 1.2 deployed; Resident self-service test account still pending.',
      integrationsSummary: 'Email notification stub (Mailpit on staging); no live payment gateway.',
      reportsDashboardsSummary: 'Admin resident directory export (CSV) and pending certificate queue.',
      deliverables: {
        functionalTesting: true,
        negativeTesting: true,
        uiUxTesting: true,
        testCasesAndResults: true,
        formalBugReports: true,
        signedEvaluation: true,
        retestingRequired: true,
      },
      supportedBrowsersDevices: 'Chrome & Edge latest (Desktop 1280px+), Mobile Chrome (375px+).',
      nonFunctionalScope: 'Basic RBAC security checks and form validation; load testing out of scope.',
      knownBugsOrSkipped: 'PDF certificate watermark feature deferred to build 1.4.',
      buildDeliveryProcess: 'Developers deploy staging updates each evening with release notes.',
      exitCriteria: 'Zero open Critical/High bugs and 100% pass rate on smoke & registration suites.',
      developerContactSla: 'Team chat channel; average response under 2 hours during work hours.',
      defenseOrSubmissionDate: new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10),
      scopeAgreementNotes: 'Fictional sample engagement demonstrating end-to-end QAizen workflow.',
    });

    const loadedDocs = (await this.loadWorkspace(project.id)).documents;
    for (const d of loadedDocs) {
      if (d.name.includes('Functional Requirements') || d.name.includes('UI Mockups')) {
        await this.saveDocumentItem(project.id, { id: d.id, name: d.name, status: 'Received', notes: 'Provided in onboarding folder.' });
      } else if (d.name.includes('Acceptance Criteria') || d.name.includes('API Specification')) {
        await this.saveDocumentItem(project.id, { id: d.id, name: d.name, status: 'Partial', notes: 'Duplicate-name rule and error codes still being clarified.' });
      } else if (d.name.includes('TDD')) {
        await this.saveDocumentItem(project.id, { id: d.id, name: d.name, status: 'N/A', notes: 'Not required for black-box QA pass.' });
      }
    }

    await this.saveMilestone(project.id, {
      name: 'Build 1.2 Initial QA Execution',
      targetDate: today,
      status: 'Done',
      notes: 'Completed registration, API, and RBAC checks.',
    });
    await this.saveMilestone(project.id, {
      name: 'Build 1.3 Fix Retest & Regression',
      targetDate: new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10),
      status: 'In Progress',
      notes: 'Retest BUG-001 and BUG-002 once deployed.',
    });
    await this.saveMilestone(project.id, {
      name: 'Final QA Sign-Off Report',
      targetDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      status: 'Upcoming',
      notes: 'Deliver signed QA evaluation PDF.',
    });

    await this.saveLessonLearned(project.id, {
      lessonDate: today,
      category: 'Testing Technique',
      title: 'Always verify whitespace-only strings on required fields',
      whatHappened: 'Registration form validated empty strings, but accepted three spaces ("   ") and saved an unnamed record.',
      takeaway: 'Client-side required attributes often skip trimming; both UI and API must trim input before validation.',
      actionToStandardize: 'Include whitespace-only input in the standard negative validation checklist for every form.',
      visibility: 'portfolio_safe',
    });

    await this.saveLessonLearned(project.id, {
      lessonDate: today,
      category: 'Environment & Setup',
      title: 'Confirm every user role test account before starting execution',
      whatHappened: 'Smoke test TC-007 was blocked mid-run because the Resident staging account was still pending.',
      takeaway: 'Running the Intake Go/No-Go Readiness Check early exposes missing accounts before execution day.',
      actionToStandardize: 'Review Access Checklist blockers during Intake and follow up 24 hours before test execution.',
      visibility: 'portfolio_safe',
    });

    // Also seed global MyKaizen entries (outside the project, optionally tagged to the sample project)
    const globalSampleLog = await this.saveGlobalDailyLog({
      logDate: today,
      projectId: project.id,
      projectLabel: project.title,
      buildVersion: '1.2',
      hours: 8,
      visibility: 'portfolio_safe',
      summary:
        'Focused on testing the resident registration module: form behavior, negative validation, and role-based API endpoints on staging build 1.2.',
      workCompleted: [
        {
          testGroup: 'Frontend-UI',
          whatIDid: 'Checked all buttons, field alignment, and responsive widths on the registration form',
          output: '1 UI case executed (Pass)',
        },
        {
          testGroup: 'Negative-Validation',
          whatIDid: 'Tested whitespace-only required fields and boundary-length names (99/100/101 chars)',
          output: '2 cases executed, 2 validation bugs reported',
        },
        {
          testGroup: 'Security',
          whatIDid: 'Tested Admin audit-logs endpoint using a Staff bearer token',
          output: '1 Critical RBAC access bug reported',
        },
      ],
      learnings:
        '- Boundary values for text fields should be checked at the exact limit, one below, and one above.\n- Error messages should be tested for clarity as well as for appearing.',
      todaysKaizenAction:
        'Write the expected result for every negative test case before running it.',
      todaysKaizenWhy:
        'Results are judged against a fixed standard rather than improvised afterward.',
      questionsGaps:
        '- Requirement REQ-001 does not state whether duplicate resident names with the same birthdate are allowed. Raised with the business analyst.',
      skills: ['Test case design', 'Negative testing', 'Boundary testing', 'API testing', 'Bug reporting'],
      tools: ['Browser developer tools', 'API client', 'Screenshot tool'],
      planTomorrow:
        '- Retest fixed Critical RBAC bug (BUG-002) and whitespace validation bug (BUG-001) on build 1.3.\n- Begin remaining certificate request negative cases.',
    });

    await this.saveGlobalAchievement({
      scope: 'daily',
      projectId: project.id,
      projectLabel: 'Web-Based Records System (Fictional)',
      logEntryId: globalSampleLog.id,
      achievementDate: today,
      title: 'Uncovered validation & role-based access defects on Build 1.2',
      situation:
        'The resident registration form and admin audit endpoint were ready for staging verification, with validation rules only partly documented.',
      task: 'Verify invalid input handling and role-based access enforcement on build 1.2.',
      action:
        'Designed and executed negative, boundary, and API role-access test cases covering whitespace inputs, 101-character limits, and unauthorized Staff token requests.',
      result:
        'Identified 3 defects (1 Critical RBAC leak, 1 High validation bypass, 1 Medium silent truncation) with structured reproduction steps before release.',
      metricsNote: '8 test cases written · 7 executed · 3 bugs found (1 Critical, 1 High, 1 Medium)',
      visibility: 'portfolio_safe',
    });

    await this.saveGlobalAchievement({
      scope: 'project',
      projectId: project.id,
      projectLabel: 'Web-Based Records System (Fictional)',
      achievementDate: today,
      title: 'End-to-End QA Coverage for Resident Records & Certificates System',
      situation:
        'Led end-to-end manual QA across 3 core modules (Registration, Certificates, Admin Access) and 3 user roles ahead of staging release.',
      task: 'Establish requirements traceability, design multi-group test coverage, execute full test cycles, and track defects through retest.',
      action:
        'Built 8 structured test cases spanning UI, Functional, API, Database, Negative Validation, Security, and Smoke groups; documented requirement gaps and formal bug reports.',
      result:
        'Blocked a Critical unauthorized data-access vulnerability and 2 input validation defects from reaching production, delivering a complete QA evaluation report.',
      metricsNote: '3 modules · 3 roles · 8 test cases · 7 executed · 3 bugs reported · 1 requirement gap clarified',
      visibility: 'portfolio_safe',
    });

    await this.saveGlobalKaizenIdea({
      ideaDate: today,
      idea: 'Write the expected result for every negative test case before running it.',
      reason: 'Prevents bias when reviewing actual behavior.',
      status: 'Trying',
      resultNote: 'Applied across registration negative cases today.',
    });

        await this.saveGlobalKaizenIdea({
          ideaDate: today,
          idea: 'Use one standard bug title format: [Module] Action: what went wrong.',
          reason: 'Makes bug lists scannable for developers and faster to triage.',
          status: 'Adopted',
          resultNote: 'All 3 bugs logged cleanly without follow-up title questions.',
        });
      }),
    );

    return project;
  }

  closeAll(): void {
    for (const db of this.openDbs.values()) {
      try {
        db.close();
      } catch {
        // Ignore close errors on shutdown
      }
    }
    this.openDbs.clear();
    if (this.kaizenDb) {
      try {
        this.kaizenDb.close();
      } catch {
        // Ignore close error on shutdown
      }
      this.kaizenDb = null;
    }
    this.cleanupTempOpenFiles();
  }
}
