/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useMemo, useState } from 'react';
import { Lock, MapPin, Phone, ShieldCheck, UserCheck } from 'lucide-react';
import {
  EMPTY_USER_ADDRESS,
  formatProfileFullName,
  normalizeUserAddress,
  parseContactParts,
  validateUserProfileInput,
} from '@shared/profile';
import type {
  AppState,
  SaveUserProfileInput,
  UserProfile,
  UserProfileAddress,
} from '@shared/types';
import { AddressCascadingSelect } from './AddressCascadingSelect';
import { PhoneNumberInput } from './PhoneNumberInput';
import { QaizenLogo } from './QaizenLogo';

interface ProfileSetupGateProps {
  profile: UserProfile;
  onCompleted: (nextState: AppState) => void;
}

export const ProfileSetupGate: React.FC<ProfileSetupGateProps> = ({ profile, onCompleted }) => {
  const [firstName, setFirstName] = useState(profile.firstName || '');
  const [middleName, setMiddleName] = useState(profile.middleName || '');
  const [lastName, setLastName] = useState(profile.lastName || '');
  const [email, setEmail] = useState(profile.email || '');
  const initialContact = useMemo(
    () =>
      parseContactParts({
        contactCountryCode: profile.contactCountryCode,
        contactDialCode: profile.contactDialCode,
        contactLocalNumber: profile.contactLocalNumber,
        contactNumber: profile.contactNumber,
      }),
    [profile],
  );
  const [contactCountryCode, setContactCountryCode] = useState(initialContact.contactCountryCode);
  const [contactDialCode, setContactDialCode] = useState(initialContact.contactDialCode);
  const [contactLocalNumber, setContactLocalNumber] = useState(initialContact.contactLocalNumber);
  const [contactNumber, setContactNumber] = useState(initialContact.contactNumber);
  const [address, setAddress] = useState<UserProfileAddress>(() =>
    normalizeUserAddress(profile.address ?? EMPTY_USER_ADDRESS),
  );
  const [organization, setOrganization] = useState(profile.organization || '');
  const [defaultSupervisor, setDefaultSupervisor] = useState(profile.defaultSupervisorName || '');

  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const draftInput: SaveUserProfileInput = useMemo(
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

  const validation = useMemo(() => validateUserProfileInput(draftInput), [draftInput]);
  const fullNamePreview = useMemo(
    () => formatProfileFullName({ firstName, middleName, lastName }),
    [firstName, middleName, lastName],
  );

  const errText = (key: keyof typeof validation.errors): string | null =>
    attempted ? (validation.errors[key] ?? null) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAttempted(true);
    setServerError(null);
    if (!validation.valid || saving) return;

    setSaving(true);
    try {
      const nextState = await window.qaizen.profile.save(draftInput);
      onCompleted(nextState);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="gate-backdrop" style={{ alignItems: 'center', overflowY: 'auto' }}>
      <form
        className="gate-card gate-card-wide"
        style={{ maxWidth: 740, maxHeight: 'calc(100vh - 40px)', overflowY: 'auto', padding: '26px 30px' }}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
          }}
        >
          <div className="brand-seal">
            <QaizenLogo size={34} />
            <div>
              <div className="brand-name" style={{ lineHeight: 1.15 }}>
                Complete Your QAizen Profile
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                Required before opening your QA workspace
              </div>
            </div>
          </div>
          <span className="badge badge-accent">
            <UserCheck size={12} /> Required Setup
          </span>
        </div>

        <div className="alert alert-info" style={{ marginBottom: 14 }}>
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 12.2 }}>
            Stored locally on this device (encrypted whenever your QAizen Vault is active) and ready for future cloud
            sync. Your <strong>Full Name</strong> automatically fills the <strong>Author Name</strong> on every exported
            PDF report.
          </div>
        </div>

        {serverError && (
          <div className="alert alert-error" style={{ marginBottom: 12 }}>
            {serverError}
          </div>
        )}

        {/* 1. Separated Full Name */}
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--ink-secondary)',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span>1. Full Name</span>
          {fullNamePreview && (
            <span className="badge badge-accent" style={{ textTransform: 'none', letterSpacing: 0 }}>
              Auto Report Author: {fullNamePreview}
            </span>
          )}
        </div>

        <div className="form-row-3">
          <div className="field" style={{ marginBottom: 10 }}>
            <label>
              First Name <span className="field-req">*</span>
            </label>
            <input
              className="input"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g., Juan"
              autoFocus
            />
            {errText('firstName') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{errText('firstName')}</span>
            )}
          </div>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Middle Name (Optional)</label>
            <input
              className="input"
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
              placeholder="e.g., Reyes"
            />
          </div>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>
              Last Name <span className="field-req">*</span>
            </label>
            <input
              className="input"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="e.g., Dela Cruz"
            />
            {errText('lastName') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{errText('lastName')}</span>
            )}
          </div>
        </div>

        {/* 2. Contact Information */}
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--ink-secondary)',
            margin: '8px 0 8px',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Phone size={12} /> 2. Contact Information
        </div>

        <div className="form-row">
          <div className="field" style={{ marginBottom: 10 }}>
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
            {errText('email') && (
              <span style={{ fontSize: 11.2, color: 'var(--kaizen-red)' }}>{errText('email')}</span>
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
            error={errText('contactDialCode') || errText('contactNumber')}
          />
        </div>

        {/* 3. Cascading Dropdown Address (Auto-populated via Address API + Automatic Postal/ZIP Code) */}
        <div
          style={{
            fontSize: 12,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            color: 'var(--ink-secondary)',
            margin: '8px 0 8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <MapPin size={12} /> 3. Address (Dropdown Auto-Fill)
          </span>
          <span style={{ fontSize: 11, fontWeight: 500, textTransform: 'none', color: 'var(--ink-muted)' }}>
            Select Country → Region/State → City → Barangay · Postal/ZIP fills automatically
          </span>
        </div>

        <AddressCascadingSelect
          value={address}
          onChange={setAddress}
          errors={validation.errors}
          showErrors={attempted}
        />

        {/* Optional Defaults */}
        <div className="form-row">
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Organization / School (Optional)</label>
            <input
              className="input"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Optional"
            />
          </div>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Default Supervisor / Reviewer Name (Optional)</label>
            <input
              className="input"
              value={defaultSupervisor}
              onChange={(e) => setDefaultSupervisor(e.target.value)}
              placeholder="Auto-fills optional Sign-Off block"
            />
          </div>
        </div>

        {/* Locked Default Role Strip */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 12px',
            borderRadius: 8,
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 16,
            fontSize: 12,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <Lock size={12} color="var(--accent)" /> Assigned Role:{' '}
            <span className="badge badge-accent">{profile.roleTitle}</span>
          </span>
          <span style={{ color: 'var(--ink-muted)', fontSize: 11.5 }}>
            Locked by default · Role changes require a System Maintenance Key in Settings
          </span>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <button type="button" className="btn" onClick={() => void window.qaizen.app.quit()}>
            Exit
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving Profile...' : 'Save Profile & Open QAizen'}
          </button>
        </div>
      </form>
    </div>
  );
};
