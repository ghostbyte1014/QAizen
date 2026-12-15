/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useMemo, useState } from 'react';
import { ClipboardPlus, Edit2, Plus, Search, Trash2, X } from 'lucide-react';
import { CLARITY_FLAGS, type ClarityFlag } from '@shared/constants';
import type {
  DeletableEntityType,
  ProjectWorkspaceData,
  RequirementRecord,
} from '@shared/types';

interface RequirementsViewProps {
  workspace: ProjectWorkspaceData;
  openCreateSignal: number;
  onRefresh: () => Promise<void>;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onCreateTestCaseForReq: (req: RequirementRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const RequirementsView: React.FC<RequirementsViewProps> = ({
  workspace,
  openCreateSignal,
  onRefresh,
  onRequestDelete,
  onCreateTestCaseForReq,
  onNotify,
}) => {
  const { project, modules, requirements, testCases, testResults, bugs } = workspace;
  const [viewMode, setViewMode] = useState<'list' | 'traceability'>('list');
  const [selectedId, setSelectedId] = useState<string | null>(requirements[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<RequirementRecord | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [description, setDescription] = useState('');
  const [acceptanceCriteria, setAcceptanceCriteria] = useState('');
  const [clarityFlag, setClarityFlag] = useState<ClarityFlag>('Clear');
  const [openQuestions, setOpenQuestions] = useState('');
  const [saving, setSaving] = useState(false);

  const openNew = React.useCallback(() => {
    setEditing(null);
    setTitle('');
    setModuleId(moduleFilter || modules[0]?.id || '');
    setDescription('');
    setAcceptanceCriteria('');
    setClarityFlag('Clear');
    setOpenQuestions('');
    setModalOpen(true);
  }, [moduleFilter, modules]);

  React.useEffect(() => {
    if (openCreateSignal > 0) {
      openNew();
    }
  }, [openCreateSignal, openNew]);

  const openEdit = (req: RequirementRecord) => {
    setEditing(req);
    setTitle(req.title);
    setModuleId(req.moduleId ?? '');
    setDescription(req.description);
    setAcceptanceCriteria(req.acceptanceCriteria);
    setClarityFlag(req.clarityFlag);
    setOpenQuestions(req.openQuestions);
    setModalOpen(true);
  };

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.id, m.name])), [modules]);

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
    return requirements.filter((r) => {
      if (moduleFilter && r.moduleId !== moduleFilter) return false;
      if (
        q &&
        !`${r.id} ${r.title} ${r.description} ${r.openQuestions}`.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [requirements, search, moduleFilter]);

  const selected = filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (editing) {
        await window.qaizen.requirements.update(project.id, {
          id: editing.id,
          title: title.trim(),
          moduleId: moduleId || null,
          description,
          acceptanceCriteria,
          clarityFlag,
          openQuestions,
        });
        onNotify(`Updated ${editing.id}.`);
      } else {
        const created = await window.qaizen.requirements.create(project.id, {
          title: title.trim(),
          moduleId: moduleId || null,
          description,
          acceptanceCriteria,
          clarityFlag,
          openQuestions,
        });
        setSelectedId(created.id);
        onNotify(`Created requirement ${created.id}.`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save requirement.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="tabs" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`tab-btn ${viewMode === 'list' ? 'active' : ''}`}
          onClick={() => setViewMode('list')}
        >
          Requirements ({requirements.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${viewMode === 'traceability' ? 'active' : ''}`}
          onClick={() => setViewMode('traceability')}
        >
          Traceability Matrix
        </button>
      </div>

      {viewMode === 'traceability' ? (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title">Requirement Traceability Matrix</h3>
              <p className="card-subtitle">
                End-to-end link from Requirements → Test Cases → Latest Execution Results → Logged Bugs.
              </p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
              <Plus size={14} /> Add Requirement
            </button>
          </div>

          {requirements.length === 0 ? (
            <div className="empty-state">
              <p>Add requirements first to track test case and bug traceability.</p>
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 96 }}>Req ID</th>
                    <th>Requirement &amp; Module</th>
                    <th style={{ width: 130 }}>Clarity</th>
                    <th>Linked Test Cases &amp; Latest Result</th>
                    <th>Linked Bugs</th>
                    <th style={{ width: 126 }}>Coverage</th>
                  </tr>
                </thead>
                <tbody>
                  {requirements.map((req) => {
                    const linkedTcs = testCases.filter((tc) => tc.requirementId === req.id);
                    const linkedBugs = bugs.filter(
                      (b) =>
                        b.requirementId === req.id ||
                        linkedTcs.some((tc) => tc.id === b.testCaseId),
                    );
                    const hasFail = linkedTcs.some((tc) => latestResultByCase.get(tc.id) === 'fail');
                    const allPassed =
                      linkedTcs.length > 0 &&
                      linkedTcs.every((tc) => latestResultByCase.get(tc.id) === 'pass');

                    return (
                      <tr key={req.id}>
                        <td className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                          {req.id}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{req.title}</div>
                          {req.moduleId && (
                            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                              {moduleMap.get(req.moduleId)}
                            </div>
                          )}
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              req.clarityFlag === 'Clear'
                                ? 'badge-pass'
                                : req.clarityFlag === 'Ambiguous'
                                  ? 'badge-fail'
                                  : 'badge-blocked'
                            }`}
                          >
                            {req.clarityFlag}
                          </span>
                        </td>
                        <td>
                          {linkedTcs.length === 0 ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onCreateTestCaseForReq(req)}
                            >
                              <ClipboardPlus size={12} /> Add Case
                            </button>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {linkedTcs.map((tc) => {
                                const st = latestResultByCase.get(tc.id);
                                return (
                                  <span
                                    key={tc.id}
                                    className={`badge mono ${st ? `badge-${st}` : ''}`}
                                    title={tc.title}
                                  >
                                    {tc.id}
                                    {st ? ` · ${st.toUpperCase()}` : ''}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td>
                          {linkedBugs.length === 0 ? (
                            <span style={{ color: 'var(--ink-muted)', fontSize: 12 }}>None</span>
                          ) : (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                              {linkedBugs.map((b) => (
                                <span
                                  key={b.id}
                                  className={`badge mono badge-${b.severity.toLowerCase()}`}
                                  title={`${b.title} (${b.status})`}
                                >
                                  {b.id} ({b.status})
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td>
                          {linkedTcs.length === 0 ? (
                            <span className="badge badge-blocked">Uncovered</span>
                          ) : hasFail ? (
                            <span className="badge badge-fail">Failing</span>
                          ) : allPassed ? (
                            <span className="badge badge-pass">Verified</span>
                          ) : (
                            <span className="badge badge-accent">In Progress</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
      <div className="split-view" style={{ height: 'calc(100vh - 196px)' }}>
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
                  placeholder="Search requirements..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
                <Plus size={14} /> Add
              </button>
            </div>
            <select
              className="select"
              style={{ padding: '5px 8px', fontSize: 12 }}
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
          </div>

          <div className="split-list-items">
            {filtered.length === 0 ? (
              <div className="empty-state" style={{ padding: 28 }}>
                <p>No requirements yet. Add user stories or acceptance criteria so test cases can link to them.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
                  <Plus size={14} /> Add Requirement
                </button>
              </div>
            ) : (
              filtered.map((req) => {
                const linkedTcCount = testCases.filter((tc) => tc.requirementId === req.id).length;
                return (
                  <button
                    key={req.id}
                    type="button"
                    className={`list-row ${selected?.id === req.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(req.id)}
                  >
                    <div className="list-row-top">
                      <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                        {req.id}
                      </span>
                      <span
                        className={`badge ${
                          req.clarityFlag === 'Clear'
                            ? 'badge-pass'
                            : req.clarityFlag === 'Ambiguous'
                              ? 'badge-fail'
                              : 'badge-blocked'
                        }`}
                      >
                        {req.clarityFlag}
                      </span>
                    </div>
                    <div className="list-row-title">{req.title}</div>
                    <div className="list-row-meta">
                      {req.moduleId && <span>{moduleMap.get(req.moduleId) ?? 'Module'}</span>}
                      <span>· {linkedTcCount} test cases</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="split-detail">
          {!selected ? (
            <div className="empty-state">
              <h3>Select a Requirement</h3>
              <p>Choose a requirement on the left to review acceptance criteria, open questions, and traceability.</p>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span className="mono badge badge-accent">{selected.id}</span>
                    <span
                      className={`badge ${
                        selected.clarityFlag === 'Clear'
                          ? 'badge-pass'
                          : selected.clarityFlag === 'Ambiguous'
                            ? 'badge-fail'
                            : 'badge-blocked'
                      }`}
                    >
                      {selected.clarityFlag}
                    </span>
                    {selected.moduleId && (
                      <span className="badge">{moduleMap.get(selected.moduleId)}</span>
                    )}
                  </div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{selected.title}</h2>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'flex-start' }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onCreateTestCaseForReq(selected)}
                  >
                    <ClipboardPlus size={14} /> + Test Case
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(selected)}>
                    <Edit2 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => onRequestDelete('requirement', selected.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Description</strong>
                {selected.description ? (
                  <div className="pre-text">{selected.description}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Acceptance Criteria</strong>
                {selected.acceptanceCriteria ? (
                  <div className="pre-text">{selected.acceptanceCriteria}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 16 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Open Questions / Gaps</strong>
                {selected.openQuestions ? (
                  <div className="alert alert-warn" style={{ marginTop: 5 }}>
                    <span style={{ whiteSpace: 'pre-wrap' }}>{selected.openQuestions}</span>
                  </div>
                ) : (
                  <div style={{ marginTop: 4, fontSize: 12.5, color: 'var(--ink-muted)' }}>None logged.</div>
                )}
              </div>

              <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                <strong style={{ fontSize: 12.5 }}>
                  Linked Test Cases ({testCases.filter((tc) => tc.requirementId === selected.id).length}) · Linked Bugs (
                  {bugs.filter((b) => b.requirementId === selected.id).length})
                </strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                  {testCases
                    .filter((tc) => tc.requirementId === selected.id)
                    .map((tc) => (
                      <div
                        key={tc.id}
                        style={{
                          padding: '7px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--border-subtle)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: 12.5,
                        }}
                      >
                        <span>
                          <strong className="mono">{tc.id}</strong> — {tc.title}
                        </span>
                        <span className="badge">{tc.testGroup}</span>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
      )}

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? `Edit ${editing.id}` : 'Add Requirement'}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={(e) => void handleSave(e)} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
              <div className="modal-body">
                <div className="field">
                  <label>
                    Title <span className="field-req">*</span>
                  </label>
                  <input
                    className="input"
                    autoFocus
                    placeholder="e.g., User can submit a certificate request"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="form-row">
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
                    <label>Clarity Status</label>
                    <select
                      className="select"
                      value={clarityFlag}
                      onChange={(e) => setClarityFlag(e.target.value as ClarityFlag)}
                    >
                      {CLARITY_FLAGS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label>Description</label>
                  <textarea
                    className="textarea"
                    placeholder="User story or functional specification summary..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Acceptance Criteria</label>
                  <textarea
                    className="textarea"
                    placeholder="1. Given ... When ... Then ..."
                    value={acceptanceCriteria}
                    onChange={(e) => setAcceptanceCriteria(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Open Questions / Gaps</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 58 }}
                    placeholder="Missing edge cases or unclear business rules to clarify..."
                    value={openQuestions}
                    onChange={(e) => setOpenQuestions(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
                  {saving ? 'Saving...' : 'Save Requirement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
