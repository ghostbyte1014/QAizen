/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React from 'react';
import { AlertTriangle, Clock, RotateCcw, Trash2 } from 'lucide-react';
import type { ProjectWorkspaceData, TrashItem } from '@shared/types';

interface TrashViewProps {
  workspace: ProjectWorkspaceData;
  onRefresh: () => Promise<void>;
  onConfirmPurgeExpired?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const TYPE_LABELS: Record<TrashItem['entityType'], string> = {
  module: 'Module',
  role: 'Role',
  access_item: 'Access Item',
  requirement: 'Requirement',
  test_case: 'Test Case',
  test_run: 'Test Run',
  bug: 'Bug',
  daily_log: 'Daily Report',
  achievement: 'Achievement',
  kaizen_idea: 'Kaizen Idea',
  document_item: 'Document',
  milestone: 'Milestone',
  lesson_learned: 'Lesson Learned',
};

export const TrashView: React.FC<TrashViewProps> = ({
  workspace,
  onRefresh,
  onConfirmPurgeExpired,
  onNotify,
}) => {
  const { project, trash } = workspace;
  const expiredCount = trash.filter((t) => t.isExpired).length;
  const expiringSoonCount = trash.filter((t) => t.isExpiringSoon).length;

  const handleRestore = async (item: TrashItem) => {
    try {
      await window.qaizen.trash.restore(project.id, item.entityType, item.id);
      await onRefresh();
      onNotify(`Reverted "${item.title}" back into ${project.title}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restore record.', true);
    }
  };

  const handlePurge = async (item: TrashItem) => {
    try {
      await window.qaizen.trash.purge(project.id, item.entityType, item.id);
      await onRefresh();
      onNotify(`Permanently deleted "${item.title}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete record.', true);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {(expiredCount > 0 || expiringSoonCount > 0) && (
        <div
          className={`alert ${expiredCount > 0 ? 'alert-error' : 'alert-warn'}`}
          style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 0, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} />
            <span>
              {expiredCount > 0 ? (
                <>
                  <strong>{expiredCount} item(s) in this project&apos;s Recycle Bin exceeded 30 days.</strong>{' '}
                  Revert anything you still want to keep, or confirm permanent auto-deletion.
                </>
              ) : (
                <>
                  <strong>{expiringSoonCount} item(s) will reach 30 days soon.</strong>{' '}
                  Revert them anytime before expiration.
                </>
              )}
            </span>
          </div>
          {expiredCount > 0 && onConfirmPurgeExpired && (
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={onConfirmPurgeExpired}
            >
              <Trash2 size={13} /> Confirm &amp; Delete Expired
            </button>
          )}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Project Recycle Bin · 30 Days ({trash.length})</h3>
            <p className="card-subtitle">
              Deleted records stay recoverable here for <strong>30 days</strong> (and also appear in the global Recycle Bin on All Projects). QAizen notifies you and asks for confirmation before auto-deleting expired items. Record IDs (REQ, TC, RUN, BUG) are never reused.
            </p>
          </div>
        </div>

        {trash.length === 0 ? (
          <div className="empty-state">
            <Trash2 size={32} color="var(--ink-muted)" />
            <h3>Project Recycle Bin is empty</h3>
            <p>Deleted modules, roles, requirements, test cases, runs, and bugs stay here for 30 days so you can revert them safely.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Record</th>
                  <th>Deleted On</th>
                  <th>30-Day Retention</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {trash.map((item) => (
                  <tr key={`${item.entityType}:${item.id}`}>
                    <td>
                      <span className="badge">{TYPE_LABELS[item.entityType]}</span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{item.subtitle}</div>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {new Date(item.deletedAt).toLocaleString()}
                    </td>
                    <td>
                      {item.isExpired ? (
                        <span className="badge badge-fail" title={`Reached 30 days on ${new Date(item.expiresAt).toLocaleDateString()}`}>
                          <AlertTriangle size={11} /> Exceeds 30 days
                        </span>
                      ) : item.isExpiringSoon ? (
                        <span className="badge badge-blocked" title={`Expires ${new Date(item.expiresAt).toLocaleDateString()}`}>
                          <Clock size={11} /> {item.daysRemaining} {item.daysRemaining === 1 ? 'day' : 'days'} left
                        </span>
                      ) : (
                        <span className="badge badge-pass" title={`Expires ${new Date(item.expiresAt).toLocaleDateString()}`}>
                          <Clock size={11} /> {item.daysRemaining} days left
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ marginRight: 6 }}
                        onClick={() => void handleRestore(item)}
                      >
                        <RotateCcw size={13} /> Revert / Restore
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger-ghost btn-sm"
                        onClick={() => void handlePurge(item)}
                      >
                        <Trash2 size={13} /> Delete Forever
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
