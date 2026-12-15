/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, KeyRound, Lock, LogOut, ShieldCheck } from 'lucide-react';
import { COPYRIGHT_NOTICE } from '@shared/constants';
import type { AppState, AuthVerifyResult } from '@shared/types';

import { QaizenLogo } from './QaizenLogo';

interface LockScreenProps {
  appState: AppState;
  onUnlocked: (nextState: AppState) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ appState, onUnlocked }) => {
  const [verifying, setVerifying] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const autoPrompted = useRef(false);

  const handleUnlock = async () => {
    if (verifying) return;
    setVerifying(true);
    setLastError(null);
    try {
      const { result, state }: { result: AuthVerifyResult; state: AppState } =
        await window.qaizen.auth.unlock();
      if (result.verified) {
        onUnlocked(state);
      } else {
        setLastError(result.message || 'Verification did not succeed. Please try again.');
      }
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Unable to launch Windows Security.');
    } finally {
      setVerifying(false);
    }
  };

  // Trigger Windows Security prompt automatically once when the lock screen opens
  useEffect(() => {
    if (!autoPrompted.current) {
      autoPrompted.current = true;
      const timer = window.setTimeout(() => {
        void handleUnlock();
      }, 280);
      return () => window.clearTimeout(timer);
    }
  }, []);

  const hasHello = appState.auth.windowsHelloAvailable;

  return (
    <div className="gate-backdrop">
      <div className="gate-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
          <div className="brand-seal">
            <QaizenLogo size={36} />
            <span className="brand-name">QAizen</span>
          </div>
          <span className="badge badge-accent">
            <Lock size={12} /> Locked
          </span>
        </div>

        <div style={{ textAlign: 'center', padding: '12px 4px 18px' }}>
          <div
            style={{
              width: 68,
              height: 68,
              margin: '0 auto 14px',
              borderRadius: '50%',
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {hasHello ? <Fingerprint size={34} /> : <KeyRound size={32} />}
          </div>
          <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>Windows Security Verification</h2>
          <p style={{ margin: '0 auto 14px', color: 'var(--ink-secondary)', maxWidth: 400 }}>
            Verify your identity with your <strong>Windows Security fingerprint, PIN, or Windows password</strong> to access your local QA workspace.
          </p>
          <div className="badge badge-pass" style={{ marginBottom: 14 }}>
            <ShieldCheck size={13} />
            {appState.auth.availabilityLabel}
          </div>
        </div>

        {lastError && (
          <div className="alert alert-error" role="alert">
            <span>{lastError}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => void handleUnlock()}
            disabled={verifying}
          >
            {hasHello ? <Fingerprint size={17} /> : <KeyRound size={17} />}
            {verifying ? 'Waiting for Windows Security...' : 'Unlock with Windows Security'}
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void window.qaizen.app.quit()}
            disabled={verifying}
          >
            <LogOut size={15} /> Exit QAizen
          </button>
        </div>

        <div
          style={{
            marginTop: 22,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            fontSize: 11.5,
            color: 'var(--ink-muted)',
            textAlign: 'center',
          }}
        >
          Verification is handled natively by Windows Security. QAizen never sees or stores your Windows password or biometric data.
          <div style={{ marginTop: 4 }}>{COPYRIGHT_NOTICE}</div>
        </div>
      </div>
    </div>
  );
};
