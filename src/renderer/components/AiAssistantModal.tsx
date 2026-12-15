/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckSquare,
  Copy,
  Eye,
  KeyRound,
  Send,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { AI_FEATURE_LIST, TEST_GROUP_MAP, type AiFeatureId } from '@shared/constants';
import type {
  AiDraftBug,
  AiPreviewPayload,
  AiRunResponse,
  AppState,
  CreateBugInput,
  ProjectWorkspaceData,
} from '@shared/types';

interface AiAssistantModalProps {
  open: boolean;
  appState: AppState;
  workspace: ProjectWorkspaceData;
  initialFeature?: AiFeatureId;
  onClose: () => void;
  onOpenSettingsAi: () => void;
  onRequireConsent: () => void;
  onRefresh: () => Promise<void>;
  onAcceptBugDraft: (prefill: Partial<CreateBugInput>) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  appState,
  workspace,
  initialFeature = 'generate_test_cases',
  onClose,
  onOpenSettingsAi,
  onRequireConsent,
  onRefresh,
  onAcceptBugDraft,
  onNotify,
}) => {
  const { project, modules, requirements, testCases, testRuns, testResults, bugs, dailyLogs, achievements, intake, documents, accessItems } =
    workspace;

  const [feature, setFeature] = useState<AiFeatureId>(initialFeature);
  const [selectedReqId, setSelectedReqId] = useState<string>(requirements[0]?.id ?? '');
  const [selectedModuleId, setSelectedModuleId] = useState<string>(modules[0]?.id ?? '');
  const [inputText, setInputText] = useState('');
  const [maskSensitive, setMaskSensitive] = useState(true);
  const [maskTermsText, setMaskTermsText] = useState('');
  const [preview, setPreview] = useState<AiPreviewPayload | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<AiRunResponse | null>(null);
  const [checkedDraftIndexes, setCheckedDraftIndexes] = useState<number[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const projectConsent = appState.ai.projectConsent[project.id];
  const isAiEnabledForProject = Boolean(projectConsent?.enabled && projectConsent?.consentedAt);
  const hasApiKey = appState.ai.keyInfo.hasKey;

  useEffect(() => {
    if (open) {
      setFeature(initialFeature);
      setResponse(null);
      setError(null);
    }
  }, [open, initialFeature]);

  // Build smart default input text when feature or selection changes
  useEffect(() => {
    if (!open) return;
    setResponse(null);
    setError(null);

    if (feature === 'requirement_clarity' || feature === 'generate_test_cases') {
      const req = requirements.find((r) => r.id === selectedReqId) ?? requirements[0];
      if (req) {
        setInputText(
          `Requirement ${req.id}: ${req.title}\n\nDescription:\n${req.description || '(none)'}\n\nAcceptance Criteria:\n${req.acceptanceCriteria || '(none)'}\n\nOpen Questions:\n${req.openQuestions || '(none)'}`,
        );
      } else {
        setInputText('Requirement: [Paste user story and acceptance criteria here]');
      }
    } else if (feature === 'suggest_more_cases') {
      const mod = modules.find((m) => m.id === selectedModuleId);
      const cases = testCases.filter((tc) => !selectedModuleId || tc.moduleId === selectedModuleId);
      setInputText(
        `Module: ${mod?.name ?? 'All Modules'}\nExisting Test Cases (${cases.length}):\n${cases
          .map((c) => `- ${c.id} [${c.testGroup}]: ${c.title}`)
          .join('\n') || '(none yet)'}`,
      );
    } else if (feature === 'notes_to_bug') {
      setInputText(
        'Rough notes: [Describe what you clicked, what you expected, and what actually went wrong]',
      );
    } else if (feature === 'duplicate_bug_check') {
      setInputText(
        `Candidate bug to check:\n[Describe the newly observed issue here]\n\nExisting Bugs (${bugs.length}):\n${bugs
          .slice(0, 25)
          .map((b) => `- ${b.id} [${b.severity}/${b.status}]: ${b.title}`)
          .join('\n') || '(none)'}`,
      );
    } else if (feature === 'report_summary') {
      const pass = testResults.filter((r) => r.result === 'pass').length;
      const fail = testResults.filter((r) => r.result === 'fail').length;
      const blocked = testResults.filter((r) => r.result === 'blocked').length;
      const openBugs = bugs.filter((b) => !['Closed', 'Rejected', 'Duplicate'].includes(b.status));
      setInputText(
        `Build: ${project.buildVersion || 'N/A'}\nTest Cases: ${testCases.length}\nTest Runs: ${testRuns.length}\nExecution Totals: ${pass} pass, ${fail} fail, ${blocked} blocked\nOpen Bugs (${openBugs.length}):\n${openBugs
          .map((b) => `- ${b.id} [${b.severity}/${b.status}]: ${b.title}`)
          .join('\n') || 'None'}`,
      );
    } else if (feature === 'weekly_summary') {
      const recent = dailyLogs.slice(0, 7);
      setInputText(
        recent.length > 0
          ? recent
              .map(
                (l) =>
                  `Date ${l.logDate} (${l.hours}h): ${l.summary}\nLearnings: ${l.learnings}\nKaizen: ${l.todaysKaizenAction}`,
              )
              .join('\n\n')
          : 'No daily reports saved yet — paste your notes here.',
      );
    } else if (feature === 'resume_bullets') {
      const safeAchs = achievements.filter((a) => a.visibility === 'portfolio_safe');
      setInputText(
        `Generic system type: web application\nTotal test cases: ${testCases.length}, bugs logged: ${bugs.length}\nPortfolio-safe Achievements:\n${safeAchs
          .map((a) => `- ${a.title}\n  Action: ${a.action}\n  Result: ${a.result}\n  Metrics: ${a.metricsNote}`)
          .join('\n') || '(No portfolio-safe achievements yet)'}`,
      );
    } else if (feature === 'intake_readiness') {
      const missingDocs = documents.filter((d) => d.status === 'Missing' || d.status === 'Partial');
      const pendingAccess = accessItems.filter((a) => a.status === 'Pending' || a.status === 'Blocked');
      setInputText(
        `System Readiness: ${intake.systemReadiness || 'Not filled'}\nExit Criteria: ${intake.exitCriteria || 'Not set'}\nSupported Browsers/Devices: ${intake.supportedBrowsersDevices || 'Not set'}\nMissing/Partial Docs (${missingDocs.length}): ${missingDocs.map((d) => `${d.name} (${d.status})`).join(', ') || 'None'}\nPending/Blocked Access (${pendingAccess.length}): ${pendingAccess.map((a) => `${a.description} (${a.status})`).join(', ') || 'None'}`,
      );
    }
  }, [
    open,
    feature,
    selectedReqId,
    selectedModuleId,
    requirements,
    modules,
    testCases,
    bugs,
    testRuns,
    testResults,
    dailyLogs,
    achievements,
    documents,
    accessItems,
    intake,
    project.buildVersion,
  ]);

  const maskTerms = useMemo(
    () =>
      maskTermsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [maskTermsText],
  );

  // Live masking preview from main process
  useEffect(() => {
    if (!open || !inputText.trim()) {
      setPreview(null);
      return;
    }
    let active = true;
    void window.qaizen.ai
      .previewMaskedInput(inputText, maskSensitive, maskTerms)
      .then((res) => {
        if (active) setPreview(res);
      })
      .catch(() => {
        if (active) setPreview(null);
      });
    return () => {
      active = false;
    };
  }, [open, inputText, maskSensitive, maskTerms]);

  if (!open) return null;

  const handleRun = async () => {
    setRunning(true);
    setError(null);
    setResponse(null);
    try {
      const res = await window.qaizen.ai.runFeature({
        projectId: project.id,
        feature,
        inputText,
        maskSensitive,
        maskTerms,
      });
      setResponse(res);
      if (res.draftTestCases) {
        setCheckedDraftIndexes(res.draftTestCases.map((_, idx) => idx));
      } else {
        setCheckedDraftIndexes([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSaveSelectedTestCases = async () => {
    if (!response?.draftTestCases || checkedDraftIndexes.length === 0) return;
    setSavingDrafts(true);
    try {
      const req = requirements.find((r) => r.id === selectedReqId);
      const targetModuleId =
        feature === 'suggest_more_cases'
          ? selectedModuleId || null
          : req?.moduleId ?? selectedModuleId ?? null;
      const targetReqId = feature === 'generate_test_cases' ? req?.id ?? null : null;

      let count = 0;
      for (const idx of checkedDraftIndexes) {
        const tc = response.draftTestCases[idx];
        if (!tc) continue;
        await window.qaizen.testCases.create(project.id, {
          title: tc.title,
          testGroup: tc.testGroup,
          moduleId: targetModuleId,
          requirementId: targetReqId,
          preconditions: tc.preconditions,
          steps: tc.steps,
          expectedResult: tc.expectedResult,
          priority: tc.priority,
          status: 'Draft',
        });
        count++;
      }
      await onRefresh();
      onNotify(`Saved ${count} reviewed AI draft test case(s).`);
      onClose();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save draft test cases.', true);
    } finally {
      setSavingDrafts(false);
    }
  };

  const handleUseBugDraft = (draft: AiDraftBug) => {
    onAcceptBugDraft({
      title: draft.title,
      stepsToReproduce: draft.stepsToReproduce,
      expectedResult: draft.expectedResult,
      actualResult: draft.actualResult,
      severity: draft.severity,
      priority: draft.priority,
      status: 'New',
    });
    onClose();
  };

  const handleAppendQuestionsToReq = async () => {
    if (!response?.questions || response.questions.length === 0) return;
    const req = requirements.find((r) => r.id === selectedReqId);
    if (!req) return;
    const merged = [req.openQuestions.trim(), ...response.questions.map((q) => `- ${q}`)]
      .filter(Boolean)
      .join('\n');
    await window.qaizen.requirements.update(project.id, {
      id: req.id,
      openQuestions: merged,
      clarityFlag: 'Needs Clarification',
    });
    await onRefresh();
    onNotify(`Added ${response.questions.length} question(s) to ${req.id}.`);
  };

  const handleCopyResult = async () => {
    if (!response) return;
    const lines = [
      response.summary,
      ...response.bullets.map((b) => `- ${b}`),
      ...(response.questions?.map((q) => `- Q: ${q}`) ?? []),
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      onNotify('Copied AI draft output to clipboard.');
    } catch {
      onNotify('Could not copy to clipboard.', true);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" style={{ maxWidth: 860, maxHeight: '90vh' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="var(--accent)" /> AI Assistance (Groq) — Drafts Only
          </h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {!hasApiKey ? (
            <div className="empty-state">
              <KeyRound size={32} color="var(--accent)" />
              <h3>Paste Your Groq API Key in Settings First</h3>
              <p>
                AI features are optional and use your own Groq API key. Your pasted key is encrypted locally via Windows DPAPI and stored with a SHA-256 fingerprint — never saved in project files.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  onOpenSettingsAi();
                }}
              >
                Open Settings → AI Assistance
              </button>
            </div>
          ) : !isAiEnabledForProject ? (
            <div className="empty-state">
              <AlertTriangle size={32} color="var(--status-blocked)" />
              <h3>AI Is Currently Off for &quot;{project.title}&quot;</h3>
              <p>
                AI assistance is opt-in per project so work data is never sent without explicit consent.
              </p>
              <button type="button" className="btn btn-primary" onClick={onRequireConsent}>
                Review AI Notice &amp; Enable for This Project
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Feature selector & context pickers */}
              <div className="form-row">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>AI Assistant Feature (Model: {appState.ai.model})</label>
                  <select
                    className="select"
                    value={feature}
                    onChange={(e) => setFeature(e.target.value as AiFeatureId)}
                  >
                    {AI_FEATURE_LIST.map((f) => (
                      <option key={f.id} value={f.id}>
                        [{f.stage}] {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                {(feature === 'requirement_clarity' || feature === 'generate_test_cases') && (
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Source Requirement</label>
                    <select
                      className="select"
                      value={selectedReqId}
                      onChange={(e) => setSelectedReqId(e.target.value)}
                    >
                      <option value="">Custom input</option>
                      {requirements.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.id}: {r.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {feature === 'suggest_more_cases' && (
                  <div className="field" style={{ marginBottom: 0 }}>
                    <label>Source Module</label>
                    <select
                      className="select"
                      value={selectedModuleId}
                      onChange={(e) => setSelectedModuleId(e.target.value)}
                    >
                      <option value="">All Modules</option>
                      {modules.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="field" style={{ marginBottom: 0 }}>
                <label>Input Context (Edit freely before sending)</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 110 }}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                />
              </div>

              {/* Outgoing Masking Controls & Live Preview (Section 14.2) */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--bg-surface-subtle)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={maskSensitive}
                      onChange={(e) => setMaskSensitive(e.target.checked)}
                    />
                    <Shield size={14} color="var(--status-pass)" /> Mask emails, URLs, IP addresses &amp; tokens before sending
                  </label>
                  {preview && (
                    <span className="badge badge-pass">
                      {preview.redactionsApplied} sensitive pattern(s) masked
                    </span>
                  )}
                </div>

                <div style={{ marginTop: 8 }}>
                  <input
                    className="input"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    placeholder="Additional terms to mask (comma-separated: client name, company name, internal codename)"
                    value={maskTermsText}
                    onChange={(e) => setMaskTermsText(e.target.value)}
                  />
                </div>

                {preview && (
                  <details style={{ marginTop: 8, fontSize: 12 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Eye size={13} /> Preview exact outgoing text that will be sent to Groq
                    </summary>
                    <div className="pre-text" style={{ maxHeight: 140, overflowY: 'auto', fontSize: 12 }}>
                      {preview.maskedText}
                    </div>
                  </details>
                )}
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              {/* Reviewable AI Draft Results */}
              {response && (
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: 8,
                    border: '1px solid var(--accent)',
                    background: 'var(--accent-soft)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <strong style={{ color: 'var(--accent)' }}>
                      AI Draft Output (Review before saving — nothing saved automatically)
                    </strong>
                    <button type="button" className="btn btn-sm" onClick={() => void handleCopyResult()}>
                      <Copy size={12} /> Copy Text
                    </button>
                  </div>

                  {response.summary && <p style={{ margin: '0 0 8px' }}>{response.summary}</p>}

                  {response.bullets.length > 0 && (
                    <ul style={{ margin: '0 0 10px', paddingLeft: 20 }}>
                      {response.bullets.map((b, i) => (
                        <li key={i} style={{ marginBottom: 4 }}>
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}

                  {response.questions && response.questions.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <strong>Suggested Clarification Questions ({response.questions.length}):</strong>
                      <ul style={{ margin: '4px 0 8px', paddingLeft: 20 }}>
                        {response.questions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                      {feature === 'requirement_clarity' && selectedReqId && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleAppendQuestionsToReq()}
                        >
                          Append Questions to {selectedReqId}
                        </button>
                      )}
                    </div>
                  )}

                  {response.similarBugs && response.similarBugs.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <strong>Possibly Similar Existing Bugs:</strong>
                      {response.similarBugs.map((sb, i) => (
                        <div key={i} style={{ marginTop: 4, fontSize: 12.5 }}>
                          <span className="mono" style={{ fontWeight: 700 }}>{sb.id}</span> — {sb.title}: {sb.reason}
                        </div>
                      ))}
                    </div>
                  )}

                  {response.draftBug && (
                    <div style={{ marginTop: 10, padding: 10, background: 'var(--bg-surface)', borderRadius: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <strong>{response.draftBug.title}</strong>
                        <span className={`badge badge-${response.draftBug.severity.toLowerCase()}`}>
                          {response.draftBug.severity} · {response.draftBug.priority}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, marginBottom: 8, whiteSpace: 'pre-wrap' }}>
                        <strong>Steps:</strong> {response.draftBug.stepsToReproduce}
                        {'\n'}
                        <strong>Expected:</strong> {response.draftBug.expectedResult}
                        {'\n'}
                        <strong>Actual:</strong> {response.draftBug.actualResult}
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleUseBugDraft(response.draftBug!)}
                      >
                        <Bug size={13} /> Open in Bug Editor (Review &amp; Save)
                      </button>
                    </div>
                  )}

                  {response.draftTestCases && response.draftTestCases.length > 0 && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <strong>
                          Select Draft Test Cases to Save ({checkedDraftIndexes.length} of{' '}
                          {response.draftTestCases.length} checked)
                        </strong>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={checkedDraftIndexes.length === 0 || savingDrafts}
                          onClick={() => void handleSaveSelectedTestCases()}
                        >
                          <CheckSquare size={13} />{' '}
                          {savingDrafts ? 'Saving...' : `Save Selected (${checkedDraftIndexes.length})`}
                        </button>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {response.draftTestCases.map((tc, idx) => {
                          const checked = checkedDraftIndexes.includes(idx);
                          return (
                            <label
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 8,
                                padding: '8px 10px',
                                borderRadius: 6,
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCheckedDraftIndexes((prev) =>
                                    prev.includes(idx)
                                      ? prev.filter((x) => x !== idx)
                                      : [...prev, idx],
                                  )
                                }
                                style={{ marginTop: 3 }}
                              />
                              <div style={{ flex: 1, fontSize: 12.5 }}>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
                                  <strong>{tc.title}</strong>
                                  <span className="badge badge-accent">
                                    {TEST_GROUP_MAP[tc.testGroup]?.shortLabel ?? tc.testGroup}
                                  </span>
                                  <span className="badge">{tc.priority}</span>
                                </div>
                                {tc.steps && (
                                  <div style={{ color: 'var(--ink-secondary)', whiteSpace: 'pre-wrap' }}>
                                    Steps: {tc.steps}
                                  </div>
                                )}
                                {tc.expectedResult && (
                                  <div style={{ color: 'var(--ink-secondary)' }}>
                                    Expected: {tc.expectedResult}
                                  </div>
                                )}
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
          {hasApiKey && isAiEnabledForProject && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={running || !inputText.trim()}
              onClick={() => void handleRun()}
            >
              <Send size={14} /> {running ? 'Contacting Groq...' : 'Generate Draft with Groq'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
