/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Bug, Paperclip, Plus, Trash2, X } from 'lucide-react';
import {
  RUN_TYPES,
  RUN_TYPE_LABELS,
  TEST_GROUP_MAP,
  type RunType,
  type TestResultStatus,
} from '@shared/constants';
import type {
  CreateBugInput,
  DeletableEntityType,
  EvidenceRecord,
  ProjectWorkspaceData,
  TestCaseRecord,
  TestResultRecord,
  TestRunRecord,
} from '@shared/types';
import { EvidencePanel } from '../components/EvidencePanel';

interface TestRunsViewProps {
  workspace: ProjectWorkspaceData;
  openCreateSignal: number;
  onRefresh: () => Promise<void>;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onCreateBugFromFailure: (prefill: Partial<CreateBugInput>) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const TestRunsView: React.FC<TestRunsViewProps> = ({
  workspace,
  openCreateSignal,
  onRefresh,
  onRequestDelete,
  onCreateBugFromFailure,
  onNotify,
}) => {
  const { project, modules, testCases, testRuns, testResults, bugs, evidence } = workspace;

  const [selectedRunId, setSelectedRunId] = useState<string | null>(testRuns[0]?.id ?? null);
  const [createOpen, setCreateOpen] = useState(false);
  const [addCasesOpen, setAddCasesOpen] = useState(false);
  const [expandedMediaResultIds, setExpandedMediaResultIds] = useState<Record<string, boolean>>({});
  const [runMediaExpanded, setRunMediaExpanded] = useState(false);

  // Create run form
  const [runTitle, setRunTitle] = useState('');
  const [buildVersion, setBuildVersion] = useState(project.buildVersion || '1.0');
  const [runDate, setRunDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [runType, setRunType] = useState<RunType>('full');
  const [runNotes, setRunNotes] = useState('');
  const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
  const [pickerGroup, setPickerGroup] = useState('');
  const [saving, setSaving] = useState(false);

  // Local note editing cache keyed by `${runId}:${caseId}`
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const openNewRun = React.useCallback(() => {
    setRunTitle('');
    setBuildVersion(project.buildVersion || '1.0');
    setRunDate(new Date().toISOString().slice(0, 10));
    setEndDate('');
    setRunType('full');
    setRunNotes('');
    setPickerGroup('');
    setSelectedCaseIds(testCases.map((tc) => tc.id));
    setCreateOpen(true);
  }, [project.buildVersion, testCases]);

  useEffect(() => {
    if (openCreateSignal > 0) {
      openNewRun();
    }
  }, [openCreateSignal, openNewRun]);

  const moduleMap = useMemo(() => new Map(modules.map((m) => [m.id, m.name])), [modules]);
  const caseMap = useMemo(() => new Map(testCases.map((tc) => [tc.id, tc])), [testCases]);

  const selectedRun: TestRunRecord | null =
    testRuns.find((r) => r.id === selectedRunId) ?? testRuns[0] ?? null;

  const runStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; pass: number; fail: number; blocked: number; notRun: number }>();
    for (const r of testResults) {
      let s = map.get(r.runId);
      if (!s) {
        s = { total: 0, pass: 0, fail: 0, blocked: 0, notRun: 0 };
        map.set(r.runId, s);
      }
      s.total++;
      if (r.result === 'pass') s.pass++;
      else if (r.result === 'fail') s.fail++;
      else if (r.result === 'blocked') s.blocked++;
      else s.notRun++;
    }
    return map;
  }, [testResults]);

  const runStats = (runId: string) =>
    runStatsMap.get(runId) ?? { total: 0, pass: 0, fail: 0, blocked: 0, notRun: 0 };

  const selectedRunRows = useMemo(() => {
    if (!selectedRun) return [];
    return testResults
      .filter((r) => r.runId === selectedRun.id)
      .map((res) => ({ result: res, testCase: caseMap.get(res.testCaseId) }))
      .filter((x): x is { result: TestResultRecord; testCase: TestCaseRecord } => Boolean(x.testCase))
      .sort((a, b) => a.testCase.id.localeCompare(b.testCase.id));
  }, [selectedRun, testResults, caseMap]);

  const evidenceByResultId = useMemo(() => {
    const map = new Map<string, EvidenceRecord[]>();
    for (const ev of evidence) {
      if (ev.linkedType !== 'test_result') continue;
      const arr = map.get(ev.linkedId) ?? [];
      arr.push(ev);
      map.set(ev.linkedId, arr);
    }
    return map;
  }, [evidence]);

  const evidenceByRunId = useMemo(() => {
    const map = new Map<string, EvidenceRecord[]>();
    for (const ev of evidence) {
      if (ev.linkedType !== 'test_run') continue;
      const arr = map.get(ev.linkedId) ?? [];
      arr.push(ev);
      map.set(ev.linkedId, arr);
    }
    return map;
  }, [evidence]);

  const totalMediaCountForRun = useMemo(() => {
    const counts = new Map<string, number>();
    for (const [runId, list] of evidenceByRunId.entries()) {
      counts.set(runId, list.length);
    }
    for (const r of testResults) {
      const resCount = evidenceByResultId.get(r.id)?.length ?? 0;
      if (resCount > 0) {
        counts.set(r.runId, (counts.get(r.runId) ?? 0) + resCount);
      }
    }
    return counts;
  }, [evidenceByRunId, evidenceByResultId, testResults]);

  const handleCreateRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const created = await window.qaizen.testRuns.create(project.id, {
        title: runTitle.trim() || undefined,
        buildVersion: buildVersion.trim(),
        runDate,
        endDate: endDate.trim() || undefined,
        runType,
        notes: runNotes,
        testCaseIds: selectedCaseIds,
      });
      setSelectedRunId(created.id);
      setCreateOpen(false);
      await onRefresh();
      onNotify(`Created test run ${created.id} with ${selectedCaseIds.length} test case(s).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not create test run.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleSetResult = async (
    runId: string,
    testCaseId: string,
    status: TestResultStatus,
    note?: string,
  ) => {
    try {
      await window.qaizen.testRuns.setResult(project.id, {
        runId,
        testCaseId,
        result: status,
        actualNote: note,
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update test result.', true);
    }
  };

  const handleAddMoreCases = async () => {
    if (!selectedRun || selectedCaseIds.length === 0) return;
    setSaving(true);
    try {
      await window.qaizen.testRuns.addCases(project.id, selectedRun.id, selectedCaseIds);
      setAddCasesOpen(false);
      await onRefresh();
      onNotify(`Added ${selectedCaseIds.length} case(s) to ${selectedRun.id}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add cases.', true);
    } finally {
      setSaving(false);
    }
  };

  const triggerCreateBug = (run: TestRunRecord, tc: TestCaseRecord, res: TestResultRecord) => {
    const modName = tc.moduleId ? moduleMap.get(tc.moduleId) : null;
    const prefix = modName || TEST_GROUP_MAP[tc.testGroup]?.shortLabel || tc.testGroup;
    const stepsText = tc.preconditions
      ? `Preconditions: ${tc.preconditions}\n\n${tc.steps}`
      : tc.steps;

    onCreateBugFromFailure({
      title: `[${prefix}] Failed: ${tc.title}`,
      testCaseId: tc.id,
      testRunId: run.id,
      requirementId: tc.requirementId,
      moduleId: tc.moduleId,
      testGroup: tc.testGroup,
      environmentBuild: `${project.environment}${run.buildVersion ? ` — Build ${run.buildVersion}` : ''}`,
      stepsToReproduce: stepsText,
      expectedResult: tc.expectedResult,
      actualResult: noteDrafts[`${run.id}:${tc.id}`] ?? res.actualNote,
      severity: tc.priority === 'High' ? 'High' : 'Medium',
      priority: tc.priority === 'High' ? 'P1' : 'P2',
      status: 'New',
    });
  };

  const existingCaseIdsInSelectedRun = new Set(selectedRunRows.map((x) => x.testCase.id));
  const availableToAdd = testCases.filter((tc) => !existingCaseIdsInSelectedRun.has(tc.id));

  const pickerCases = (createOpen ? testCases : availableToAdd).filter(
    (tc) => !pickerGroup || tc.testGroup === pickerGroup,
  );

  return (
    <>
      <div className="split-view" style={{ gridTemplateColumns: 'minmax(290px, 32%) minmax(0, 68%)' }}>
        {/* Left: Test Runs List */}
        <div className="split-list">
          <div className="split-list-toolbar">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 13 }}>Test Runs ({testRuns.length})</strong>
              <button type="button" className="btn btn-primary btn-sm" onClick={openNewRun}>
                <Plus size={14} /> Add Run
              </button>
            </div>
          </div>

          <div className="split-list-items">
            {testRuns.length === 0 ? (
              <div className="empty-state" style={{ padding: 26 }}>
                <p>No test runs yet. Create a run against a build to execute your test cases.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={openNewRun}>
                  <Plus size={14} /> Start First Run
                </button>
              </div>
            ) : (
              testRuns.map((run) => {
                const st = runStats(run.id);
                const denom = Math.max(1, st.total);
                return (
                  <button
                    key={run.id}
                    type="button"
                    className={`list-row ${selectedRun?.id === run.id ? 'selected' : ''}`}
                    onClick={() => setSelectedRunId(run.id)}
                  >
                    <div className="list-row-top">
                      <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                        {run.id}
                      </span>
                      <span className="badge badge-accent">{RUN_TYPE_LABELS[run.runType]}</span>
                    </div>
                    <div className="list-row-title">{run.title}</div>
                    <div className="list-row-meta">
                      <span>Build {run.buildVersion || 'N/A'}</span>
                      <span>
                        ·{' '}
                        {run.endDate && run.endDate !== run.runDate
                          ? `${run.runDate} → ${run.endDate}`
                          : run.runDate}
                      </span>
                    </div>
                    <div className="progress-bar" style={{ marginTop: 4, height: 6 }}>
                      <div className="progress-seg-pass" style={{ width: `${(st.pass / denom) * 100}%` }} />
                      <div className="progress-seg-fail" style={{ width: `${(st.fail / denom) * 100}%` }} />
                      <div className="progress-seg-blocked" style={{ width: `${(st.blocked / denom) * 100}%` }} />
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--ink-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span>
                        {st.pass} pass · {st.fail} fail · {st.blocked} blocked · {st.notRun} left
                      </span>
                      {(totalMediaCountForRun.get(run.id) ?? 0) > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--accent)', fontWeight: 600 }}>
                          <Paperclip size={10} /> {totalMediaCountForRun.get(run.id)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Run Execution Sheet */}
        <div className="split-detail">
          {!selectedRun ? (
            <div className="empty-state">
              <h3>Select a Test Run</h3>
              <p>Choose a run on the left or create a new test run to execute cases and report bugs directly from failures.</p>
            </div>
          ) : (
            <div>
              {(() => {
                const st = runStats(selectedRun.id);
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                      <div>
                        <div style={{ display: 'flex', gap: 6, marginBottom: 4 }}>
                          <span className="mono badge badge-accent">{selectedRun.id}</span>
                          <span className="badge badge-accent">{RUN_TYPE_LABELS[selectedRun.runType]}</span>
                          <span className="badge">Build {selectedRun.buildVersion || 'Unset'}</span>
                          <span className="badge">
                            {selectedRun.endDate && selectedRun.endDate !== selectedRun.runDate
                              ? `${selectedRun.runDate} → ${selectedRun.endDate}`
                              : selectedRun.runDate}
                          </span>
                        </div>
                        <h2 style={{ margin: 0, fontSize: 18 }}>{selectedRun.title}</h2>
                        {selectedRun.notes && (
                          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                            {selectedRun.notes}
                          </p>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'flex-start' }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setRunMediaExpanded((v) => !v)}
                          title="Attach or view run-level screenshots & media (Internal only)"
                        >
                          <Paperclip size={13} /> Run Media (
                          {evidenceByRunId.get(selectedRun.id)?.length ?? 0})
                        </button>
                        {availableToAdd.length > 0 && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setPickerGroup('');
                              setSelectedCaseIds([]);
                              setAddCasesOpen(true);
                            }}
                          >
                            <Plus size={13} /> Add Cases
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => onRequestDelete('test_run', selectedRun.id)}
                          title="Move run to Trash"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: 14,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'var(--bg-surface-subtle)',
                        border: '1px solid var(--border-subtle)',
                        marginBottom: 14,
                        fontSize: 12.5,
                      }}
                    >
                      <span>
                        Total: <strong>{st.total}</strong>
                      </span>
                      <span style={{ color: 'var(--status-pass)' }}>
                        Pass: <strong>{st.pass}</strong>
                      </span>
                      <span style={{ color: 'var(--status-fail)' }}>
                        Fail: <strong>{st.fail}</strong>
                      </span>
                      <span style={{ color: 'var(--status-blocked)' }}>
                        Blocked: <strong>{st.blocked}</strong>
                      </span>
                      <span style={{ color: 'var(--ink-muted)' }}>
                        Not Run: <strong>{st.notRun}</strong>
                      </span>
                    </div>

                    {(runMediaExpanded || (evidenceByRunId.get(selectedRun.id)?.length ?? 0) > 0) && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface-subtle)',
                          marginBottom: 14,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 12,
                            fontWeight: 700,
                            color: 'var(--ink-secondary)',
                            marginBottom: 6,
                          }}
                        >
                          Run-Level Media &amp; Evidence ({selectedRun.id})
                        </div>
                        <EvidencePanel
                          projectId={project.id}
                          linkedType="test_run"
                          linkedId={selectedRun.id}
                          items={evidenceByRunId.get(selectedRun.id) ?? []}
                          onChanged={onRefresh}
                          onNotify={onNotify}
                        />
                      </div>
                    )}

                    {selectedRunRows.length === 0 ? (
                      <div className="empty-state">
                        <p>No test cases in this run yet.</p>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {selectedRunRows.map(({ result, testCase }) => {
                          const key = `${selectedRun.id}:${testCase.id}`;
                          const noteValue = noteDrafts[key] ?? result.actualNote;
                          const linkedRunBugs = bugs.filter(
                            (b) => b.testCaseId === testCase.id && b.testRunId === selectedRun.id,
                          );
                          const rowMedia = evidenceByResultId.get(result.id) ?? [];
                          const showRowMedia =
                            Boolean(expandedMediaResultIds[result.id]) || rowMedia.length > 0;

                          return (
                            <div
                              key={result.id}
                              style={{
                                border: '1px solid var(--border-subtle)',
                                borderLeft:
                                  result.result === 'fail'
                                    ? '3px solid var(--status-fail)'
                                    : result.result === 'pass'
                                      ? '3px solid var(--status-pass)'
                                      : result.result === 'blocked'
                                        ? '3px solid var(--status-blocked)'
                                        : '3px solid var(--border-strong)',
                                borderRadius: 8,
                                padding: '12px 14px',
                                background: 'var(--bg-surface)',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  marginBottom: 8,
                                }}
                              >
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                                    <span className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                                      {testCase.id}
                                    </span>
                                    <span className="badge badge-accent">
                                      {TEST_GROUP_MAP[testCase.testGroup]?.shortLabel ?? testCase.testGroup}
                                    </span>
                                    {testCase.moduleId && (
                                      <span className="badge">{moduleMap.get(testCase.moduleId)}</span>
                                    )}
                                  </div>
                                  <div style={{ fontWeight: 600 }}>{testCase.title}</div>
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                                  <div className="result-pills" role="group" aria-label="Test result">
                                    {(['pass', 'fail', 'blocked', 'not_run'] as const).map((val) => (
                                      <button
                                        key={val}
                                        type="button"
                                        className={`result-pill ${result.result === val ? `active-${val}` : ''}`}
                                        onClick={() =>
                                          void handleSetResult(selectedRun.id, testCase.id, val, noteValue)
                                        }
                                      >
                                        {val === 'not_run'
                                          ? 'Not Run'
                                          : val.charAt(0).toUpperCase() + val.slice(1)}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>

                              {(testCase.steps || testCase.expectedResult) && (
                                <details style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 8 }}>
                                  <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                                    View Steps &amp; Expected Result
                                  </summary>
                                  <div className="form-row" style={{ marginTop: 6 }}>
                                    <div className="pre-text" style={{ fontSize: 12 }}>
                                      <strong>Steps:</strong>
                                      {'\n'}
                                      {testCase.steps || '—'}
                                    </div>
                                    <div className="pre-text" style={{ fontSize: 12 }}>
                                      <strong>Expected:</strong>
                                      {'\n'}
                                      {testCase.expectedResult || '—'}
                                    </div>
                                  </div>
                                </details>
                              )}

                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                  className="input"
                                  style={{ padding: '6px 9px', fontSize: 12.5 }}
                                  placeholder="Actual result / execution note (saved on blur)..."
                                  value={noteValue}
                                  onChange={(e) =>
                                    setNoteDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                                  }
                                  onBlur={() => {
                                    if (noteValue !== result.actualNote) {
                                      void handleSetResult(
                                        selectedRun.id,
                                        testCase.id,
                                        result.result,
                                        noteValue,
                                      );
                                    }
                                  }}
                                />

                                <button
                                  type="button"
                                  className={`btn btn-sm ${rowMedia.length > 0 ? '' : 'btn-ghost'}`}
                                  style={{ flexShrink: 0 }}
                                  onClick={() =>
                                    setExpandedMediaResultIds((prev) => ({
                                      ...prev,
                                      [result.id]: !prev[result.id],
                                    }))
                                  }
                                  title="Attach screenshots or media to this test case execution (Internal only)"
                                >
                                  <Paperclip size={13} /> Media{rowMedia.length > 0 ? ` (${rowMedia.length})` : ''}
                                </button>

                                {result.result === 'fail' && (
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => triggerCreateBug(selectedRun, testCase, result)}
                                  >
                                    <Bug size={13} /> Create Bug
                                  </button>
                                )}
                              </div>

                              {showRowMedia && (
                                <div
                                  style={{
                                    marginTop: 8,
                                    padding: '8px 10px',
                                    borderRadius: 6,
                                    background: 'var(--bg-surface-subtle)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  <EvidencePanel
                                    projectId={project.id}
                                    linkedType="test_result"
                                    linkedId={result.id}
                                    items={rowMedia}
                                    onChanged={onRefresh}
                                    onNotify={onNotify}
                                  />
                                </div>
                              )}

                              {linkedRunBugs.length > 0 && (
                                <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                  {linkedRunBugs.map((b) => (
                                    <span key={b.id} className="badge badge-fail">
                                      <Bug size={11} /> Logged: {b.id} ({b.status})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Create Run Modal */}
      {createOpen && (
        <div className="modal-overlay" onClick={() => setCreateOpen(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Create Test Run</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleCreateRun(e)}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
            >
              <div className="modal-body">
                <div className="field">
                  <label>Run Title (Optional — auto-named from type &amp; build if blank)</label>
                  <input
                    className="input"
                    placeholder="e.g., Build 1.3 Regression Pass"
                    value={runTitle}
                    onChange={(e) => setRunTitle(e.target.value)}
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label>Build / Version</label>
                    <input
                      className="input"
                      value={buildVersion}
                      onChange={(e) => setBuildVersion(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Run Type</label>
                    <select
                      className="select"
                      value={runType}
                      onChange={(e) => setRunType(e.target.value as RunType)}
                    >
                      {RUN_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {RUN_TYPE_LABELS[rt]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label>Testing Start Date</label>
                    <input
                      type="date"
                      className="input"
                      value={runDate}
                      onChange={(e) => setRunDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Testing End Date (Optional — for multi-day runs)</label>
                    <input
                      type="date"
                      className="input"
                      min={runDate || undefined}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field">
                  <label>Notes</label>
                  <input
                    className="input"
                    placeholder="Scope or focus for this run..."
                    value={runNotes}
                    onChange={(e) => setRunNotes(e.target.value)}
                  />
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <label style={{ margin: 0 }}>
                      Select Test Cases ({selectedCaseIds.length} of {testCases.length} selected)
                    </label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <select
                        className="select"
                        style={{ padding: '3px 7px', fontSize: 12, width: 160 }}
                        value={pickerGroup}
                        onChange={(e) => setPickerGroup(e.target.value)}
                      >
                        <option value="">Filter: All Groups</option>
                        {project.groupsInScope.map((gId) => (
                          <option key={gId} value={gId}>
                            {TEST_GROUP_MAP[gId]?.label ?? gId}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          setSelectedCaseIds(Array.from(new Set([...selectedCaseIds, ...pickerCases.map((c) => c.id)])))
                        }
                      >
                        Select Shown
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setSelectedCaseIds([])}
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      maxHeight: 220,
                      overflowY: 'auto',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 6,
                      padding: 6,
                    }}
                  >
                    {pickerCases.length === 0 ? (
                      <div style={{ padding: 12, fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        No test cases available. You can still create the run and add cases later.
                      </div>
                    ) : (
                      pickerCases.map((tc) => {
                        const checked = selectedCaseIds.includes(tc.id);
                        return (
                          <label
                            key={tc.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '5px 8px',
                              borderRadius: 4,
                              cursor: 'pointer',
                              background: checked ? 'var(--accent-soft)' : 'transparent',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedCaseIds((prev) =>
                                  prev.includes(tc.id)
                                    ? prev.filter((id) => id !== tc.id)
                                    : [...prev, tc.id],
                                )
                              }
                            />
                            <span className="mono" style={{ fontWeight: 700 }}>
                              {tc.id}
                            </span>
                            <span style={{ flex: 1, fontSize: 12.5 }}>{tc.title}</span>
                            <span className="badge">{TEST_GROUP_MAP[tc.testGroup]?.shortLabel}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setCreateOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Creating...' : 'Create Test Run'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add More Cases Modal */}
      {addCasesOpen && selectedRun && (
        <div className="modal-overlay" onClick={() => setAddCasesOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Add Cases to {selectedRun.id}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAddCasesOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              {availableToAdd.map((tc) => {
                const checked = selectedCaseIds.includes(tc.id);
                return (
                  <label
                    key={tc.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 8px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedCaseIds((prev) =>
                          prev.includes(tc.id) ? prev.filter((i) => i !== tc.id) : [...prev, tc.id],
                        )
                      }
                    />
                    <span className="mono" style={{ fontWeight: 700 }}>
                      {tc.id}
                    </span>
                    <span style={{ flex: 1 }}>{tc.title}</span>
                  </label>
                );
              })}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setAddCasesOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={selectedCaseIds.length === 0 || saving}
                onClick={() => void handleAddMoreCases()}
              >
                Add Selected ({selectedCaseIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
