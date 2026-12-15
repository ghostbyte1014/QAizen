/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  BUG_PRIORITIES,
  BUG_PRIORITY_INFO,
  BUG_SEVERITIES,
  BUG_SEVERITY_INFO,
  BUG_STATUSES,
  TEST_GROUP_MAP,
  type BugPriority,
  type BugSeverity,
  type BugStatus,
  type TestGroupId,
} from '@shared/constants';
import type { BugRecord, CreateBugInput, ProjectWorkspaceData } from '@shared/types';

interface BugEditorModalProps {
  open: boolean;
  workspace: ProjectWorkspaceData;
  editingBug?: BugRecord | null;
  prefill?: Partial<CreateBugInput> | null;
  onClose: () => void;
  onSave: (data: CreateBugInput, editingId?: string) => Promise<void>;
}

export const BugEditorModal: React.FC<BugEditorModalProps> = ({
  open,
  workspace,
  editingBug,
  prefill,
  onClose,
  onSave,
}) => {
  const { project, modules, requirements, testCases, testRuns } = workspace;

  const [title, setTitle] = useState('');
  const [testCaseId, setTestCaseId] = useState('');
  const [testRunId, setTestRunId] = useState('');
  const [requirementId, setRequirementId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [testGroup, setTestGroup] = useState<string>('');
  const [environmentBuild, setEnvironmentBuild] = useState('');
  const [stepsToReproduce, setStepsToReproduce] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [actualResult, setActualResult] = useState('');
  const [severity, setSeverity] = useState<BugSeverity>('Medium');
  const [priority, setPriority] = useState<BugPriority>('P2');
  const [status, setStatus] = useState<BugStatus>('New');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingBug) {
      setTitle(editingBug.title);
      setTestCaseId(editingBug.testCaseId ?? '');
      setTestRunId(editingBug.testRunId ?? '');
      setRequirementId(editingBug.requirementId ?? '');
      setModuleId(editingBug.moduleId ?? '');
      setTestGroup(editingBug.testGroup ?? '');
      setEnvironmentBuild(editingBug.environmentBuild);
      setStepsToReproduce(editingBug.stepsToReproduce);
      setExpectedResult(editingBug.expectedResult);
      setActualResult(editingBug.actualResult);
      setSeverity(editingBug.severity);
      setPriority(editingBug.priority);
      setStatus(editingBug.status);
    } else {
      const defaultEnv = `${project.environment}${project.buildVersion ? ` — Build ${project.buildVersion}` : ''}`;
      setTitle(prefill?.title ?? '');
      setTestCaseId(prefill?.testCaseId ?? '');
      setTestRunId(prefill?.testRunId ?? '');
      setRequirementId(prefill?.requirementId ?? '');
      setModuleId(prefill?.moduleId ?? '');
      setTestGroup(prefill?.testGroup ?? '');
      setEnvironmentBuild(prefill?.environmentBuild ?? defaultEnv);
      setStepsToReproduce(prefill?.stepsToReproduce ?? '');
      setExpectedResult(prefill?.expectedResult ?? '');
      setActualResult(prefill?.actualResult ?? '');
      setSeverity(prefill?.severity ?? 'High');
      setPriority(prefill?.priority ?? 'P2');
      setStatus(prefill?.status ?? 'New');
    }
  }, [open, editingBug, prefill, project.environment, project.buildVersion]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Bug title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(
        {
          title: title.trim(),
          testCaseId: testCaseId || null,
          testRunId: testRunId || null,
          requirementId: requirementId || null,
          moduleId: moduleId || null,
          testGroup: (testGroup as TestGroupId) || null,
          environmentBuild,
          stepsToReproduce,
          expectedResult,
          actualResult,
          severity,
          priority,
          status,
        },
        editingBug?.id,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save bug.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>
            {editingBug
              ? `Edit ${editingBug.id}`
              : prefill?.testCaseId
                ? `Create Bug from Failed Case (${prefill.testCaseId})`
                : 'Report New Bug'}
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
        >
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            <div className="field">
              <label>
                Bug Title <span className="field-req">*</span>
                <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                  (Tip: [Module] Action: what went wrong)
                </span>
              </label>
              <input
                className="input"
                autoFocus
                placeholder="e.g., [Registration] Submit accepts whitespace-only Full Name"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>Severity (Impact)</label>
                <select
                  className="select"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as BugSeverity)}
                >
                  {BUG_SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {s} — {BUG_SEVERITY_INFO[s].meaning}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Suggested Priority</label>
                <select
                  className="select"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as BugPriority)}
                >
                  {BUG_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p} — {BUG_PRIORITY_INFO[p]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Status</label>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as BugStatus)}
                >
                  {BUG_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Environment &amp; Build</label>
                <input
                  className="input"
                  placeholder="e.g., Staging — Build 1.2 (Chrome 132)"
                  value={environmentBuild}
                  onChange={(e) => setEnvironmentBuild(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Test Type Group</label>
                <select
                  className="select"
                  value={testGroup}
                  onChange={(e) => setTestGroup(e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {project.groupsInScope.map((gId) => (
                    <option key={gId} value={gId}>
                      {TEST_GROUP_MAP[gId]?.label ?? gId}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>Module</label>
                <select className="select" value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                  <option value="">Unassigned</option>
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Linked Test Case</label>
                <select className="select" value={testCaseId} onChange={(e) => setTestCaseId(e.target.value)}>
                  <option value="">None</option>
                  {testCases.map((tc) => (
                    <option key={tc.id} value={tc.id}>
                      {tc.id}: {tc.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>Linked Run / Requirement</label>
                <select
                  className="select"
                  value={testRunId}
                  onChange={(e) => setTestRunId(e.target.value)}
                >
                  <option value="">No Test Run</option>
                  {testRuns.map((run) => (
                    <option key={run.id} value={run.id}>
                      {run.id}: {run.buildVersion || run.runDate}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {requirements.length > 0 && (
              <div className="field">
                <label>Linked Requirement</label>
                <select
                  className="select"
                  value={requirementId}
                  onChange={(e) => setRequirementId(e.target.value)}
                >
                  <option value="">None</option>
                  {requirements.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id}: {r.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="field">
              <label>Steps to Reproduce</label>
              <textarea
                className="textarea"
                placeholder={'1. Go to ...\n2. Enter ...\n3. Click ...'}
                value={stepsToReproduce}
                onChange={(e) => setStepsToReproduce(e.target.value)}
              />
            </div>

            <div className="form-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Expected Result</label>
                <textarea
                  className="textarea"
                  placeholder="What should happen according to requirements..."
                  value={expectedResult}
                  onChange={(e) => setExpectedResult(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Actual Result</label>
                <textarea
                  className="textarea"
                  placeholder="What actually happened..."
                  value={actualResult}
                  onChange={(e) => setActualResult(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
              {saving ? 'Saving...' : editingBug ? 'Save Bug Changes' : 'Save Bug Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
