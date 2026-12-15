/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Copy, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import {
  TEST_CASE_PRIORITIES,
  TEST_CASE_STATUSES,
  TEST_GROUP_MAP,
  type TestCasePriority,
  type TestCaseStatus,
  type TestGroupId,
} from '@shared/constants';
import type {
  DeletableEntityType,
  ProjectWorkspaceData,
  TestCaseRecord,
} from '@shared/types';
import { EvidencePanel } from '../components/EvidencePanel';

interface TestCasesViewProps {
  workspace: ProjectWorkspaceData;
  initialGroupFilter?: TestGroupId | '';
  initialModuleFilter?: string;
  prefillRequirementId?: string | null;
  openCreateSignal: number;
  onRefresh: () => Promise<void>;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const TestCasesView: React.FC<TestCasesViewProps> = ({
  workspace,
  initialGroupFilter = '',
  initialModuleFilter = '',
  prefillRequirementId = null,
  openCreateSignal,
  onRefresh,
  onRequestDelete,
  onNotify,
}) => {
  const { project, modules, roles, requirements, testCases, testResults, bugs, evidence } = workspace;

  const [selectedId, setSelectedId] = useState<string | null>(testCases[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>(initialGroupFilter);
  const [moduleFilter, setModuleFilter] = useState<string>(initialModuleFilter);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TestCaseRecord | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [requirementId, setRequirementId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [roleId, setRoleId] = useState('');
  const [testGroup, setTestGroup] = useState<TestGroupId>(project.groupsInScope[0] ?? 'Functional');
  const [preconditions, setPreconditions] = useState('');
  const [steps, setSteps] = useState('');
  const [expectedResult, setExpectedResult] = useState('');
  const [priority, setPriority] = useState<TestCasePriority>('Medium');
  const [status, setStatus] = useState<TestCaseStatus>('Draft');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setGroupFilter(initialGroupFilter);
  }, [initialGroupFilter]);

  useEffect(() => {
    setModuleFilter(initialModuleFilter);
  }, [initialModuleFilter]);

  const openNew = React.useCallback(
    (reqIdOverride?: string | null) => {
      const linkedReq = reqIdOverride
        ? requirements.find((r) => r.id === reqIdOverride)
        : null;
      setEditing(null);
      setTitle('');
      setRequirementId(linkedReq?.id ?? '');
      setModuleId(linkedReq?.moduleId ?? moduleFilter ?? '');
      setRoleId('');
      setTestGroup(
        (groupFilter as TestGroupId) || project.groupsInScope[0] || 'Functional',
      );
      setPreconditions('');
      setSteps('');
      setExpectedResult('');
      setPriority('Medium');
      setStatus('Draft');
      setModalOpen(true);
    },
    [groupFilter, moduleFilter, project.groupsInScope, requirements],
  );

  useEffect(() => {
    if (openCreateSignal > 0) {
      openNew(prefillRequirementId);
    }
  }, [openCreateSignal, prefillRequirementId, openNew]);

  const openEdit = (tc: TestCaseRecord) => {
    setEditing(tc);
    setTitle(tc.title);
    setRequirementId(tc.requirementId ?? '');
    setModuleId(tc.moduleId ?? '');
    setRoleId(tc.roleId ?? '');
    setTestGroup(tc.testGroup);
    setPreconditions(tc.preconditions);
    setSteps(tc.steps);
    setExpectedResult(tc.expectedResult);
    setPriority(tc.priority);
    setStatus(tc.status);
    setModalOpen(true);
  };

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.id, m.name])), [modules]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r.name])), [roles]);
  const reqMap = useMemo(() => new Map(requirements.map((r) => [r.id, r])), [requirements]);

  const latestResultByCase = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of testResults) {
      if (!map.has(r.testCaseId) && r.result !== 'not_run') {
        map.set(r.testCaseId, r.result);
      }
    }
    return map;
  }, [testResults]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return testCases.filter((tc) => {
      if (groupFilter && tc.testGroup !== groupFilter) return false;
      if (moduleFilter && tc.moduleId !== moduleFilter) return false;
      if (statusFilter && tc.status !== statusFilter) return false;
      if (
        q &&
        !`${tc.id} ${tc.title} ${tc.steps} ${tc.expectedResult}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [testCases, search, groupFilter, moduleFilter, statusFilter]);

  const selected = filtered.find((tc) => tc.id === selectedId) ?? filtered[0] ?? null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await window.qaizen.testCases.update(project.id, {
          id: editing.id,
          title: title.trim(),
          requirementId: requirementId || null,
          moduleId: moduleId || null,
          roleId: roleId || null,
          testGroup,
          preconditions,
          steps,
          expectedResult,
          priority,
          status,
        });
        onNotify(`Saved ${editing.id}.`);
      } else {
        const created = await window.qaizen.testCases.create(project.id, {
          title: title.trim(),
          requirementId: requirementId || null,
          moduleId: moduleId || null,
          roleId: roleId || null,
          testGroup,
          preconditions,
          steps,
          expectedResult,
          priority,
          status,
        });
        setSelectedId(created.id);
        onNotify(`Created ${created.id}.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save test case.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tc: TestCaseRecord) => {
    try {
      const copy = await window.qaizen.testCases.duplicate(project.id, tc.id);
      setSelectedId(copy.id);
      await onRefresh();
      onNotify(`Duplicated ${tc.id} as ${copy.id}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not duplicate test case.', true);
    }
  };

  const selectedEvidence = selected
    ? evidence.filter((ev) => ev.linkedType === 'test_case' && ev.linkedId === selected.id)
    : [];
  const selectedBugs = selected ? bugs.filter((b) => b.testCaseId === selected.id) : [];

  return (
    <>
      <div className="split-view">
        {/* Left List */}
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
                  placeholder="Search ID, title, steps..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openNew(null)}>
                <Plus size={14} /> Add
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 90px', gap: 6 }}>
              <select
                className="select"
                style={{ padding: '5px 7px', fontSize: 12 }}
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
              >
                <option value="">All Groups</option>
                {project.groupsInScope.map((gId) => (
                  <option key={gId} value={gId}>
                    {TEST_GROUP_MAP[gId]?.label ?? gId}
                  </option>
                ))}
              </select>

              <select
                className="select"
                style={{ padding: '5px 7px', fontSize: 12 }}
                value={moduleFilter}
                onChange={(e) => setModuleFilter(e.target.value)}
              >
                <option value="">All Modules</option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>

              <select
                className="select"
                style={{ padding: '5px 7px', fontSize: 12 }}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">Status</option>
                {TEST_CASE_STATUSES.map((s) => (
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
                <p>No test cases match these filters.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openNew(null)}>
                  <Plus size={14} /> Add Test Case
                </button>
              </div>
            ) : (
              filtered.map((tc) => {
                const lastRes = latestResultByCase.get(tc.id);
                return (
                  <button
                    key={tc.id}
                    type="button"
                    className={`list-row ${selected?.id === tc.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(tc.id)}
                  >
                    <div className="list-row-top">
                      <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                        {tc.id}
                      </span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        {lastRes && (
                          <span className={`badge badge-${lastRes}`}>
                            {lastRes.toUpperCase()}
                          </span>
                        )}
                        <span className={`badge badge-${tc.priority.toLowerCase()}`}>{tc.priority}</span>
                      </div>
                    </div>
                    <div className="list-row-title">{tc.title}</div>
                    <div className="list-row-meta">
                      <span className="badge badge-accent">
                        {TEST_GROUP_MAP[tc.testGroup]?.shortLabel ?? tc.testGroup}
                      </span>
                      {tc.moduleId && <span>{moduleMap.get(tc.moduleId)}</span>}
                      <span>· {tc.status}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Panel */}
        <div className="split-detail">
          {!selected ? (
            <div className="empty-state">
              <h3>Select a Test Case</h3>
              <p>Pick a test case from the list or press <strong>Ctrl+N</strong> to write a new one.</p>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    <span className="mono badge badge-accent">{selected.id}</span>
                    <span className="badge badge-accent">
                      {TEST_GROUP_MAP[selected.testGroup]?.label ?? selected.testGroup}
                    </span>
                    <span className={`badge badge-${selected.priority.toLowerCase()}`}>
                      {selected.priority} Priority
                    </span>
                    <span className="badge">{selected.status}</span>
                  </div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{selected.title}</h2>
                </div>

                <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'flex-start' }}>
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(selected)}>
                    <Edit2 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleDuplicate(selected)}
                    title="Duplicate test case"
                  >
                    <Copy size={13} /> Duplicate
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => onRequestDelete('test_case', selected.id)}
                    title="Move to Trash"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div
                className="form-row-3"
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: 16,
                  fontSize: 12.5,
                }}
              >
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Module</div>
                  <strong>
                    {selected.moduleId ? moduleMap.get(selected.moduleId) ?? '—' : <span className="to-fill-cue">To fill in</span>}
                  </strong>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>User Role</div>
                  <strong>
                    {selected.roleId ? roleMap.get(selected.roleId) ?? '—' : <span className="to-fill-cue">To fill in</span>}
                  </strong>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Linked Requirement</div>
                  <strong>
                    {selected.requirementId ? (
                      <span className="mono">
                        {selected.requirementId}
                        {reqMap.get(selected.requirementId) ? ` · ${reqMap.get(selected.requirementId)!.title}` : ''}
                      </span>
                    ) : (
                      <span className="to-fill-cue">To fill in</span>
                    )}
                  </strong>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Preconditions</strong>
                {selected.preconditions ? (
                  <div className="pre-text">{selected.preconditions}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Test Steps</strong>
                {selected.steps ? (
                  <div className="pre-text">{selected.steps}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Expected Result</strong>
                {selected.expectedResult ? (
                  <div className="pre-text">{selected.expectedResult}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              {selectedBugs.length > 0 && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                  <strong style={{ fontSize: 12.5 }}>Linked Bugs ({selectedBugs.length})</strong>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {selectedBugs.map((b) => (
                      <div
                        key={b.id}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          fontSize: 12.5,
                        }}
                      >
                        <span>
                          <strong className="mono">{b.id}</strong> — {b.title}
                        </span>
                        <span className="badge">{b.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <EvidencePanel
                projectId={project.id}
                linkedType="test_case"
                linkedId={selected.id}
                items={selectedEvidence}
                onChanged={onRefresh}
                onNotify={onNotify}
              />
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Test Case Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? `Edit ${editing.id}` : 'Add Test Case'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSave(e)}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
            >
              <div className="modal-body">
                <div className="field">
                  <label>
                    Title <span className="field-req">*</span>
                  </label>
                  <input
                    className="input"
                    autoFocus
                    placeholder="e.g., Reject submission when required fields are blank"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="form-row-3">
                  <div className="field">
                    <label>Test Type Group</label>
                    <select
                      className="select"
                      value={testGroup}
                      onChange={(e) => setTestGroup(e.target.value as TestGroupId)}
                    >
                      {project.groupsInScope.map((gId) => (
                        <option key={gId} value={gId}>
                          {TEST_GROUP_MAP[gId]?.label ?? gId}
                        </option>
                      ))}
                    </select>
                  </div>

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
                    <label>User Role</label>
                    <select className="select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                      <option value="">Any / Unassigned</option>
                      {roles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row-3">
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

                  <div className="field">
                    <label>Priority</label>
                    <select
                      className="select"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as TestCasePriority)}
                    >
                      {TEST_CASE_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label>Status</label>
                    <select
                      className="select"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TestCaseStatus)}
                    >
                      {TEST_CASE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="field">
                  <label>Preconditions</label>
                  <input
                    className="input"
                    placeholder="e.g., Signed in as Staff; staging DB seeded"
                    value={preconditions}
                    onChange={(e) => setPreconditions(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>Steps</label>
                  <textarea
                    className="textarea"
                    placeholder={'1. Open the form.\n2. Leave required fields empty.\n3. Click Save.'}
                    value={steps}
                    onChange={(e) => setSteps(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Expected Result</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 64 }}
                    placeholder="Submission is prevented and clear validation errors appear."
                    value={expectedResult}
                    onChange={(e) => setExpectedResult(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
                  {saving ? 'Saving...' : 'Save Test Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
