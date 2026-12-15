/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Lock, X } from 'lucide-react';
import type { EvidenceRecord } from '@shared/types';

export interface LightboxItem {
  record: EvidenceRecord;
  sourceLabel?: string;
  loadFullUrl: () => Promise<string | null>;
  onOpenExternal: () => void;
}

interface MediaLightboxModalProps {
  items: LightboxItem[];
  initialIndex: number;
  onClose: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MediaLightboxModal: React.FC<MediaLightboxModalProps> = ({
  items,
  initialIndex,
  onClose,
}) => {
  const [idx, setIdx] = useState(Math.max(0, Math.min(initialIndex, items.length - 1)));
  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const current = items[idx] ?? null;

  useEffect(() => {
    setIdx(Math.max(0, Math.min(initialIndex, items.length - 1)));
  }, [initialIndex, items.length]);

  useEffect(() => {
    if (!current) return;
    let active = true;
    setLoading(true);
    setFullUrl(null);
    void current
      .loadFullUrl()
      .then((url) => {
        if (active) setFullUrl(url);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [current]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        setIdx((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        setIdx((prev) => (prev + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items.length, onClose]);

  if (!current) return null;

  return (
    <div
      className="modal-backdrop"
      style={{ zIndex: 1200, background: 'rgba(10, 12, 22, 0.82)' }}
      onClick={onClose}
    >
      <div
        className="modal"
        style={{
          maxWidth: '90vw',
          width: 960,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header" style={{ gap: 10 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {current.record.originalName}
              </strong>
              <span className="badge badge-fail" style={{ fontSize: 11 }}>
                <Lock size={10} /> Internal Only
              </span>
              {current.sourceLabel && (
                <span className="badge badge-accent" style={{ fontSize: 11 }}>
                  {current.sourceLabel}
                </span>
              )}
              {items.length > 1 && (
                <span className="muted" style={{ fontSize: 11.5 }}>
                  {idx + 1} / {items.length}
                </span>
              )}
            </div>
            <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
              {formatSize(current.record.sizeBytes)} · Viewed in RAM (never included in Portfolio-safe PDFs)
              {current.record.description ? ` · ${current.record.description}` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={current.onOpenExternal}
              title="Open file in Windows default app"
            >
              <ExternalLink size={13} /> Open in Windows
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} title="Close (Esc)">
              <X size={16} />
            </button>
          </div>
        </div>

        <div
          className="modal-body"
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            minHeight: 360,
            background: 'var(--bg-subtle)',
            padding: 16,
          }}
        >
          {items.length > 1 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ position: 'absolute', left: 14, zIndex: 2 }}
              onClick={() => setIdx((prev) => (prev - 1 + items.length) % items.length)}
              title="Previous (←)"
            >
              <ChevronLeft size={16} />
            </button>
          )}

          {loading ? (
            <div className="muted" style={{ fontSize: 13 }}>
              Decrypting &amp; loading image preview...
            </div>
          ) : fullUrl ? (
            <img
              src={fullUrl}
              alt={current.record.originalName}
              style={{
                maxWidth: '100%',
                maxHeight: '68vh',
                objectFit: 'contain',
                borderRadius: 6,
                boxShadow: '0 8px 28px rgba(0,0,0,0.22)',
              }}
            />
          ) : (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <p style={{ marginBottom: 10 }}>
                Inline preview is only available for image attachments.
              </p>
              <button type="button" className="btn btn-primary btn-sm" onClick={current.onOpenExternal}>
                <ExternalLink size={13} /> Open File in Windows
              </button>
            </div>
          )}

          {items.length > 1 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ position: 'absolute', right: 14, zIndex: 2 }}
              onClick={() => setIdx((prev) => (prev + 1) % items.length)}
              title="Next (→)"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
