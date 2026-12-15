/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Edit2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  BUG_SEVERITIES,
  BUG_SEVERITY_INFO,
  BUG_STATUSES,
  BUG_STATUS_TRANSITIONS,
  TEST_GROUP_MAP,
  type BugStatus,
} from '@shared/constants';
import type { BugRecord, DeletableEntityType, ProjectWorkspaceData } from '@shared/types';
import { EvidencePanel } from '../components/EvidencePanel';

interface BugsViewProps {
  workspace: ProjectWorkspaceData;
  retestOnly?: boolean;
  initialBugId?: string | null;
  onRefresh: () => Promise<void>;
  onOpenNewBug: () => void;
  onEditBug: (bug: BugRecord) => void;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const BugsView: React.FC<BugsViewProps> = ({
  workspace,
  retestOnly = false,
  initialBugId = null,
  onRefresh,
  onOpenNewBug,
  onEditBug,
  onRequestDelete,
  onNotify,
}) => {
  const { project, modules, bugs, evidence } = workspace;

  const [selectedId, setSelectedId] = useState<string | null>(initialBugId ?? bugs[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');

  useEffect(() => {
    if (initialBugId) {
      setSelectedId(initialBugId);
    }
  }, [initialBugId]);

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.id, m.name])), [modules]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bugs.filter((b) => {
      if (retestOnly && b.status !== 'Fixed' && b.status !== 'Ready for Retest') {
        return false;
      }
      if (!retestOnly && statusFilter && b.status !== statusFilter) return false;
      if (severityFilter && b.severity !== severityFilter) return false;
      if (
        q &&
        !`${b.id} ${b.title} ${b.stepsToReproduce} ${b.actualResult} ${b.environmentBuild}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bugs, retestOnly, statusFilter, severityFilter, search]);

  const selected = filtered.find((b) => b.id === selectedId) ?? filtered[0] ?? null;

  const handleChangeStatus = async (bug: BugRecord, nextStatus: BugStatus) => {
    try {
      await window.qaizen.bugs.update(project.id, { id: bug.id, status: nextStatus });
      await onRefresh();
      onNotify(`${bug.id} moved to "${nextStatus}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update bug status.', true);
    }
  };

  const handleDuplicate = async (bug: BugRecord) => {
    try {
      const copy = await window.qaizen.bugs.duplicate(project.id, bug.id);
      setSelectedId(copy.id);
      await onRefresh();
      onNotify(`Duplicated ${bug.id} as ${copy.id}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not duplicate bug.', true);
    }
  };

  const selectedEvidence = selected
    ? evidence.filter((ev) => ev.linkedType === 'bug' && ev.linkedId === selected.id)
    : [];

  return (
    <div className="split-view">
      {/* Left Bug List */}
      <div className="split-list">
        <div className="split-list-toolbar">
          <div style={{ display: 'flex', gap: 6 }}>
            <div style={{ position: 'relative', flex: 1 }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 9, top: 10, color: 'var(--ink-muted)' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 28 }}
                placeholder={retestOnly ? 'Search Retest & Regression...' : 'Search bugs...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {!retestOnly && (
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewBug}>
                <Plus size={14} /> Add
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: retestOnly ? '1fr' : '1fr 1fr', gap: 6 }}>
            {!retestOnly && (
              <select
                className="select"
                style={{ padding: '5px 7px', fontSize: 12 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                {BUG_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <select
              className="select"
              style={{ padding: '5px 7px', fontSize: 12 }}
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
            >
              <option value="">All Severities</option>
              {BUG_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="split-list-items">
          {filtered.length === 0 ? (
            <div className="empty-state" style={{ padding: 28 }}>
              <p>
                {retestOnly
                  ? 'No bugs currently in Fixed or Ready for Retest status.'
                  : 'No bugs match these filters.'}
              </p>
              {!retestOnly && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenNewBug}>
                  <Plus size={14} /> Report Bug
                </button>
              )}
            </div>
          ) : (
            filtered.map((bug) => (
              <button
                key={bug.id}
                type="button"
                className={`list-row ${selected?.id === bug.id ? 'selected' : ''}`}
                onClick={() => setSelectedId(bug.id)}
              >
                <div className="list-row-top">
                  <span className="mono" style={{ color: 'var(--kaizen-red)', fontWeight: 700 }}>
                    {bug.id}
                  </span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <span className={`badge badge-${bug.severity.toLowerCase()}`}>{bug.severity}</span>
                    <span className="badge">{bug.priority}</span>
                  </div>
                </div>
                <div className="list-row-title">{bug.title}</div>
                <div className="list-row-meta">
                  <span
                    className={`badge ${
                      bug.status === 'Closed'
                        ? 'badge-pass'
                        : bug.status === 'Reopened'
                          ? 'badge-fail'
                          : bug.status === 'Ready for Retest' || bug.status === 'Fixed'
                            ? 'badge-accent'
                            : ''
                    }`}
                  >
                    {bug.status}
                  </span>
                  {bug.moduleId && <span>{moduleMap.get(bug.moduleId)}</span>}
                  {bug.testCaseId && <span className="mono">· {bug.testCaseId}</span>}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Right Bug Detail */}
      <div className="split-detail">
        {!selected ? (
          <div className="empty-state">
            <h3>{retestOnly ? 'Retest and Regression Clear' : 'Select a Bug Report'}</h3>
            <p>
              {retestOnly
                ? 'Move a bug to "Fixed" or "Ready for Retest" to verify it here.'
                : 'Select a bug on the left, or mark a test case Fail in Test Runs to pre-fill a bug automatically.'}
            </p>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
              <div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                  <span className="mono badge badge-fail">{selected.id}</span>
                  <span
                    className={`badge badge-${selected.severity.toLowerCase()}`}
                    title={BUG_SEVERITY_INFO[selected.severity].meaning}
                  >
                    {selected.severity}
                  </span>
                  <span className="badge">{selected.priority}</span>
                  <span className="badge badge-accent">{selected.status}</span>
                </div>
                <h2 style={{ margin: 0, fontSize: 18 }}>{selected.title}</h2>
              </div>

              <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'flex-start' }}>
                <button type="button" className="btn btn-sm" onClick={() => onEditBug(selected)}>
                  <Edit2 size={13} /> Edit
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleDuplicate(selected)}
                >
                  <Copy size={13} /> Duplicate
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={() => onRequestDelete('bug', selected.id)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* Lifecycle Transition Bar (Section 9.1) */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 8 }}>
                Lifecycle Transition (Current: {selected.status})
              </div>

              {selected.status === 'Fixed' || selected.status === 'Ready for Retest' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-success btn-sm"
                    onClick={() => void handleChangeStatus(selected, 'Closed')}
                  >
                    <CheckCircle2 size={14} /> Pass Retest → Close Bug
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void handleChangeStatus(selected, 'Reopened')}
                  >
                    <RotateCcw size={14} /> Fail Retest → Reopen
                  </button>
                  {selected.status === 'Fixed' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleChangeStatus(selected, 'Ready for Retest')}
                    >
                      Mark Ready for Retest
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {(BUG_STATUS_TRANSITIONS[selected.status] ?? []).map((nextSt) => (
                    <button
                      key={nextSt}
                      type="button"
                      className={`btn btn-sm ${
                        nextSt === 'Closed'
                          ? 'btn-success'
                          : nextSt === 'Ready for Retest' || nextSt === 'Fixed'
                            ? 'btn-primary'
                            : ''
                      }`}
                      onClick={() => void handleChangeStatus(selected, nextSt)}
                    >
                      → {nextSt}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Metadata strip */}
            <div className="form-row-3" style={{ fontSize: 12.5, marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Environment &amp; Build</div>
                <strong>
                  {selected.environmentBuild || <span className="to-fill-cue">To fill in</span>}
                </strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Module &amp; Group</div>
                <strong>
                  {selected.moduleId ? moduleMap.get(selected.moduleId) : 'Unassigned'}
                  {selected.testGroup
                    ? ` · ${TEST_GROUP_MAP[selected.testGroup]?.shortLabel ?? selected.testGroup}`
                    : ''}
                </strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Traceability Links</div>
                <strong className="mono">
                  {[selected.testCaseId, selected.testRunId, selected.requirementId]
                    .filter(Boolean)
                    .join(' · ') || 'None'}
                </strong>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Steps to Reproduce</strong>
              {selected.stepsToReproduce ? (
                <div className="pre-text">{selected.stepsToReproduce}</div>
              ) : (
                <div style={{ marginTop: 4 }}>
                  <span className="to-fill-cue">To fill in</span>
                </div>
              )}
            </div>

            <div className="form-row" style={{ marginBottom: 14 }}>
              <div>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Expected Result</strong>
                {selected.expectedResult ? (
                  <div className="pre-text">{selected.expectedResult}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>
              <div>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Actual Result</strong>
                {selected.actualResult ? (
                  <div
                    className="pre-text"
                    style={{ background: 'var(--status-fail-bg)', borderColor: '#f2c3c1' }}
                  >
                    {selected.actualResult}
                  </div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>
            </div>

            <EvidencePanel
              projectId={project.id}
              linkedType="bug"
              linkedId={selected.id}
              items={selectedEvidence}
              onChanged={onRefresh}
              onNotify={onNotify}
            />
          </div>
        )}
      </div>
    </div>
  );
};
