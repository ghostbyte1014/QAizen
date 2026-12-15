/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useMemo, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import type { ProjectWorkspaceData } from '@shared/types';

interface QuickPaletteModalProps {
  mode: 'palette' | 'shortcuts' | null;
  workspace: ProjectWorkspaceData | null;
  onClose: () => void;
  onNavigate: (section: string, opts?: { bugId?: string }) => void;
  onOpenAi: () => void;
}

const SHORTCUTS = [
  ['Ctrl + H', 'Return to All Projects & Whole-App OJT Hub (exits current project workspace)'],
  ['Ctrl + Shift + N', 'Create a new QA Project'],
  ['Ctrl + N', 'Add a new record in the active section (Test Case, Bug, Run, Requirement, Daily Report)'],
  ['Ctrl + K', 'Open Quick Jump palette to search sections, Test Cases, Bugs, or Requirements'],
  ['Ctrl + Shift + A', 'Open AI Assistance (Groq) drafting modal'],
  ['Ctrl + Shift + T', 'Toggle Warm Paper (Light) / Midnight Ink (Dark) Theme'],
  ['Ctrl + L', 'Lock QAizen immediately (Windows Security)'],
  ['F1', 'Open Interactive Tutorial & QA Workflow Guide'],
  ['Ctrl + /', 'Open this Keyboard Shortcuts reference'],
  ['Esc', 'Close the active modal or palette'],
] as const;

export const QuickPaletteModal: React.FC<QuickPaletteModalProps> = ({
  mode,
  workspace,
  onClose,
  onNavigate,
  onOpenAi,
}) => {
  const [query, setQuery] = useState('');

  const items = useMemo(() => {
    const base: Array<{ label: string; category: string; action: () => void }> = [
      { label: 'All Projects & OJT Hub', category: 'Global', action: () => onNavigate('home') },
      { label: 'Tutorial & QA Workflow Guide (Plan → Do → Check → Act)', category: 'Help', action: () => onNavigate('tutorial') },
      {
        label: workspace
          ? `Project MyKaizen · Accomplishment Reports (${workspace.project.title})`
          : 'Whole-App MyKaizen · Personal Accomplishment Reports (All Projects)',
        category: 'MyKaizen',
        action: () => onNavigate('daily-log'),
      },
      {
        label: workspace
          ? `Project MyKaizen · Achievements (${workspace.project.title})`
          : 'Whole-App MyKaizen · Achievements (All & Completed)',
        category: 'MyKaizen',
        action: () => onNavigate('achievements'),
      },
      { label: 'MyKaizen · Portfolio Growth, Ideas & Weekly Reflection', category: 'MyKaizen', action: () => onNavigate('kaizen') },
      { label: 'Reports & PDF Export', category: 'Export', action: () => onNavigate('reports') },
      { label: 'Settings, Security, AI & Backup', category: 'Settings', action: () => onNavigate('settings') },
    ];

    if (workspace) {
      base.splice(
        2,
        0,
        { label: `Overview & Guided Flow (${workspace.project.title})`, category: 'Project', action: () => onNavigate('dashboard') },
        { label: '1. Plan · Setup & Intake (Scope, Modules, Roles, Docs, Timeline)', category: 'Plan', action: () => onNavigate('setup') },
        { label: '1. Plan · Docs & Go/No-Go Readiness Check', category: 'Plan', action: () => onNavigate('intake') },
        { label: '1. Plan · Requirements & Traceability', category: 'Plan', action: () => onNavigate('requirements') },
        { label: '1. Plan · Test Cases', category: 'Plan', action: () => onNavigate('test-cases') },
        { label: '2. Do · Test Runs', category: 'Do', action: () => onNavigate('test-runs') },
        { label: '3. Check · Bugs', category: 'Check', action: () => onNavigate('bugs') },
        { label: '4. Act · Retest and Regression', category: 'Act', action: () => onNavigate('retest') },
        { label: '4. Act · Lessons Learned', category: 'Act', action: () => onNavigate('lessons') },
        { label: 'AI Assistance (Groq Drafts)', category: 'Action', action: onOpenAi },
        { label: 'Project Trash', category: 'Project', action: () => onNavigate('trash') },
      );
    }

    if (workspace) {
      for (const b of workspace.bugs) {
        base.push({
          label: `${b.id}: ${b.title} (${b.severity} · ${b.status})`,
          category: 'Bug',
          action: () => onNavigate('bugs', { bugId: b.id }),
        });
      }
      for (const tc of workspace.testCases) {
        base.push({
          label: `${tc.id}: ${tc.title}`,
          category: 'Test Case',
          action: () => onNavigate('test-cases'),
        });
      }
      for (const req of workspace.requirements) {
        base.push({
          label: `${req.id}: ${req.title}`,
          category: 'Requirement',
          action: () => onNavigate('requirements'),
        });
      }
    }

    const q = query.trim().toLowerCase();
    if (!q) return base.slice(0, 16);
    return base.filter((it) => `${it.category} ${it.label}`.toLowerCase().includes(q)).slice(0, 20);
  }, [workspace, query, onNavigate, onOpenAi]);

  if (!mode) return null;

  if (mode === 'shortcuts') {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Keyboard size={17} color="var(--accent)" /> Keyboard Shortcuts
            </h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
          <div className="modal-body">
            <table className="data-table">
              <tbody>
                {SHORTCUTS.map(([keys, desc]) => (
                  <tr key={keys}>
                    <td style={{ width: 150 }}>
                      <span className="badge mono">{keys}</span>
                    </td>
                    <td>{desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Search size={16} color="var(--ink-muted)" />
          <input
            autoFocus
            className="input"
            style={{ border: 'none', boxShadow: 'none', padding: '4px 0' }}
            placeholder="Jump to a section, TC-xxx, BUG-xxx, or REQ-xxx..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && items[0]) {
                items[0].action();
                setQuery('');
                onClose();
              }
            }}
          />
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        <div style={{ maxHeight: 360, overflowY: 'auto' }}>
          {items.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--ink-muted)' }}>
              No matching sections or records.
            </div>
          ) : (
            items.map((it, idx) => (
              <button
                key={`${it.category}-${idx}`}
                type="button"
                className="list-row"
                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
                onClick={() => {
                  it.action();
                  setQuery('');
                  onClose();
                }}
              >
                <span style={{ fontWeight: 500 }}>{it.label}</span>
                <span className="badge">{it.category}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
