/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppState } from '@shared/types';

interface VaultRecoveryModalProps {
  mode: 'setup' | 'rotate' | 'recovery';
  onCompleted: (nextState: AppState, message: string) => void;
  onClose?: () => void;
}

export const VaultRecoveryModal: React.FC<VaultRecoveryModalProps> = ({
  mode,
  onCompleted,
  onClose,
}) => {
  const [prepared, setPrepared] = useState<{ recoveryKey: string; keyFingerprintSha256: string } | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [downloadedPath, setDownloadedPath] = useState<string | null>(null);
  const [confirmedSaved, setConfirmedSaved] = useState(false);
  const [pastedKey, setPastedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'setup' || mode === 'rotate') {
      let active = true;
      void window.qaizen.vault
        .prepareKey()
        .then((res) => {
          if (active) setPrepared(res);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Unable to generate Recovery Key.');
        });
      return () => {
        active = false;
      };
    }
    return undefined;
  }, [mode]);

  const handleDownloadKey = async () => {
    if (!prepared) return;
    setError(null);
    try {
      const res = await window.qaizen.vault.downloadRecoveryKeyFile(
        prepared.recoveryKey,
        prepared.keyFingerprintSha256,
      );
      if (!res.canceled && res.savedPath) {
        setDownloadedPath(res.savedPath);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Recovery Key file.');
    }
  };

  const handleCopyKey = async () => {
    if (!prepared) return;
    try {
      await navigator.clipboard.writeText(prepared.recoveryKey);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleActivateOrRotate = async () => {
    if (!prepared || !confirmedSaved) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'setup') {
        const res = await window.qaizen.vault.activateEncryption(prepared.recoveryKey);
        onCompleted(
          res.state,
          `AES-256-GCM at-rest encryption activated (${res.migratedFiles} local file(s) encrypted).`,
        );
      } else {
        const res = await window.qaizen.vault.rotateKey(prepared.recoveryKey);
        onCompleted(
          res.state,
          `Encryption Master Key rotated cleanly (${res.rotatedFiles} local file(s) re-encrypted).`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encryption operation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedKey.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await window.qaizen.vault.unlockWithRecoveryKey(pastedKey);
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onCompleted(res.state, res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Recovery Key verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 1100 }}>
      <div className="modal" style={{ maxWidth: 620, width: '94vw' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <KeyRound size={18} color="var(--accent)" />
            <h3 style={{ margin: 0 }}>
              {mode === 'recovery'
                ? 'Unlock Encrypted QAizen Vault (Recovery Key Required)'
                : mode === 'rotate'
                  ? 'Rotate Master Encryption Key (AES-256-GCM)'
                  : 'Enable At-Rest AES-256-GCM Encryption'}
            </h3>
          </div>
          {onClose && mode !== 'recovery' && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>
              <X size={16} />
            </button>
          )}
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {error && (
            <div className="alert-box alert-danger" style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 12.5 }}>{error}</div>
            </div>
          )}

          {mode === 'recovery' ? (
            <form onSubmit={(e) => void handleUnlockRecovery(e)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
                Your local QAizen databases and screenshots are encrypted with <strong>AES-256-GCM</strong>, and this
                Windows profile cannot automatically unwrap the previous working key (for example, after moving to a new
                PC or reinstalling Windows). Paste your downloaded <code>QAizen-Recovery-Key.txt</code> key below once to
                unlock and bind it to this PC.
              </p>
              <div className="field">
                <label>Paste Recovery Key (QZN-... or full contents of QAizen-Recovery-Key.txt)</label>
                <textarea
                  className="textarea mono"
                  rows={3}
                  placeholder="QZN-XXXX-XXXX-..."
                  value={pastedKey}
                  onChange={(e) => setPastedKey(e.target.value)}
                  autoFocus
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !pastedKey.trim()}
                >
                  <ShieldCheck size={15} /> {busy ? 'Verifying...' : 'Unlock Vault'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.5,
                  color: 'var(--ink-primary)',
                }}
              >
                <strong>How 2-Layer Encryption Works:</strong> Every <code>project.db</code>, <code>mykaizen.db</code>,{' '}
                <code>registry.json</code>, and attached screenshot will be encrypted on disk using{' '}
                <strong>AES-256-GCM</strong>. On this PC, Windows DPAPI unlocks it automatically after Windows Hello.
                Keep your downloaded <strong>Recovery Key</strong> offline for PC upgrades or Windows reinstalls.
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label>Generated Master Recovery Key (256-bit)</label>
                <div
                  className="mono"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 7,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-strong)',
                    fontSize: 12,
                    wordBreak: 'break-all',
                    lineHeight: 1.5,
                  }}
                >
                  {!prepared
                    ? 'Generating 256-bit key...'
                    : showKey
                      ? prepared.recoveryKey
                      : 'QZN-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••-••••'}
                </div>
                {prepared && (
                  <div className="muted mono" style={{ fontSize: 11, marginTop: 4 }}>
                    SHA-256 Fingerprint: {prepared.keyFingerprintSha256.slice(0, 24)}…
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!prepared || busy}
                  onClick={() => void handleDownloadKey()}
                >
                  <Download size={14} /> Download Recovery Key (.txt)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!prepared}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}{' '}
                  {showKey ? 'Hide Key' : 'Reveal Key'}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!prepared}
                  onClick={() => void handleCopyKey()}
                >
                  <Copy size={14} /> Copy Key
                </button>
              </div>

              {downloadedPath && (
                <div style={{ fontSize: 12, color: 'var(--status-pass)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <CheckCircle2 size={14} /> Saved Recovery Key file to <code className="mono">{downloadedPath}</code>
                </div>
              )}

              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--status-blocked-bg)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: 12.2,
                  color: 'var(--ink-primary)',
                }}
              >
                <strong>Zero-Backdoor Notice:</strong> Never share this Recovery Key with others (use a separate Share
                Password when exporting password-protected PDFs). If you lose both your Windows profile and this
                Recovery Key, encrypted local data cannot be recovered.
              </div>

              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={confirmedSaved}
                  onChange={(e) => setConfirmedSaved(e.target.checked)}
                />
                <span>
                  I have downloaded or stored my Recovery Key in a safe place outside this folder and understand that
                  lost keys cannot be recovered.
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                {onClose && (
                  <button type="button" className="btn" onClick={onClose} disabled={busy}>
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !prepared || !confirmedSaved}
                  onClick={() => void handleActivateOrRotate()}
                >
                  <Lock size={14} />{' '}
                  {busy
                    ? 'Encrypting local files...'
                    : mode === 'rotate'
                      ? 'Rotate Key & Re-Encrypt Files'
                      : 'Activate AES-256-GCM Encryption'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
