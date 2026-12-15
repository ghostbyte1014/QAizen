/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, FileText, ShieldCheck } from 'lucide-react';
import {
  COPYRIGHT_STATEMENT,
  FIRST_RUN_INTRO,
  PRIVACY_SUMMARY,
  TERMS_HEADER,
  TERMS_SECTIONS,
} from '@shared/legal';
import type { AppState } from '@shared/types';

import { QaizenLogo } from './QaizenLogo';

interface TermsGateProps {
  onAccepted: (nextState: AppState) => void;
}

export const TermsGate: React.FC<TermsGateProps> = ({ onAccepted }) => {
  const [showFullTerms, setShowFullTerms] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleContinue = async () => {
    if (!agreed || saving) return;
    setSaving(true);
    try {
      const nextState = await window.qaizen.app.acceptTerms();
      onAccepted(nextState);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="gate-backdrop">
      <div className={`gate-card ${showFullTerms ? 'gate-card-wide' : ''}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div className="brand-seal">
            <QaizenLogo size={36} />
            <span className="brand-name">{FIRST_RUN_INTRO.title}</span>
          </div>
          <span className="badge badge-accent">First Run</span>
        </div>

        <p style={{ margin: '0 0 6px', fontSize: 12.5, fontWeight: 600, color: 'var(--ink-secondary)' }}>
          {FIRST_RUN_INTRO.copyright}
        </p>

        <p style={{ margin: '0 0 14px', color: 'var(--ink-primary)' }}>{FIRST_RUN_INTRO.body}</p>

        <div className="alert alert-info">
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <strong>Offline-first & local:</strong> All project databases and evidence stay on your computer.
            Access is protected by Windows Security.
          </div>
        </div>

        <button
          type="button"
          className="btn"
          style={{
            width: '100%',
            justifyContent: 'space-between',
            marginBottom: 12,
            whiteSpace: 'normal',
            textAlign: 'left',
          }}
          onClick={() => setShowFullTerms((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <FileText size={15} style={{ flexShrink: 0 }} />
            <span>View Terms and Conditions</span>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <span className="badge">{TERMS_HEADER.versionLabel.split('·')[0].trim()}</span>
            {showFullTerms ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </span>
        </button>

        {showFullTerms && (
          <div className="terms-scroll">
            <h4>{TERMS_HEADER.title}</h4>
            <p style={{ fontStyle: 'italic' }}>{TERMS_HEADER.draftNotice}</p>

            <h4>Copyright Notice</h4>
            {COPYRIGHT_STATEMENT.map((line, i) => (
              <p key={i}>{line}</p>
            ))}

            {TERMS_SECTIONS.map((sec) => (
              <div key={sec.heading}>
                <h4>{sec.heading}</h4>
                {sec.paragraphs.map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
                {sec.bullets && (
                  <ul>
                    {sec.bullets.map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}

            <h4>Privacy Summary</h4>
            <ul>
              {PRIVACY_SUMMARY.map((item) => (
                <li key={item.label}>
                  <strong>{item.label}:</strong> {item.detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-subtle)',
            cursor: 'pointer',
            marginBottom: 16,
          }}
        >
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            style={{ marginTop: 3 }}
          />
          <span style={{ fontWeight: 600, fontSize: 13 }}>{FIRST_RUN_INTRO.checkboxLabel}</span>
        </label>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={() => void window.qaizen.app.quit()}>
            Exit
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!agreed || saving}
            onClick={() => void handleContinue()}
          >
            {saving ? 'Saving...' : 'Continue to QAizen'}
          </button>
        </div>

        <p style={{ margin: '12px 0 0', fontSize: 11.5, color: 'var(--ink-muted)', textAlign: 'center' }}>
          {FIRST_RUN_INTRO.footnote}
        </p>
      </div>
    </div>
  );
};
