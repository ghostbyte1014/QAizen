/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowRight,
  Clock,
  Copy,
  FolderOpen,
  FolderPlus,
  FolderUp,
  Globe,
  GraduationCap,
  Layers,
  Monitor,
  RotateCcw,
  Server,
  Smartphone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PROJECT_PRESETS } from '@shared/constants';
import { QaizenLogo } from '../components/QaizenLogo';
import type {
  ProjectSummary,
  RecycleBinItem,
  RecycleBinOverview,
  RecycleBinScope,
} from '@shared/types';

export function getProjectAccentColor(title: string): string {
  const palette = ['#243f8f', '#0f766e', '#9333ea', '#b45309', '#be123c', '#1d4ed8', '#15803d'];
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = (hash * 31 + title.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length];
}

export type HomeProjectsTab = 'active' | 'archived' | 'bin';

interface HomeHubViewProps {
  projects: ProjectSummary[];
  recycleBin: RecycleBinOverview;
  initialTab?: HomeProjectsTab;
  onOpenProject: (projectId: string) => void;
  onCloneProject: (project: ProjectSummary) => void;
  onArchiveProject: (project: ProjectSummary) => void;
  onUnarchiveProject: (project: ProjectSummary) => void;
  onMoveProjectToBin: (project: ProjectSummary) => void;
  onRestoreBinItem: (item: RecycleBinItem) => void;
  onPurgeBinItem: (item: RecycleBinItem) => void;
  onConfirmPurgeExpired: () => void;
  onCreateWithPreset: (presetId: string) => void;
  onSeedSample: () => void;
  onRestoreBackup: () => void;
}

const PRESET_ICONS: Record<string, React.ReactNode> = {
  'web-app': <Globe size={18} color="var(--accent)" />,
  'api-backend': <Server size={18} color="var(--accent)" />,
  'mobile-responsive': <Smartphone size={18} color="var(--accent)" />,
  'desktop-app': <Monitor size={18} color="var(--accent)" />,
  'capstone-thesis': <GraduationCap size={18} color="var(--accent)" />,
  custom: <Layers size={18} color="var(--accent)" />,
};

const SCOPE_LABELS: Record<RecycleBinScope, string> = {
  project: 'Whole Project',
  mykaizen: 'MyKaizen (OJT)',
  project_record: 'Project Record',
};

export const HomeHubView: React.FC<HomeHubViewProps> = ({
  projects,
  recycleBin,
  initialTab = 'active',
  onOpenProject,
  onCloneProject,
  onArchiveProject,
  onUnarchiveProject,
  onMoveProjectToBin,
  onRestoreBinItem,
  onPurgeBinItem,
  onConfirmPurgeExpired,
  onCreateWithPreset,
  onSeedSample,
  onRestoreBackup,
}) => {
  const [tab, setTab] = useState<HomeProjectsTab>(initialTab);
  const [binScopeFilter, setBinScopeFilter] = useState<'all' | RecycleBinScope>('all');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'Archived'),
    [projects],
  );
  const archivedProjects = useMemo(
    () => projects.filter((p) => p.status === 'Archived'),
    [projects],
  );

  const filteredBinItems = useMemo(
    () =>
      binScopeFilter === 'all'
        ? recycleBin.items
        : recycleBin.items.filter((i) => i.scope === binScopeFilter),
    [recycleBin.items, binScopeFilter],
  );

  const renderProjectCard = (p: ProjectSummary, isArchived: boolean) => {
    const accent = getProjectAccentColor(p.title);
    const initials = p.title
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');

    return (
      <div
        key={p.id}
        role="button"
        tabIndex={0}
        onClick={() => onOpenProject(p.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenProject(p.id);
          }
        }}
        className="preset-card"
        style={{
          cursor: 'pointer',
          border: '1px solid var(--border-subtle)',
          borderTop: `4px solid ${isArchived ? 'var(--ink-muted)' : accent}`,
          borderRadius: 10,
          padding: '15px 16px',
          background: 'var(--bg-surface-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          opacity: isArchived ? 0.92 : 1,
          transition: 'border-color 0.12s ease, transform 0.08s ease',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: isArchived ? 'var(--ink-muted)' : accent,
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12.5,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {initials || 'QA'}
            </span>
            <strong style={{ fontSize: 15, lineHeight: 1.3 }}>{p.title}</strong>
          </div>
          <span className={`badge ${isArchived ? '' : 'badge-accent'}`}>{p.status}</span>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', minHeight: 34 }}>
          {p.purpose || 'No project description entered yet.'}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5 }}>
          <span className="badge">{p.environment}</span>
          {p.buildVersion && <span className="badge mono">Build {p.buildVersion}</span>}
          <span className="badge">{p.groupsInScope.length} test groups</span>
          {(p.startDate || p.endDate || p.targetDate) && (
            <span className="badge mono" title="Testing Start → End Date">
              {p.startDate || '?'} → {p.endDate || p.targetDate || 'Ongoing'}
            </span>
          )}
        </div>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: 10,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              title="Clone into a new build/version (Failed & Blocked carry-over or Full Regression)"
              onClick={(e) => {
                e.stopPropagation();
                onCloneProject(p);
              }}
            >
              <Copy size={13} /> Clone Version
            </button>
            {isArchived ? (
              <button
                type="button"
                className="btn btn-sm"
                title="Revert this project back to Active Projects"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnarchiveProject(p);
                }}
              >
                <ArchiveRestore size={13} /> Revert to Active
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Archive project (moves to Archived tab; revertible anytime)"
                onClick={(e) => {
                  e.stopPropagation();
                  onArchiveProject(p);
                }}
              >
                <Archive size={13} /> Archive
              </button>
            )}
            <button
              type="button"
              className="btn btn-danger-ghost btn-sm"
              title="Move project to Recycle Bin (recoverable for 30 days)"
              onClick={(e) => {
                e.stopPropagation();
                onMoveProjectToBin(p);
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>

          <span
            style={{
              fontSize: 12.5,
              fontWeight: 700,
              color: 'var(--accent)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            Enter Workspace <ArrowRight size={13} />
          </span>
        </div>
      </div>
    );
  };

  return (
    <div style={{ maxWidth: 1120, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Hero Banner */}
      <div className="card" style={{ padding: '20px 24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <QaizenLogo size={42} />
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>Projects Hub</h2>
              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                Click any project to enter its dedicated QA workspace, archive finished work, or open <strong>MyKaizen</strong> on the left for your personal accomplishment portfolio.
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onCreateWithPreset('web-app')}
            >
              <FolderPlus size={15} /> New QA Project
            </button>
            <button type="button" className="btn" onClick={onSeedSample}>
              <Sparkles size={15} /> Load Sample Project
            </button>
            <button type="button" className="btn" onClick={onRestoreBackup}>
              <FolderUp size={15} /> Restore Backup
            </button>
          </div>
        </div>
      </div>

      {/* 30-Day Recycle Bin Warning / Expiry Banner */}
      {(recycleBin.expiredCount > 0 || recycleBin.expiringSoonCount > 0) && (
        <div
          className={`alert ${recycleBin.expiredCount > 0 ? 'alert-error' : 'alert-warn'}`}
          style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 0, flexWrap: 'wrap' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={16} />
            <span>
              {recycleBin.expiredCount > 0 ? (
                <>
                  <strong>{recycleBin.expiredCount} item(s) in the Recycle Bin exceeded 30 days.</strong>{' '}
                  Review to revert them, or confirm permanent auto-deletion.
                </>
              ) : (
                <>
                  <strong>{recycleBin.expiringSoonCount} item(s) in the Recycle Bin will reach 30 days soon</strong>{' '}
                  (within {recycleBin.warningDays} days). Revert anything you still need.
                </>
              )}
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {tab !== 'bin' && (
              <button type="button" className="btn btn-sm" onClick={() => setTab('bin')}>
                Review Recycle Bin
              </button>
            )}
            {recycleBin.expiredCount > 0 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={onConfirmPurgeExpired}
              >
                <Trash2 size={13} /> Confirm &amp; Delete Expired ({recycleBin.expiredCount})
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active / Archived / Recycle Bin Card */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`tab-btn ${tab === 'active' ? 'active' : ''}`}
              onClick={() => setTab('active')}
            >
              Active Projects ({activeProjects.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'archived' ? 'active' : ''}`}
              onClick={() => setTab('archived')}
            >
              Archived ({archivedProjects.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${tab === 'bin' ? 'active' : ''}`}
              onClick={() => setTab('bin')}
            >
              Recycle Bin · 30 Days ({recycleBin.totalCount})
              {recycleBin.expiredCount > 0 && (
                <span className="badge badge-fail" style={{ marginLeft: 6 }}>
                  {recycleBin.expiredCount} expired
                </span>
              )}
            </button>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void window.qaizen.app.openProjectsFolder()}
          >
            <FolderOpen size={13} /> Open Projects Folder
          </button>
        </div>

        {/* TAB 1: Active Projects */}
        {tab === 'active' && (
          <>
            <p className="card-subtitle" style={{ marginTop: 0, marginBottom: 14 }}>
              Each project opens in its own isolated workspace so you never mix up test cases, runs, or bugs across projects.
            </p>
            {activeProjects.length === 0 ? (
              <div style={{ padding: '18px 8px 10px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
                No active projects right now. Pick a <strong>QA Project Type</strong> below to create one, check{' '}
                <strong>Archived ({archivedProjects.length})</strong>, or click <strong>Load Sample Project</strong>.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {activeProjects.map((p) => renderProjectCard(p, false))}
              </div>
            )}
          </>
        )}

        {/* TAB 2: Archived Projects */}
        {tab === 'archived' && (
          <>
            <p className="card-subtitle" style={{ marginTop: 0, marginBottom: 14 }}>
              Archived projects stay safely on your computer without expiring and keep contributing to your OJT portfolio. Click <strong>Revert to Active</strong> anytime.
            </p>
            {archivedProjects.length === 0 ? (
              <div className="empty-state" style={{ padding: 28 }}>
                <Archive size={28} color="var(--ink-muted)" />
                <h3>No archived projects</h3>
                <p>Click <strong>Archive</strong> on any finished or paused project card to tidy up your Active Projects list without deleting anything.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {archivedProjects.map((p) => renderProjectCard(p, true))}
              </div>
            )}
          </>
        )}

        {/* TAB 3: 30-Day Recycle Bin */}
        {tab === 'bin' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <p className="card-subtitle" style={{ margin: 0 }}>
                Deleted projects, MyKaizen reports/achievements, and project records stay here for <strong>{recycleBin.retentionDays} days</strong> so you can revert mistakes. QAizen notifies you and asks for confirmation before auto-deleting expired items.
              </p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(
                  [
                    ['all', `All (${recycleBin.totalCount})`],
                    ['project', `Projects (${recycleBin.items.filter((i) => i.scope === 'project').length})`],
                    ['mykaizen', `MyKaizen (${recycleBin.items.filter((i) => i.scope === 'mykaizen').length})`],
                    ['project_record', `Project Records (${recycleBin.items.filter((i) => i.scope === 'project_record').length})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`btn btn-sm ${binScopeFilter === key ? 'btn-primary' : ''}`}
                    onClick={() => setBinScopeFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredBinItems.length === 0 ? (
              <div className="empty-state" style={{ padding: 30 }}>
                <Trash2 size={30} color="var(--ink-muted)" />
                <h3>Recycle Bin is empty</h3>
                <p>Deleted projects, daily reports, achievements, test cases, and bugs stay recoverable here for 30 days.</p>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Deleted Item</th>
                      <th>Deleted On</th>
                      <th>30-Day Retention</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBinItems.map((item) => (
                      <tr key={`${item.scope}:${item.projectId ?? 'global'}:${item.entityType}:${item.id}`}>
                        <td>
                          <span className="badge">{SCOPE_LABELS[item.scope]}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.title}</div>
                          <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{item.subtitle}</div>
                        </td>
                        <td style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                          {new Date(item.deletedAt).toLocaleDateString()}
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
                            onClick={() => onRestoreBinItem(item)}
                          >
                            <RotateCcw size={13} /> Revert / Restore
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-ghost btn-sm"
                            onClick={() => onPurgeBinItem(item)}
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
        )}
      </div>

      {/* Start by QA Project Type */}
      {tab === 'active' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Create New Project by QA Type</h3>
              <p className="card-subtitle">
                Pre-selects the recommended test type groups for your assignment — customizable anytime in Setup &amp; Intake.
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
            {PROJECT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onCreateWithPreset(preset.id)}
                style={{
                  textAlign: 'left',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: '14px 15px',
                  background: 'var(--bg-surface-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  transition: 'border-color 0.12s ease, background 0.12s ease',
                }}
                className="preset-card"
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  {PRESET_ICONS[preset.id]}
                  <span className="badge">{preset.groups.length} groups</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginTop: 2 }}>{preset.label}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)', flex: 1 }}>
                  {preset.subtitle}
                </div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  Use template <ArrowRight size={12} />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
