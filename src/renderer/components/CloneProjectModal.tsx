/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useState } from 'react';
import { Copy, Info, X } from 'lucide-react';
import { PROJECT_ENVIRONMENTS, type ProjectEnvironment } from '@shared/constants';
import type {
  CloneProjectForNewVersionInput,
  CloneProjectMode,
  CloneProjectResult,
  ProjectSummary,
} from '@shared/types';

interface CloneProjectModalProps {
  open: boolean;
  sourceProject: ProjectSummary | null;
  onClose: () => void;
  onCloned: (result: CloneProjectResult) => Promise<void>;
}

function suggestNextBuild(currentBuild: string): string {
  const trimmed = currentBuild.trim();
  if (!trimmed) return '2.0';
  const match = trimmed.match(/^(.*?)(\d+)(\D*)$/);
  if (match) {
    const nextNum = Number(match[2]) + 1;
    return `${match[1]}${nextNum}${match[3]}`;
  }
  return `${trimmed}.1`;
}

function suggestNextTitle(currentTitle: string, nextBuild: string): string {
  const cleanTitle = currentTitle.trim();
  if (/\bv?\d+(\.\d+)+\b/i.test(cleanTitle)) {
    return cleanTitle.replace(/\b(v?)\d+(\.\d+)+\b/i, `$1${nextBuild}`);
  }
  return nextBuild ? `${cleanTitle} (Build ${nextBuild})` : `${cleanTitle} — Next Version`;
}

interface SourceBreakdown {
  modules: number;
  requirements: number;
  activeCases: number;
  passed: number;
  failed: number;
  blocked: number;
  unexecuted: number;
  unclosedBugs: number;
}

export const CloneProjectModal: React.FC<CloneProjectModalProps> = ({
  open,
  sourceProject,
  onClose,
  onCloned,
}) => {
  const [title, setTitle] = useState('');
  const [buildVersion, setBuildVersion] = useState('');
  const [environment, setEnvironment] = useState<ProjectEnvironment>('Staging');
  const [url, setUrl] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [mode, setMode] = useState<CloneProjectMode>('failed_blocked_only');
  const [carryOverUnclosedBugs, setCarryOverUnclosedBugs] = useState(true);
  const [archiveSourceProject, setArchiveSourceProject] = useState(false);

  const [breakdown, setBreakdown] = useState<SourceBreakdown | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !sourceProject) return;
    const nextBuild = suggestNextBuild(sourceProject.buildVersion);
    setBuildVersion(nextBuild);
    setTitle(suggestNextTitle(sourceProject.title, nextBuild));
    setEnvironment(sourceProject.environment);
    setUrl(sourceProject.url || '');
    setStartDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
    setMode('failed_blocked_only');
    setCarryOverUnclosedBugs(true);
    setArchiveSourceProject(sourceProject.status === 'Completed');
    setError(null);
    setBreakdown(null);
    setLoadingCounts(true);

    let active = true;
    void window.qaizen.projects
      .loadWorkspace(sourceProject.id)
      .then((ws) => {
        if (!active) return;
        const runOrder = new Map<string, number>();
        [...ws.testRuns]
          .sort((a, b) => a.runDate.localeCompare(b.runDate) || a.createdAt.localeCompare(b.createdAt))
          .forEach((r, idx) => runOrder.set(r.id, idx));

        const latestByCase = new Map<string, { result: string; order: number; ts: string }>();
        for (const r of ws.testResults) {
          if (r.result === 'not_run') continue;
          const order = runOrder.get(r.runId) ?? -1;
          const ts = r.executedAt || r.updatedAt || '';
          const prev = latestByCase.get(r.testCaseId);
          if (!prev || order > prev.order || (order === prev.order && ts > prev.ts)) {
            latestByCase.set(r.testCaseId, { result: r.result, order, ts });
          }
        }

        const activeCases = ws.testCases.filter((tc) => tc.status !== 'Deprecated');
        const passed = activeCases.filter((tc) => latestByCase.get(tc.id)?.result === 'pass').length;
        const failed = activeCases.filter((tc) => latestByCase.get(tc.id)?.result === 'fail').length;
        const blocked = activeCases.filter((tc) => latestByCase.get(tc.id)?.result === 'blocked').length;
        const unexecuted = activeCases.filter((tc) => !latestByCase.has(tc.id)).length;
        const unclosedBugs = ws.bugs.filter(
          (b) => !['Closed', 'Rejected', 'Duplicate'].includes(b.status),
        ).length;

        setBreakdown({
          modules: ws.modules.length,
          requirements: ws.requirements.length,
          activeCases: activeCases.length,
          passed,
          failed,
          blocked,
          unexecuted,
          unclosedBugs,
        });
      })
      .catch(() => {
        // Non-fatal; user can still submit clone
      })
      .finally(() => {
        if (active) setLoadingCounts(false);
      });

    return () => {
      active = false;
    };
  }, [open, sourceProject]);

  if (!open || !sourceProject) return null;

  const carryOverCasesCount = breakdown
    ? breakdown.failed + breakdown.blocked + breakdown.unexecuted
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('New project title is required.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError('Testing End Date cannot be earlier than Testing Start Date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: CloneProjectForNewVersionInput = {
        sourceProjectId: sourceProject.id,
        title: title.trim(),
        buildVersion: buildVersion.trim(),
        environment,
        url: url.trim(),
        startDate,
        endDate,
        mode,
        carryOverUnclosedBugs,
        archiveSourceProject,
      };
      const result = await window.qaizen.projects.cloneForNewVersion(payload);
      await onCloned(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clone project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Copy size={16} color="var(--accent)" /> Clone for New Build / Version
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            <div className="alert alert-info" style={{ marginBottom: 14 }}>
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: 12.2 }}>
                Cloning from <strong>{sourceProject.title}</strong>
                {sourceProject.buildVersion ? ` (Build ${sourceProject.buildVersion})` : ''}. The new
                version opens as an <strong>independent QA project</strong> — you can freely add new
                modules, requirements, and test cases for new features without affecting the previous
                version.
              </div>
            </div>

            {/* Source Execution Breakdown */}
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                padding: '9px 12px',
                borderRadius: 8,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                marginBottom: 14,
                fontSize: 12,
                alignItems: 'center',
              }}
            >
              {loadingCounts || !breakdown ? (
                <span className="muted">Inspecting source project results...</span>
              ) : (
                <>
                  <strong style={{ marginRight: 4 }}>Source Results:</strong>
                  <span className="badge badge-fail">{breakdown.failed} Failed</span>
                  <span className="badge badge-blocked">{breakdown.blocked} Blocked</span>
                  {breakdown.unexecuted > 0 && (
                    <span className="badge">{breakdown.unexecuted} Unexecuted</span>
                  )}
                  <span className="badge badge-pass">{breakdown.passed} Passed</span>
                  <span className="badge badge-accent">{breakdown.unclosedBugs} Unclosed Bugs</span>
                </>
              )}
            </div>

            <div className="form-row">
              <div className="field">
                <label>
                  New Project Title <span className="field-req">*</span>
                </label>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Records System (Build 1.3)"
                  autoFocus
                />
              </div>
              <div className="field">
                <label>New Build / Version</label>
                <input
                  className="input mono"
                  value={buildVersion}
                  onChange={(e) => setBuildVersion(e.target.value)}
                  placeholder="e.g., 1.3 or 2.0"
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Environment</label>
                <select
                  className="select"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as ProjectEnvironment)}
                >
                  {PROJECT_ENVIRONMENTS.map((env) => (
                    <option key={env} value={env}>
                      {env}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Target URL (Optional)</label>
                <input
                  className="input"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://staging.example.com"
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Testing Start Date</label>
                <input
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Testing End Date (Optional)</label>
                <input
                  type="date"
                  className="input"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            {/* Test Case Carry-Over Mode */}
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Which Test Cases to Clone?</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label
                  className={`chip-check ${mode === 'failed_blocked_only' ? 'checked' : ''}`}
                  style={{ flexDirection: 'column', gap: 4, padding: '10px 12px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 12.5 }}>
                    <input
                      type="radio"
                      name="cloneMode"
                      checked={mode === 'failed_blocked_only'}
                      onChange={() => setMode('failed_blocked_only')}
                    />
                    Failed &amp; Blocked Only (Retest Carry-Over)
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', paddingLeft: 21 }}>
                    Clones{' '}
                    <strong>
                      {breakdown ? carryOverCasesCount : 'Failed, Blocked & Unexecuted'}
                    </strong>{' '}
                    test case(s). Summarizes all{' '}
                    <strong>{breakdown ? breakdown.passed : 'previously Passed'}</strong> Passed
                    case(s) as a <strong>Baseline Reference Note</strong> in Setup &amp; Intake.
                  </div>
                </label>

                <label
                  className={`chip-check ${mode === 'all_active' ? 'checked' : ''}`}
                  style={{ flexDirection: 'column', gap: 4, padding: '10px 12px' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 12.5 }}>
                    <input
                      type="radio"
                      name="cloneMode"
                      checked={mode === 'all_active'}
                      onChange={() => setMode('all_active')}
                    />
                    All Active Test Cases (Full Regression)
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', paddingLeft: 21 }}>
                    Clones all <strong>{breakdown ? breakdown.activeCases : 'non-deprecated'}</strong>{' '}
                    active test case(s) with 0 old runs so you can retest fixes{' '}
                    <strong>and</strong> smoke-check previously Passed flows for regressions.
                  </div>
                </label>
              </div>
            </div>

            {/* Extra Carry-Over Options */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={carryOverUnclosedBugs}
                  onChange={(e) => setCarryOverUnclosedBugs(e.target.checked)}
                />
                Carry over unclosed bugs ({breakdown ? breakdown.unclosedBugs : 'Open / Fixed / Retest'}{' '}
                bug(s) — closed bugs stay archived in the previous version)
              </label>
              {sourceProject.status !== 'Archived' && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={archiveSourceProject}
                    onChange={(e) => setArchiveSourceProject(e.target.checked)}
                  />
                  Archive &ldquo;{sourceProject.title}&rdquo; after cloning (moves it to Archived Projects; revertible anytime)
                </label>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Copy size={14} /> {saving ? 'Cloning Version...' : 'Clone & Open New Version'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
