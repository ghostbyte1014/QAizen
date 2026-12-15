/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, File as FileIcon, Lock, Paperclip, Trash2 } from 'lucide-react';
import type { EvidenceLinkType, EvidenceRecord } from '@shared/types';
import { MediaLightboxModal, type LightboxItem } from './MediaLightboxModal';

interface EvidencePanelProps {
  projectId: string;
  linkedType: EvidenceLinkType;
  linkedId: string;
  items: EvidenceRecord[];
  onChanged: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const EvidencePanel: React.FC<EvidencePanelProps> = ({
  projectId,
  linkedType,
  linkedId,
  items,
  onChanged,
  onNotify,
}) => {
  const [previews, setPreviews] = useState<Record<string, string | null>>({});
  const [attaching, setAttaching] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const imageItems = items.filter((item) => item.mimeType.startsWith('image/'));
    if (imageItems.length === 0) {
      setPreviews({});
      return () => {
        active = false;
      };
    }

    const loadPreviews = async () => {
      const pairs = await Promise.all(
        imageItems.map(async (item) => {
          try {
            const res = await window.qaizen.evidence.getPreview(projectId, item.id, 'thumb');
            return [item.id, res.dataUrl] as const;
          } catch {
            return [item.id, null] as const;
          }
        }),
      );
      if (active) {
        setPreviews(Object.fromEntries(pairs));
      }
    };
    void loadPreviews();
    return () => {
      active = false;
    };
  }, [projectId, items]);

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      items.map((item) => ({
        record: item,
        sourceLabel: linkedId,
        loadFullUrl: async () => {
          if (!item.mimeType.startsWith('image/')) return null;
          const res = await window.qaizen.evidence.getPreview(projectId, item.id, 'full');
          return res.dataUrl;
        },
        onOpenExternal: () => {
          void window.qaizen.evidence.openFile(projectId, item.id);
        },
      })),
    [items, linkedId, projectId],
  );

  const handleAttach = async () => {
    setAttaching(true);
    try {
      const added = await window.qaizen.evidence.pickAndAttach(projectId, linkedType, linkedId, '', false);
      if (added.length > 0) {
        await onChanged();
        onNotify(`Attached ${added.length} media file(s) (Internal only).`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to attach media.', true);
    } finally {
      setAttaching(false);
    }
  };

  const handleRemove = async (item: EvidenceRecord) => {
    try {
      await window.qaizen.evidence.remove(projectId, item.id);
      await onChanged();
      onNotify(`Removed ${item.originalName}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove media.', true);
    }
  };

  return (
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div>
          <strong style={{ fontSize: 13 }}>Attached Media &amp; Screenshots ({items.length})</strong>
          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
            Stored locally inside <code>evidence/</code> (encrypted when Vault is active). Restricted to{' '}
            <strong>Internal reports only</strong> — excluded from Portfolio-safe PDFs.
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void handleAttach()} disabled={attaching}>
          <Paperclip size={13} /> {attaching ? 'Copying...' : '+ Attach Media'}
        </button>
      </div>

      {items.length === 0 ? (
        <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--ink-muted)', fontStyle: 'italic' }}>
          No screenshots, recordings, or API samples attached yet.
        </div>
      ) : (
        <div className="evidence-grid">
          {items.map((item, idx) => {
            const previewUrl = previews[item.id];
            return (
              <div key={item.id} className="evidence-card">
                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt={item.originalName}
                    className="evidence-thumb"
                    onClick={() => setLightboxIndex(idx)}
                    title="Click to inspect full-size inside QAizen"
                  />
                ) : (
                  <div
                    className="evidence-file-icon"
                    onClick={() => void window.qaizen.evidence.openFile(projectId, item.id)}
                    title="Click to open file in Windows"
                  >
                    <FileIcon size={24} />
                    <span style={{ fontSize: 11 }}>{item.mimeType.split('/')[1]?.toUpperCase() || 'FILE'}</span>
                  </div>
                )}

                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={item.originalName}
                >
                  {item.originalName}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>{formatBytes(item.sizeBytes)}</div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span
                    className="badge badge-fail"
                    title="Attached media is restricted to Internal reports only and automatically excluded from Portfolio-safe exports"
                  >
                    <Lock size={10} /> Internal Only
                  </span>

                  <div style={{ display: 'flex', gap: 2 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 4 }}
                      onClick={() => void window.qaizen.evidence.openFile(projectId, item.id)}
                      title="Open in Windows"
                    >
                      <ExternalLink size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 4, color: 'var(--kaizen-red)' }}
                      onClick={() => void handleRemove(item)}
                      title="Remove media"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxIndex !== null && (
        <MediaLightboxModal
          items={lightboxItems}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
