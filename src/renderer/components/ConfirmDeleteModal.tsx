/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { DeleteImpact } from '@shared/types';

interface ConfirmDeleteModalProps {
  impact: DeleteImpact | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  impact,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  if (!impact) return null;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="var(--kaizen-red)" />
            Move to Recycle Bin (30 Days)?
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ marginTop: 0 }}>
            Are you sure you want to move <strong>{impact.title}</strong> (<span className="mono">{impact.id}</span>)
            to the Recycle Bin?
          </p>

          {impact.warnings.length > 0 && (
            <div className="alert alert-warn">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Linked records affected:</strong>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {impact.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 0 }}>
            You can revert deleted items from the <strong>Recycle Bin (30d)</strong> within 30 days. After 30 days, QAizen notifies you and asks for confirmation before permanently deleting them. Record IDs are never reused.
          </p>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
            <Trash2 size={14} /> {busy ? 'Moving...' : 'Move to Recycle Bin'}
          </button>
        </div>
      </div>
    </div>
  );
};
