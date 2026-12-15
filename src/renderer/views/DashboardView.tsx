/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bug,
  CheckCircle2,
  ClipboardList,
  FolderOpen,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { TEST_GROUP_MAP, type TestGroupId } from '@shared/constants';
import type { MyKaizenWorkspaceData, ProjectWorkspaceData } from '@shared/types';

interface DashboardViewProps {
  workspace: ProjectWorkspaceData;
  myKaizen: MyKaizenWorkspaceData;
  onNavigate: (
    section: string,
    opts?: { moduleId?: string; testGroup?: TestGroupId; bugId?: string; runId?: string },
  ) => void;
  onCreateRun: () => void;
  onCreateTestCase: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  myKaizen,
  onNavigate,
  onCreateRun,
  onCreateTestCase,
}) => {
  const {
    project,
    modules,
    roles,
    accessItems,
    requirements,
    testCases,
    testRuns,
    testResults,
    bugs,
    documents,
  } = workspace;
  const dailyLogs = myKaizen.dailyLogs.filter(
    (l) => l.projectId === project.id,
  );
  const projectLinkedAchievements = myKaizen.achievements.filter(
    (a) => a.projectId === project.id,
  );

  const latestRun = testRuns[0] ?? null;
  const latestRunResults = latestRun
    ? testResults.filter((r) => r.runId === latestRun.id)
    : [];

  // Map latest known execution status per test case (across runs, newest first)
  const latestResultByCase = new Map<string, string>();
  for (const r of testResults) {
    if (!latestResultByCase.has(r.testCaseId) && r.result !== 'not_run') {
      latestResultByCase.set(r.testCaseId, r.result);
    }
  }

  const totalCases = testCases.length;
  const executedCount = latestRun
    ? latestRunResults.filter((r) => r.result !== 'not_run').length
    : Array.from(latestResultByCase.values()).length;
  const passedCount = latestRun
    ? latestRunResults.filter((r) => r.result === 'pass').length
    : Array.from(latestResultByCase.values()).filter((s) => s === 'pass').length;
  const failedCount = latestRun
    ? latestRunResults.filter((r) => r.result === 'fail').length
    : Array.from(latestResultByCase.values()).filter((s) => s === 'fail').length;
  const blockedCount = latestRun
    ? latestRunResults.filter((r) => r.result === 'blocked').length
    : Array.from(latestResultByCase.values()).filter((s) => s === 'blocked').length;

  const openBugs = bugs.filter(
    (b) => !['Closed', 'Rejected', 'Duplicate'].includes(b.status),
  );
  const criticalHighBugs = openBugs.filter(
    (b) => b.severity === 'Critical' || b.severity === 'High',
  );
  const retestBugs = bugs.filter(
    (b) => b.status === 'Fixed' || b.status === 'Ready for Retest',
  );
  const openQuestionReqs = requirements.filter(
    (r) => r.clarityFlag !== 'Clear' || r.openQuestions.trim().length > 0,
  );
  const pendingAccess = accessItems.filter(
    (a) => a.status === 'Pending' || a.status === 'Blocked',
  );

  const runDenominator = latestRun ? Math.max(1, latestRunResults.length) : Math.max(1, totalCases);
  const passPct = Math.round((passedCount / runDenominator) * 100);
  const failPct = Math.round((failedCount / runDenominator) * 100);
  const blockedPct = Math.round((blockedCount / runDenominator) * 100);

  const workflowSteps = [
    {
      id: 'setup',
      label: '1. Setup & Intake',
      detail: `${modules.length} mod · ${documents.filter((d) => d.status === 'Received').length}/${documents.length} docs`,
      done:
        modules.length > 0 &&
        roles.length > 0 &&
        documents.some((d) => d.status === 'Received' || d.status === 'Partial'),
    },
    {
      id: 'requirements',
      label: '2. Requirements',
      detail: `${requirements.length} reqs`,
      done: requirements.length > 0,
    },
    {
      id: 'test-cases',
      label: '3. Test Cases',
      detail: `${testCases.length} cases`,
      done: testCases.length > 0,
    },
    {
      id: 'test-runs',
      label: '4. Test Runs',
      detail: `${executedCount} executed`,
      done: executedCount > 0,
    },
    {
      id: 'retest',
      label: '5. Bugs & Retest',
      detail: `${openBugs.length} open · ${retestBugs.length} retest`,
      done: bugs.length > 0 && openBugs.length === 0,
    },
    {
      id: 'reports',
      label: '6. Project Report',
      detail: 'PDF Export',
      done: false,
    },
    {
      id: 'daily-log',
      label: '7. Project MyKaizen',
      detail: `${dailyLogs.length} reports · ${projectLinkedAchievements.length} ach`,
      done: dailyLogs.length > 0,
    },
  ];
  const nextRecommendedStep = workflowSteps.find((s) => !s.done) ?? workflowSteps[workflowSteps.length - 1];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Guided QA Workflow Stepper */}
      <div className="card" style={{ padding: '14px 16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 13 }}>Guided QA Workflow: Plan → Do → Check → Act</strong>
            <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
              <strong>Plan</strong> (Setup, Requirements &amp; Cases) → <strong>Do</strong> (Run Tests) → <strong>Check</strong> (Log Bugs &amp; Export Report) → <strong>Act</strong> (Retest Fixes &amp; Record Lessons).
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate(nextRecommendedStep.id)}
          >
            Next: {nextRecommendedStep.label} <ArrowRight size={13} />
          </button>
        </div>

        <div className="workflow-stepper">
          {workflowSteps.map((step) => {
            const isNext = step.id === nextRecommendedStep.id;
            return (
              <button
                key={step.id}
                type="button"
                className={`stepper-node ${step.done ? 'done' : isNext ? 'current' : ''}`}
                onClick={() => onNavigate(step.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ fontWeight: 700, fontSize: 12 }}>{step.label}</span>
                  {step.done && <CheckCircle2 size={13} color="var(--status-pass)" />}
                </div>
                <div style={{ fontSize: 11, color: 'var(--ink-secondary)', marginTop: 2 }}>
                  {step.detail}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Test Cases</div>
          <div className="kpi-value">{totalCases}</div>
          <div className="kpi-note">
            Across {modules.length} module{modules.length === 1 ? '' : 's'} &amp; {project.groupsInScope.length} groups
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">{latestRun ? `Latest Run (${latestRun.id})` : 'Execution'}</div>
          <div className="kpi-value">
            {executedCount} / {latestRun ? latestRunResults.length : totalCases}
          </div>
          <div className="kpi-note">
            {passedCount} pass · {failedCount} fail · {blockedCount} blocked
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Open Bugs</div>
          <div className="kpi-value" style={{ color: openBugs.length > 0 ? 'var(--kaizen-red)' : undefined }}>
            {openBugs.length}
          </div>
          <div className="kpi-note">
            {criticalHighBugs.length} Critical / High · {bugs.length} total
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Retest &amp; Regression</div>
          <div className="kpi-value" style={{ color: retestBugs.length > 0 ? 'var(--accent)' : undefined }}>
            {retestBugs.length}
          </div>
          <div className="kpi-note">Fixed or Ready for Retest</div>
        </div>
      </div>

      {/* Build & Progress Banner */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <h3 className="card-title">
              Current Build Progress — {project.buildVersion ? `Build ${project.buildVersion}` : 'No build set'}
            </h3>
            <p className="card-subtitle">
              {latestRun
                ? `${latestRun.id}: ${latestRun.title} (${latestRun.runDate})`
                : 'No test runs executed yet. Create a test run to start tracking pass/fail metrics.'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onCreateTestCase}>
              <ClipboardList size={14} /> + Test Case
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={onCreateRun}>
              <PlayCircle size={14} /> + Test Run
            </button>
          </div>
        </div>

        <div className="progress-bar" style={{ height: 10, marginBottom: 8 }}>
          <div className="progress-seg-pass" style={{ width: `${passPct}%` }} title={`Pass: ${passedCount}`} />
          <div className="progress-seg-fail" style={{ width: `${failPct}%` }} title={`Fail: ${failedCount}`} />
          <div className="progress-seg-blocked" style={{ width: `${blockedPct}%` }} title={`Blocked: ${blockedCount}`} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--ink-secondary)' }}>
          <span>
            <strong style={{ color: 'var(--status-pass)' }}>{passedCount} Passed</strong> ·{' '}
            <strong style={{ color: 'var(--status-fail)' }}>{failedCount} Failed</strong> ·{' '}
            <strong style={{ color: 'var(--status-blocked)' }}>{blockedCount} Blocked</strong>
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void window.qaizen.app.openProjectFolder(project.id)}
          >
            <FolderOpen size={13} /> Open Project Folder
          </button>
        </div>
      </div>

      {/* Coverage Matrix (Modules x Test Type Groups) - Section 6.1 */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">Coverage Matrix (Modules × Test Type Groups)</h3>
            <p className="card-subtitle">
              Each cell shows cases written, executed, and failed. Empty cells highlight untested areas — click any cell to open those test cases.
            </p>
          </div>
        </div>

        {modules.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 16px' }}>
            <p style={{ marginBottom: 10 }}>
              Add your application&apos;s modules in <strong>Project Setup</strong> to see your coverage matrix.
            </p>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('setup')}>
              Go to Project Setup
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Module</th>
                  {project.groupsInScope.map((gId) => (
                    <th key={gId} style={{ textAlign: 'center' }} title={TEST_GROUP_MAP[gId]?.label}>
                      {TEST_GROUP_MAP[gId]?.shortLabel ?? gId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {modules.map((mod) => (
                  <tr key={mod.id}>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{mod.name}</td>
                    {project.groupsInScope.map((gId) => {
                      const cellCases = testCases.filter(
                        (tc) => tc.moduleId === mod.id && tc.testGroup === gId,
                      );
                      const written = cellCases.length;
                      let runCnt = 0;
                      let failCnt = 0;
                      for (const tc of cellCases) {
                        const st = latestResultByCase.get(tc.id);
                        if (st) {
                          runCnt++;
                          if (st === 'fail') failCnt++;
                        }
                      }

                      const cellClass =
                        written === 0
                          ? 'matrix-cell matrix-empty'
                          : failCnt > 0
                            ? 'matrix-cell matrix-fail'
                            : runCnt === written
                              ? 'matrix-cell matrix-pass'
                              : 'matrix-cell matrix-pending';

                      return (
                        <td key={gId} style={{ padding: 5 }}>
                          <div
                            className={cellClass}
                            onClick={() => onNavigate('test-cases', { moduleId: mod.id, testGroup: gId })}
                            title={`${mod.name} · ${TEST_GROUP_MAP[gId]?.label}: ${written} written, ${runCnt} run, ${failCnt} failed`}
                          >
                            {written === 0 ? (
                              '—'
                            ) : (
                              <>
                                <div style={{ fontWeight: 700 }}>{written} TC</div>
                                <div style={{ fontSize: 10.5 }}>
                                  {runCnt} run{failCnt > 0 ? ` · ${failCnt} fail` : ''}
                                </div>
                              </>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Actionable Queues: Retest Queue + Open Questions / Access Blockers */}
      <div className="form-row">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <RefreshCw size={15} color="var(--accent)" /> Bugs Waiting for Retest ({retestBugs.length})
            </h3>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNavigate('retest')}>
              Open Retest &amp; Regression
            </button>
          </div>
          {retestBugs.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={15} color="var(--status-pass)" /> No bugs currently awaiting retest.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {retestBugs.slice(0, 5).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className="list-row"
                  style={{ border: '1px solid var(--border-subtle)', borderRadius: 6 }}
                  onClick={() => onNavigate('bugs', { bugId: b.id })}
                >
                  <div className="list-row-top">
                    <span className="mono" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                      {b.id}
                    </span>
                    <span className={`badge badge-${b.severity.toLowerCase()}`}>{b.severity}</span>
                  </div>
                  <div className="list-row-title">{b.title}</div>
                  <div className="list-row-meta">
                    <span className="badge badge-accent">{b.status}</span>
                    {b.environmentBuild && <span>{b.environmentBuild}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertCircle size={15} color="var(--status-blocked)" /> Attention Needed
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                Requirements with Open Questions ({openQuestionReqs.length})
              </div>
              {openQuestionReqs.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>All requirements are marked clear.</div>
              ) : (
                openQuestionReqs.slice(0, 3).map((req) => (
                  <div
                    key={req.id}
                    onClick={() => onNavigate('requirements')}
                    style={{
                      padding: '7px 10px',
                      borderRadius: 6,
                      background: 'var(--status-blocked-bg)',
                      marginBottom: 6,
                      cursor: 'pointer',
                      fontSize: 12.5,
                    }}
                  >
                    <strong className="mono">{req.id}</strong>: {req.title}
                    {req.openQuestions && (
                      <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                        Q: {req.openQuestions}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                Access &amp; Setup Blockers ({pendingAccess.length})
              </div>
              {pendingAccess.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>All access items received or N/A.</div>
              ) : (
                pendingAccess.slice(0, 3).map((item) => (
                  <div
                    key={item.id}
                    onClick={() => onNavigate('setup')}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 10px',
                      borderRadius: 6,
                      border: '1px solid var(--border-subtle)',
                      marginBottom: 5,
                      cursor: 'pointer',
                      fontSize: 12.5,
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldAlert size={14} color="var(--status-blocked)" /> {item.description}
                    </span>
                    <span className={`badge ${item.status === 'Blocked' ? 'badge-fail' : 'badge-blocked'}`}>
                      {item.status}
                    </span>
                  </div>
                ))
              )}
            </div>

            {openBugs.length > 0 && (
              <div style={{ paddingTop: 4 }}>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('bugs')}>
                  <Bug size={13} /> Review {openBugs.length} Open Bug{openBugs.length === 1 ? '' : 's'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
