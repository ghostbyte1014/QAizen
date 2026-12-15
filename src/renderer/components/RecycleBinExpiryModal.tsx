/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React from 'react';
import { AlertTriangle, RotateCcw, Trash2, X } from 'lucide-react';
import type { RecycleBinItem, RecycleBinOverview } from '@shared/types';

interface RecycleBinExpiryModalProps {
  open: boolean;
  recycleBin: RecycleBinOverview;
  busy?: boolean;
  onRestoreItem: (item: RecycleBinItem) => void;
  onReviewBin: () => void;
  onConfirmPurgeExpired: () => void;
  onDismiss: () => void;
}

export const RecycleBinExpiryModal: React.FC<RecycleBinExpiryModalProps> = ({
  open,
  recycleBin,
  busy = false,
  onRestoreItem,
  onReviewBin,
  onConfirmPurgeExpired,
  onDismiss,
}) => {
  const expiredItems = recycleBin.items.filter((i) => i.isExpired);
  if (!open || expiredItems.length === 0) return null;

  return (
    <div className="modal-overlay" onClick={onDismiss}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="var(--kaizen-red)" />
            Recycle Bin · 30-Day Retention Notice ({expiredItems.length}{' '}
            {expiredItems.length === 1 ? 'item exceeds' : 'items exceed'} 30 days)
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p style={{ marginTop: 0, fontSize: 13, color: 'var(--ink-secondary)' }}>
            The following deleted item(s) have stayed in the Recycle Bin for more than{' '}
            <strong>{recycleBin.retentionDays} days</strong>. QAizen never deletes expired items silently—you can{' '}
            <strong>Revert / Restore</strong> any item below, or confirm permanent auto-deletion.
          </p>

          <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Deleted On</th>
                  <th style={{ textAlign: 'right' }}>Keep Item?</th>
                </tr>
              </thead>
              <tbody>
                {expiredItems.map((item) => (
                  <tr key={`${item.scope}:${item.projectId ?? 'global'}:${item.entityType}:${item.id}`}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{item.subtitle}</div>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {new Date(item.deletedAt).toLocaleDateString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => onRestoreItem(item)}
                      >
                        <RotateCcw size={12} /> Revert / Restore
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" disabled={busy} onClick={onDismiss}>
              Remind Me Later
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onReviewBin}>
              Open Recycle Bin
            </button>
          </div>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={onConfirmPurgeExpired}
          >
            <Trash2 size={14} />{' '}
            {busy
              ? 'Deleting Expired Items...'
              : `Confirm & Auto-Delete Expired (${expiredItems.length})`}
          </button>
        </div>
      </div>
    </div>
  );
};
