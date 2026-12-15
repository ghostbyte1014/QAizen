/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Fingerprint,
  FolderOpen,
  FolderUp,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  APP_NAME,
  COPYRIGHT_NOTICE,
  GROQ_SUGGESTED_MODELS,
  type AppTheme,
} from '@shared/constants';
import {
  AI_CONSENT_NOTICE,
  COPYRIGHT_STATEMENT,
  PRIVACY_SUMMARY,
  TERMS_HEADER,
  TERMS_SECTIONS,
  THIRD_PARTY_NOTICES,
} from '@shared/legal';
import {
  EMPTY_USER_ADDRESS,
  formatProfileFullName,
  normalizeUserAddress,
  parseContactParts,
  validateUserProfileInput,
} from '@shared/profile';
import type {
  AppState,
  ProjectSummary,
  SaveUserProfileInput,
  UserProfileAddress,
} from '@shared/types';

import { AddressCascadingSelect } from '../components/AddressCascadingSelect';
import { PhoneNumberInput } from '../components/PhoneNumberInput';
import { QaizenLogo } from '../components/QaizenLogo';
import { VaultRecoveryModal } from '../components/VaultRecoveryModal';

interface SettingsAboutViewProps {
  appState: AppState;
  activeProject: ProjectSummary | null;
  initialTab?: 'security' | 'profile' | 'ai' | 'backup' | 'about' | 'terms' | 'privacy' | 'notices';
  onStateUpdated: (nextState: AppState) => void;
  onProjectRestored: (projectId: string) => Promise<void>;
  onRequestAiConsentForActiveProject: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const SettingsAboutView: React.FC<SettingsAboutViewProps> = ({
  appState,
  activeProject,
  initialTab = 'security',
  onStateUpdated,
  onProjectRestored,
  onRequestAiConsentForActiveProject,
  onNotify,
}) => {
  const [tab, setTab] = useState<
    'security' | 'profile' | 'ai' | 'backup' | 'about' | 'terms' | 'privacy' | 'notices'
  >(initialTab);
  const [busyAuth, setBusyAuth] = useState(false);

  // Vault Encryption state
  const [vaultModalMode, setVaultModalMode] = useState<'setup' | 'rotate' | null>(null);
  const [verifyKeyDraft, setVerifyKeyDraft] = useState('');
  const [verifyKeyResult, setVerifyKeyResult] = useState<{ matches: boolean; message: string } | null>(null);
  const [exportingKey, setExportingKey] = useState(false);

  // Profile & Role Key state
  const [firstName, setFirstName] = useState(appState.profile.firstName);
  const [middleName, setMiddleName] = useState(appState.profile.middleName);
  const [lastName, setLastName] = useState(appState.profile.lastName);
  const [email, setEmail] = useState(appState.profile.email);
  const initialContact = useMemo(
    () =>
      parseContactParts({
        contactCountryCode: appState.profile.contactCountryCode,
        contactDialCode: appState.profile.contactDialCode,
        contactLocalNumber: appState.profile.contactLocalNumber,
        contactNumber: appState.profile.contactNumber,
      }),
    [appState.profile],
  );
  const [contactCountryCode, setContactCountryCode] = useState(initialContact.contactCountryCode);
  const [contactDialCode, setContactDialCode] = useState(initialContact.contactDialCode);
  const [contactLocalNumber, setContactLocalNumber] = useState(initialContact.contactLocalNumber);
  const [contactNumber, setContactNumber] = useState(initialContact.contactNumber);
  const [address, setAddress] = useState<UserProfileAddress>(() =>
    normalizeUserAddress(appState.profile.address ?? EMPTY_USER_ADDRESS),
  );
  const [organization, setOrganization] = useState(appState.profile.organization);
  const [defaultSupervisor, setDefaultSupervisor] = useState(appState.profile.defaultSupervisorName);
  const [profileAttempted, setProfileAttempted] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [roleKeyDraft, setRoleKeyDraft] = useState('');
  const [applyingRoleKey, setApplyingRoleKey] = useState(false);

  // AI settings state
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [modelInput, setModelInput] = useState(appState.ai.model);

  // Backup/Restore state
  const [backupBusy, setBackupBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setModelInput(appState.ai.model);
  }, [appState.ai.model]);

  useEffect(() => {
    setFirstName(appState.profile.firstName);
    setMiddleName(appState.profile.middleName);
    setLastName(appState.profile.lastName);
    setEmail(appState.profile.email);
    const parsedContact = parseContactParts({
      contactCountryCode: appState.profile.contactCountryCode,
      contactDialCode: appState.profile.contactDialCode,
      contactLocalNumber: appState.profile.contactLocalNumber,
      contactNumber: appState.profile.contactNumber,
    });
    setContactCountryCode(parsedContact.contactCountryCode);
    setContactDialCode(parsedContact.contactDialCode);
    setContactLocalNumber(parsedContact.contactLocalNumber);
    setContactNumber(parsedContact.contactNumber);
    setAddress(normalizeUserAddress(appState.profile.address ?? EMPTY_USER_ADDRESS));
    setOrganization(appState.profile.organization);
    setDefaultSupervisor(appState.profile.defaultSupervisorName);
  }, [appState.profile]);

  const profileDraftInput: SaveUserProfileInput = useMemo(
    () => ({
      firstName,
      middleName,
      lastName,
      email,
      contactCountryCode,
      contactDialCode,
      contactLocalNumber,
      contactNumber,
      address,
      organization,
      defaultSupervisorName: defaultSupervisor,
    }),
    [
      firstName,
      middleName,
      lastName,
      email,
      contactCountryCode,
      contactDialCode,
      contactLocalNumber,
      contactNumber,
      address,
      organization,
      defaultSupervisor,
    ],
  );
  const profileValidation = useMemo(
    () => validateUserProfileInput(profileDraftInput),
    [profileDraftInput],
  );
  const computedAuthorName = useMemo(
    () => formatProfileFullName({ firstName, middleName, lastName }),
    [firstName, middleName, lastName],
  );
  const profileErr = (key: keyof typeof profileValidation.errors): string | null =>
    profileAttempted ? (profileValidation.errors[key] ?? null) : null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileAttempted(true);
    if (!profileValidation.valid) {
      onNotify(profileValidation.firstError || 'Please complete all required profile fields.', true);
      return;
    }
    setSavingProfile(true);
    try {
      const next = await window.qaizen.profile.save(profileDraftInput);
      onStateUpdated(next);
      onNotify(
        `Saved profile for ${next.profile.displayName} (automatically updates report Author Name).`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save profile.', true);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleApplyRoleKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleKeyDraft.trim()) return;
    setApplyingRoleKey(true);
    try {
      const res = await window.qaizen.profile.applyRoleKey(roleKeyDraft);
      onStateUpdated(res.state);
      if (res.ok) {
        setRoleKeyDraft('');
        onNotify(res.message);
      } else {
        onNotify(res.message, true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Role key verification failed.', true);
    } finally {
      setApplyingRoleKey(false);
    }
  };

  const handleVerifyRecoveryKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyKeyDraft.trim()) return;
    try {
      const res = await window.qaizen.vault.verifyRecoveryKey(verifyKeyDraft);
      setVerifyKeyResult(res);
    } catch (err) {
      setVerifyKeyResult({
        matches: false,
        message: err instanceof Error ? err.message : 'Could not verify Recovery Key.',
      });
    }
  };

  const handleExportCurrentRecoveryKey = async () => {
    setExportingKey(true);
    try {
      const res = await window.qaizen.vault.exportCurrentRecoveryKey();
      if (!res.canceled && res.savedPath) {
        onNotify(`Saved Recovery Key copy to ${res.savedPath}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not export Recovery Key.', true);
    } finally {
      setExportingKey(false);
    }
  };

  const handleToggleWindowsAuth = async () => {
    setBusyAuth(true);
    try {
      const target = !appState.auth.requireWindowsAuth;
      const res = await window.qaizen.auth.setConfig({ requireWindowsAuth: target });
      onStateUpdated(res.state);
      if (res.updated) {
        onNotify(
          target ? 'Windows Security lock enabled for QAizen.' : 'Windows Security lock disabled.',
        );
      } else {
        onNotify(res.result?.message || 'Verification cancelled. Setting unchanged.', true);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update Windows Security setting.', true);
    } finally {
      setBusyAuth(false);
    }
  };

  const handleAutoLockChange = async (minutes: number) => {
    try {
      const res = await window.qaizen.auth.setConfig({ autoLockMinutes: minutes });
      onStateUpdated(res.state);
      onNotify(
        minutes === 0
          ? 'Inactivity auto-lock disabled.'
          : `QAizen will auto-lock after ${minutes} minutes of inactivity.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update auto-lock timer.', true);
    }
  };

  const handleThemeChange = async (theme: AppTheme) => {
    const next = await window.qaizen.app.setTheme(theme);
    onStateUpdated(next);
    onNotify(`Switched theme to ${theme === 'dark' ? 'Dark' : 'Warm Paper'}.`);
  };

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKeyDraft.trim()) return;
    setSavingKey(true);
    setTestResult(null);
    try {
      const next = await window.qaizen.ai.saveApiKey(apiKeyDraft);
      // Immediately wipe raw key from renderer memory!
      setApiKeyDraft('');
      onStateUpdated(next);
      onNotify('Groq API key encrypted & hashed locally. Raw key cleared from UI.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save API key.', true);
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteApiKey = async () => {
    const next = await window.qaizen.ai.deleteApiKey();
    setTestResult(null);
    onStateUpdated(next);
    onNotify('Removed saved Groq API key.');
  };

  const handleSaveModel = async (value: string) => {
    if (!value.trim()) return;
    setModelInput(value);
    try {
      const next = await window.qaizen.ai.setModel(value.trim());
      onStateUpdated(next);
      onNotify(`Groq model set to ${value.trim()}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update model.', true);
    }
  };

  const handleTestConnection = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const res = await window.qaizen.ai.testConnection();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection test failed.',
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleToggleProjectAi = async () => {
    if (!activeProject) return;
    const current = appState.ai.projectConsent[activeProject.id];
    if (current?.enabled) {
      const next = await window.qaizen.ai.setProjectEnabled(activeProject.id, false, true);
      onStateUpdated(next);
      onNotify(`Disabled AI assistance for "${activeProject.title}".`);
    } else if (current?.consentedAt) {
      const next = await window.qaizen.ai.setProjectEnabled(activeProject.id, true, true);
      onStateUpdated(next);
      onNotify(`Enabled AI assistance for "${activeProject.title}".`);
    } else {
      onRequestAiConsentForActiveProject();
    }
  };

  const handleBackupProject = async () => {
    if (!activeProject) return;
    setBackupBusy(true);
    try {
      const res = await window.qaizen.backup.exportProject(activeProject.id);
      if (!res.canceled) {
        onNotify(`Backed up ${res.fileCount} files to ${res.backupPath}`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup failed.', true);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreProject = async () => {
    setRestoreBusy(true);
    try {
      const res = await window.qaizen.backup.restoreProject();
      if (!res.canceled && res.project) {
        await onProjectRestored(res.project.id);
        onNotify(`Restored project "${res.project.title}".`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Restore failed.', true);
    } finally {
      setRestoreBusy(false);
    }
  };

  const keyInfo = appState.ai.keyInfo;
  const activeProjectAi = activeProject ? appState.ai.projectConsent[activeProject.id] : null;

  return (
    <div style={{ maxWidth: 940, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'security' ? 'active' : ''}`}
          onClick={() => setTab('security')}
        >
          Security &amp; Encryption
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'profile' ? 'active' : ''}`}
          onClick={() => setTab('profile')}
        >
          Profile &amp; Device
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'ai' ? 'active' : ''}`}
          onClick={() => setTab('ai')}
        >
          AI Assistance (Groq)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'backup' ? 'active' : ''}`}
          onClick={() => setTab('backup')}
        >
          Theme, Backup &amp; Restore
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'about' ? 'active' : ''}`}
          onClick={() => setTab('about')}
        >
          About
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'terms' ? 'active' : ''}`}
          onClick={() => setTab('terms')}
        >
          Terms
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'privacy' ? 'active' : ''}`}
          onClick={() => setTab('privacy')}
        >
          Privacy
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'notices' ? 'active' : ''}`}
          onClick={() => setTab('notices')}
        >
          Third-Party Notices
        </button>
      </div>

      {tab === 'security' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Fingerprint size={17} color="var(--accent)" /> Windows Security App Lock
              </h3>
              <p className="card-subtitle">
                Protect local QA data using Windows Hello (fingerprint, face, PIN) or your Windows account password.
              </p>
            </div>
            {appState.auth.supported && appState.auth.requireWindowsAuth && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.qaizen.auth.lock().then(onStateUpdated)}
              >
                <Lock size={13} /> Lock Now (Ctrl+L)
              </button>
            )}
          </div>

          <div className="alert alert-success" style={{ marginBottom: 16 }}>
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Status:</strong> {appState.auth.availabilityLabel}
              {appState.auth.lastUnlockedAt && (
                <div style={{ fontSize: 11.5, marginTop: 2 }}>
                  Last verified: {new Date(appState.auth.lastUnlockedAt).toLocaleString()}
                </div>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 14px',
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              marginBottom: 12,
              gap: 16,
            }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>
                Require Windows Security (Password / Fingerprint / PIN) to open QAizen
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Enforced in the desktop backend process. Disabling requires fresh Windows Security verification.
                QAizen also locks automatically on Windows Lock Screen or Sleep.
              </div>
            </div>
            <button
              type="button"
              className={`btn ${appState.auth.requireWindowsAuth ? 'btn-primary' : ''}`}
              disabled={!appState.auth.supported || busyAuth}
              onClick={() => void handleToggleWindowsAuth()}
            >
              {busyAuth
                ? 'Verifying...'
                : appState.auth.requireWindowsAuth
                  ? 'Enabled (Click to Disable)'
                  : 'Disabled (Click to Enable)'}
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '12px 14px',
              border: '1px solid var(--border-subtle)',
              borderRadius: 8,
              gap: 16,
            }}
          >
            <div>
              <div style={{ fontWeight: 600 }}>Auto-lock on Inactivity</div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Automatically lock QAizen when your computer has been idle.
              </div>
            </div>
            <select
              className="select"
              style={{ width: 185 }}
              disabled={!appState.auth.requireWindowsAuth}
              value={appState.auth.autoLockMinutes}
              onChange={(e) => void handleAutoLockChange(Number(e.target.value))}
            >
              <option value={0}>Off (Launch / Sleep only)</option>
              <option value={5}>After 5 minutes</option>
              <option value={15}>After 15 minutes</option>
              <option value={30}>After 30 minutes</option>
              <option value={60}>After 60 minutes</option>
            </select>
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <KeyRound size={17} color="var(--accent)" /> At-Rest AES-256-GCM Encryption Vault
              </h3>
              <p className="card-subtitle">
                Encrypt every local <code>project.db</code>, <code>mykaizen.db</code>, <code>registry.json</code>, and
                attached screenshot on disk. Unlocked seamlessly via Windows DPAPI after Windows Hello; keep your
                downloaded Recovery Key offline for PC upgrades or Windows reinstalls.
              </p>
            </div>
            {!appState.vault.enabled ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setVaultModalMode('setup')}
              >
                <Lock size={13} /> Enable Encryption &amp; Download Key
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={exportingKey}
                  onClick={() => void handleExportCurrentRecoveryKey()}
                >
                  <Download size={13} /> {exportingKey ? 'Verifying...' : 'Download Recovery Key Copy'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setVaultModalMode('rotate')}
                >
                  <RefreshCw size={13} /> Rotate Master Key
                </button>
              </div>
            )}
          </div>

          {appState.vault.enabled ? (
            <>
              <div className="alert alert-success" style={{ marginBottom: 14 }}>
                <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                <div style={{ fontSize: 12.5 }}>
                  <strong>Encryption Active:</strong> AES-256-GCM (<code>QENC1</code>) · Working key protected via{' '}
                  <code>{appState.vault.storageMode === 'os_dpapi' ? 'Windows DPAPI (safeStorage)' : 'Local AES-256'}</code>
                  <div className="mono" style={{ fontSize: 11, marginTop: 3 }}>
                    Key Fingerprint: {appState.vault.keyFingerprintSha256?.slice(0, 28)}…
                    {appState.vault.rotatedAt
                      ? ` · Rotated ${new Date(appState.vault.rotatedAt).toLocaleDateString()}`
                      : ''}
                  </div>
                </div>
              </div>

              <form onSubmit={(e) => void handleVerifyRecoveryKey(e)}>
                <div className="field" style={{ marginBottom: 8 }}>
                  <label>Verify Your Saved Recovery Key (optional peace-of-mind check)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input mono"
                      placeholder="Paste QZN-... key to verify it matches your active vault"
                      value={verifyKeyDraft}
                      onChange={(e) => setVerifyKeyDraft(e.target.value)}
                    />
                    <button type="submit" className="btn btn-sm" disabled={!verifyKeyDraft.trim()}>
                      Verify Key
                    </button>
                  </div>
                </div>
                {verifyKeyResult && (
                  <div
                    style={{
                      fontSize: 12.2,
                      color: verifyKeyResult.matches ? 'var(--status-pass)' : 'var(--kaizen-red)',
                      fontWeight: 600,
                    }}
                  >
                    {verifyKeyResult.message}
                  </div>
                )}
              </form>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Status: <strong>Not yet enabled</strong> (local SQLite files and media are currently stored unencrypted in
              your Windows user profile). Click <strong>Enable Encryption &amp; Download Key</strong> above to generate
              your 256-bit Recovery Key and encrypt all existing files transparently.
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <>
          <form className="card" onSubmit={(e) => void handleSaveProfile(e)} noValidate>
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <UserCheck size={17} color="var(--accent)" /> Local QAizen Profile (Cloud-Ready)
                </h3>
                <p className="card-subtitle">
                  Your separated Full Name automatically supplies the <strong>Author Name</strong> and Sign-Off name on
                  all exported PDF reports, and prepares a stable UUID for future Supabase sync.
                </p>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingProfile}>
                <Save size={13} /> {savingProfile ? 'Saving...' : 'Save Profile'}
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
                marginBottom: 10,
                padding: '7px 10px',
                borderRadius: 6,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12,
              }}
            >
              <span>
                <strong>Auto Report Author Name:</strong>{' '}
                {computedAuthorName || <span className="muted">Enter First &amp; Last Name below</span>}
              </span>
              <span className="badge badge-accent">Synced automatically to PDF exports</span>
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>
                  First Name <span className="field-req">*</span>
                </label>
                <input
                  className="input"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="e.g., Juan"
                />
                {profileErr('firstName') && (
                  <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{profileErr('firstName')}</span>
                )}
              </div>
              <div className="field">
                <label>Middle Name (Optional)</label>
                <input
                  className="input"
                  value={middleName}
                  onChange={(e) => setMiddleName(e.target.value)}
                  placeholder="e.g., Reyes"
                />
              </div>
              <div className="field">
                <label>
                  Last Name <span className="field-req">*</span>
                </label>
                <input
                  className="input"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="e.g., Dela Cruz"
                />
                {profileErr('lastName') && (
                  <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{profileErr('lastName')}</span>
                )}
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>
                  Email Address <span className="field-req">*</span>
                </label>
                <input
                  className="input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g., juan.delacruz@example.com"
                />
                {profileErr('email') && (
                  <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{profileErr('email')}</span>
                )}
              </div>
              <PhoneNumberInput
                countryCode={contactCountryCode}
                dialCode={contactDialCode}
                localNumber={contactLocalNumber}
                onChange={(next) => {
                  setContactCountryCode(next.contactCountryCode);
                  setContactDialCode(next.contactDialCode);
                  setContactLocalNumber(next.contactLocalNumber);
                  setContactNumber(next.contactNumber);
                }}
                error={profileErr('contactDialCode') || profileErr('contactNumber')}
                marginBottom={14}
              />
            </div>

            <div
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: 'var(--ink-secondary)',
                margin: '4px 0 8px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span>Address (Dropdown Auto-Fill)</span>
              <span style={{ fontSize: 11, fontWeight: 500, textTransform: 'none', color: 'var(--ink-muted)' }}>
                Country → Region/State → City → Barangay · Postal/ZIP auto-fills
              </span>
            </div>

            <AddressCascadingSelect
              value={address}
              onChange={setAddress}
              errors={profileValidation.errors}
              showErrors={profileAttempted}
            />

            <div className="form-row">
              <div className="field">
                <label>Team / Organization / School (Optional)</label>
                <input
                  className="input"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Optional"
                />
              </div>
              <div className="field">
                <label>Default Supervisor / Reviewer Name (Optional)</label>
                <input
                  className="input"
                  value={defaultSupervisor}
                  onChange={(e) => setDefaultSupervisor(e.target.value)}
                  placeholder="Used when Sign-Off block is enabled"
                />
              </div>
            </div>

            <div
              style={{
                marginTop: 8,
                padding: '11px 13px',
                borderRadius: 8,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Lock size={12} color="var(--accent)" /> Assigned Edition Role:{' '}
                    <span className="badge badge-accent">{appState.profile.roleTitle}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 3 }}>
                    Default role is locked to <strong>Quality Assurance</strong>. Regular users cannot self-change roles;
                    role updates require a signed Developer / System Maintenance Role Key.
                  </div>
                </div>
                <span className="mono muted" style={{ fontSize: 11 }}>
                  Profile ID: {appState.profile.profileId.slice(0, 12)}…
                </span>
              </div>

              <details style={{ marginTop: 8 }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--accent)' }}>
                  Have a Developer / System Maintenance Role Key?
                </summary>
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input
                    className="input mono"
                    placeholder="Paste signed QZN-ROLE.... key from system maintenance"
                    value={roleKeyDraft}
                    onChange={(e) => setRoleKeyDraft(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={applyingRoleKey || !roleKeyDraft.trim()}
                    onClick={(e) => void handleApplyRoleKey(e)}
                  >
                    {applyingRoleKey ? 'Verifying...' : 'Apply Role Key'}
                  </button>
                </div>
              </details>
            </div>
          </form>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Cpu size={17} color="var(--accent)" /> Hashed Windows Device Identity (HWID)
                </h3>
                <p className="card-subtitle">
                  One-way salted SHA-256 hardware fingerprint prepared for future Supabase Trusted Device management.
                  Strictly separate from your AES-256 encryption key so hardware upgrades never lock your data.
                </p>
              </div>
            </div>

            <div className="form-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Device Name</label>
                <div className="input" style={{ background: 'var(--bg-surface-subtle)' }}>
                  {appState.device.deviceName}
                </div>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Device UUID</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <div className="input mono" style={{ background: 'var(--bg-surface-subtle)', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {appState.device.deviceId}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(appState.device.deviceId);
                      onNotify('Copied Device UUID.');
                    }}
                    title="Copy Device UUID"
                  >
                    <Copy size={13} />
                  </button>
                </div>
              </div>
            </div>

            <div className="field" style={{ marginTop: 10, marginBottom: 0 }}>
              <label>Salted SHA-256 Hardware Fingerprint (No Raw Serials Exposed)</label>
              <div className="input mono" style={{ background: 'var(--bg-surface-subtle)', fontSize: 11.5, wordBreak: 'break-all' }}>
                {appState.device.deviceFingerprintHash}
              </div>
            </div>
          </div>
        </>
      )}

      {vaultModalMode && (
        <VaultRecoveryModal
          mode={vaultModalMode}
          onCompleted={(nextState, msg) => {
            setVaultModalMode(null);
            onStateUpdated(nextState);
            onNotify(msg);
          }}
          onClose={() => setVaultModalMode(null)}
        />
      )}

      {tab === 'ai' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <KeyRound size={17} color="var(--accent)" /> Groq API Key (Encrypted &amp; Hashed on Save)
                </h3>
                <p className="card-subtitle">
                  Paste your Groq API key below. QAizen encrypts it locally with Windows DPAPI (<code>safeStorage</code>),
                  stores its SHA-256 fingerprint for display, and never writes plaintext keys to disk, project folders, or exports.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.qaizen.app.openExternalUrl(AI_CONSENT_NOTICE.groqDocsUrl)}
              >
                <ExternalLink size={12} /> Groq Console &amp; Models
              </button>
            </div>

            {keyInfo.hasKey ? (
              <div className="alert alert-success" style={{ flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <strong>
                    <ShieldCheck size={15} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                    API Key Saved ({keyInfo.maskedHint}) · Protection:{' '}
                    {keyInfo.storageMode === 'os_dpapi' ? 'Windows DPAPI (OS Secure Storage)' : 'AES-256-GCM Local'}
                  </strong>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={testingAi}
                      onClick={() => void handleTestConnection()}
                    >
                      <Sparkles size={13} /> {testingAi ? 'Testing...' : 'Test Connection'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => void handleDeleteApiKey()}
                    >
                      <Trash2 size={13} /> Remove Key
                    </button>
                  </div>
                </div>
                <div className="mono" style={{ fontSize: 11.5, wordBreak: 'break-all' }}>
                  SHA-256 Hash: {keyInfo.keyHashSha256}
                </div>
                {keyInfo.savedAt && (
                  <div style={{ fontSize: 11.5 }}>
                    Saved: {new Date(keyInfo.savedAt).toLocaleString()} (raw key is never returned to the UI)
                  </div>
                )}
              </div>
            ) : (
              <div className="alert alert-info">
                No Groq API key saved yet. QAizen works 100% offline without AI.
              </div>
            )}

            {testResult && (
              <div className={`alert ${testResult.ok ? 'alert-success' : 'alert-error'}`}>
                {testResult.message}
              </div>
            )}

            <form onSubmit={(e) => void handleSaveApiKey(e)} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input
                type="password"
                autoComplete="off"
                className="input mono"
                placeholder={keyInfo.hasKey ? 'Paste a new Groq API key to replace...' : 'Paste your Groq API key (gsk_...)...'}
                value={apiKeyDraft}
                onChange={(e) => setApiKeyDraft(e.target.value)}
              />
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!apiKeyDraft.trim() || savingKey}
              >
                <KeyRound size={14} /> {savingKey ? 'Encrypting...' : keyInfo.hasKey ? 'Replace Key' : 'Save & Hash Key'}
              </button>
            </form>

            <div className="form-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Groq Model Preset</label>
                <select
                  className="select"
                  value={
                    GROQ_SUGGESTED_MODELS.some((m) => m.id === modelInput) ? modelInput : '__custom'
                  }
                  onChange={(e) => {
                    if (e.target.value !== '__custom') {
                      void handleSaveModel(e.target.value);
                    }
                  }}
                >
                  {GROQ_SUGGESTED_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value="__custom">Custom model ID...</option>
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Active Model ID (check Groq docs for current models)</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="input mono"
                    value={modelInput}
                    onChange={(e) => setModelInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!modelInput.trim() || modelInput === appState.ai.model}
                    onClick={() => void handleSaveModel(modelInput)}
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Per-Project AI Opt-In</h3>
                <p className="card-subtitle">
                  AI stays off by default for each project and requires explicit consent before the first request.
                </p>
              </div>
            </div>
            {!activeProject ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                Open or create a project to manage its AI toggle.
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '10px 12px',
                  borderRadius: 8,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 600 }}>{activeProject.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {activeProjectAi?.enabled
                      ? `Enabled (consented ${activeProjectAi.consentedAt ? new Date(activeProjectAi.consentedAt).toLocaleString() : ''})`
                      : 'AI assistance is OFF for this project.'}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${activeProjectAi?.enabled ? 'btn-primary' : ''}`}
                  onClick={() => void handleToggleProjectAi()}
                >
                  {activeProjectAi?.enabled ? 'Turn Off for Project' : 'Enable for Project'}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'backup' && (
        <>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">Appearance Theme</h3>
                <p className="card-subtitle">Choose between the warm paper workbench and dark mode.</p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                className={`btn ${appState.theme === 'paper' ? 'btn-primary' : ''}`}
                onClick={() => void handleThemeChange('paper')}
              >
                <Sun size={15} /> Warm Paper (Light)
              </button>
              <button
                type="button"
                className={`btn ${appState.theme === 'dark' ? 'btn-primary' : ''}`}
                onClick={() => void handleThemeChange('dark')}
              >
                <Moon size={15} /> Midnight Ink (Dark)
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Archive size={16} color="var(--accent)" /> Project Backup &amp; Restore
                </h3>
                <p className="card-subtitle">
                  Back up a complete project folder (<code>project.db</code>, <code>notes/</code>,{' '}
                  <code>evidence/</code>, <code>exports/</code>) or restore from a previous backup. Backups never include your Groq API key.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void window.qaizen.app.openProjectsFolder()}
              >
                <FolderOpen size={14} /> Open Projects Folder
              </button>
            </div>

            <div className="alert alert-warn">
              Protect project backups with the same confidentiality rules as the originals.
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!activeProject || backupBusy}
                onClick={() => void handleBackupProject()}
              >
                <Archive size={15} />
                {backupBusy
                  ? 'Creating Backup...'
                  : activeProject
                    ? `Back Up "${activeProject.title}"`
                    : 'Open a Project to Back Up'}
              </button>

              <button
                type="button"
                className="btn"
                disabled={restoreBusy}
                onClick={() => void handleRestoreProject()}
              >
                <FolderUp size={15} />
                {restoreBusy ? 'Restoring...' : 'Restore Project from Backup Folder'}
              </button>
            </div>

            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Projects Data Directory:</div>
            <div className="pre-text mono">{appState.projectsDir}</div>
          </div>
        </>
      )}

      {tab === 'about' && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <QaizenLogo size={48} />
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>{APP_NAME}</h2>
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                Version {appState.appVersion} (Phases 1–7 · Complete QAizen Desktop Suite)
              </div>
            </div>
          </div>

          <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{COPYRIGHT_NOTICE}</p>
          <p style={{ margin: '0 0 14px', color: 'var(--ink-secondary)' }}>
            <strong>License:</strong> {TERMS_HEADER.licenseSummary}
          </p>

          <div className="alert alert-info" style={{ marginBottom: 16 }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Terms Accepted:</strong> Version {appState.termsAcceptedVersion ?? 'Not yet'}
              {appState.termsAcceptedAt && ` on ${new Date(appState.termsAcceptedAt).toLocaleString()}`}
            </div>
          </div>

          <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
            <strong>About the name:</strong> QAizen combines QA with continuous improvement principles
            (&quot;change for the better&quot;). Ghostbyte makes no claim to the word Kaizen itself.
          </div>
        </div>
      )}

      {tab === 'terms' && (
        <div className="card">
          <h3 className="card-title">{TERMS_HEADER.title}</h3>
          <p className="card-subtitle" style={{ marginBottom: 12 }}>
            {TERMS_HEADER.versionLabel}
          </p>
          <div className="alert alert-info">{TERMS_HEADER.draftNotice}</div>

          <h4>Copyright Notice</h4>
          {COPYRIGHT_STATEMENT.map((line, i) => (
            <p key={i} style={{ fontSize: 13 }}>
              {line}
            </p>
          ))}

          {TERMS_SECTIONS.map((sec) => (
            <div key={sec.heading} style={{ marginTop: 14 }}>
              <h4 style={{ margin: '0 0 4px' }}>{sec.heading}</h4>
              {sec.paragraphs.map((p, i) => (
                <p key={i} style={{ margin: '0 0 6px', fontSize: 13, color: 'var(--ink-secondary)' }}>
                  {p}
                </p>
              ))}
              {sec.bullets && (
                <ul style={{ margin: '4px 0 8px', paddingLeft: 20, fontSize: 13, color: 'var(--ink-secondary)' }}>
                  {sec.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'privacy' && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 10 }}>
            Privacy Summary
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {PRIVACY_SUMMARY.map((item) => (
              <div
                key={item.label}
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  border: '1px solid var(--border-subtle)',
                  background: 'var(--bg-surface-subtle)',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 2 }}>{item.label}</div>
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{item.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'notices' && (
        <div className="card">
          <h3 className="card-title" style={{ marginBottom: 4 }}>
            Third-Party Software Notices
          </h3>
          <p className="card-subtitle" style={{ marginBottom: 14 }}>
            Each component remains the property of its respective owner under its own license.
          </p>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Component</th>
                  <th>Purpose</th>
                  <th>License</th>
                  <th>Copyright Holder</th>
                </tr>
              </thead>
              <tbody>
                {THIRD_PARTY_NOTICES.map((n) => (
                  <tr key={n.component}>
                    <td style={{ fontWeight: 600 }}>{n.component}</td>
                    <td>{n.purpose}</td>
                    <td>
                      <span className="badge">{n.license}</span>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{n.holder}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
