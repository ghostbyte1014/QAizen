/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useState } from 'react';
import { ExternalLink, ShieldAlert, Sparkles, X } from 'lucide-react';
import { AI_CONSENT_NOTICE } from '@shared/legal';

interface AiConsentModalProps {
  open: boolean;
  projectTitle: string;
  onCancel: () => void;
  onAccept: () => Promise<void>;
}

export const AiConsentModal: React.FC<AiConsentModalProps> = ({
  open,
  projectTitle,
  onCancel,
  onAccept,
}) => {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleConfirm = async () => {
    if (!checked || busy) return;
    setBusy(true);
    try {
      await onAccept();
      setChecked(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" /> {AI_CONSENT_NOTICE.title}
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="alert alert-warn">
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Project:</strong> {projectTitle}
              <div style={{ marginTop: 3 }}>{AI_CONSENT_NOTICE.intro}</div>
            </div>
          </div>

          <ul style={{ margin: '10px 0 14px', paddingLeft: 20, fontSize: 13 }}>
            {AI_CONSENT_NOTICE.bullets.map((b, i) => (
              <li key={i} style={{ marginBottom: 6 }}>
                {b}
              </li>
            ))}
          </ul>

          <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void window.qaizen.app.openExternalUrl(AI_CONSENT_NOTICE.groqTermsUrl)}
            >
              <ExternalLink size={12} /> Groq Terms of Use
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void window.qaizen.app.openExternalUrl(AI_CONSENT_NOTICE.groqDocsUrl)}
            >
              <ExternalLink size={12} /> Groq Models &amp; Rate Limits
            </button>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 9,
              padding: '10px 12px',
              borderRadius: 6,
              background: 'var(--bg-surface-subtle)',
              border: '1px solid var(--border-subtle)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => setChecked(e.target.checked)}
              style={{ marginTop: 2 }}
            />
            <span style={{ fontWeight: 600, fontSize: 13 }}>{AI_CONSENT_NOTICE.checkboxLabel}</span>
          </label>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!checked || busy}
            onClick={() => void handleConfirm()}
          >
            {busy ? 'Enabling...' : 'Continue'}
          </button>
        </div>
      </div>
    </div>
  );
};
