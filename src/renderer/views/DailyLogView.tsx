/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Copy,
  ExternalLink,
  File as FileIcon,
  FileDown,
  Lightbulb,
  Lock,
  Paperclip,
  Plus,
  Save,
  Shield,
  ShieldOff,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  COMMON_QA_TOOLS,
  SKILL_CATEGORIES,
  TEST_GROUPS,
  TEST_GROUP_MAP,
  type TestGroupId,
  type VisibilityFlag,
} from '@shared/constants';
import type {
  DailyAutoDraftResult,
  DailyLogRecord,
  DailyMetricsSummary,
  EvidenceRecord,
  MyKaizenWorkspaceData,
  ProjectSummary,
  WorkCompletedRow,
} from '@shared/types';
import { MediaLightboxModal, type LightboxItem } from '../components/MediaLightboxModal';

interface DailyLogViewProps {
  myKaizen: MyKaizenWorkspaceData;
  projects: ProjectSummary[];
  scopedProject?: ProjectSummary | null;
  openCreateSignal: number;
  onRefreshMyKaizen: () => Promise<void>;
  onExportDailyPdf: (logDate: string, projectId?: string | null) => void;
  onCreateAchievementForLog: (log: DailyLogRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const EMPTY_METRICS: DailyMetricsSummary = {
  requirementsReviewed: 0,
  testCasesWritten: 0,
  testCasesExecuted: 0,
  passed: 0,
  failed: 0,
  blocked: 0,
  bugsCritical: 0,
  bugsHigh: 0,
  bugsMedium: 0,
  bugsLow: 0,
  retestsCompleted: 0,
  evidenceAdded: 0,
};

export const DailyLogView: React.FC<DailyLogViewProps> = ({
  myKaizen,
  projects,
  scopedProject = null,
  openCreateSignal,
  onRefreshMyKaizen,
  onExportDailyPdf,
  onCreateAchievementForLog,
  onNotify,
}) => {
  const { dailyLogs, achievements, evidence } = myKaizen;
  const todayStr = new Date().toISOString().slice(0, 10);

  const [listProjectFilter, setListProjectFilter] = useState<string>('all');

  const visibleLogs = React.useMemo(() => {
    if (scopedProject) {
      return dailyLogs.filter((l) => l.projectId === scopedProject.id);
    }
    if (listProjectFilter === 'all') return dailyLogs;
    if (listProjectFilter === 'general') return dailyLogs.filter((l) => !l.projectId);
    return dailyLogs.filter((l) => l.projectId === listProjectFilter);
  }, [dailyLogs, scopedProject, listProjectFilter]);

  const [selectedId, setSelectedId] = useState<string | 'new'>(visibleLogs[0]?.id ?? 'new');
  const [step, setStep] = useState<'overview' | 'work' | 'kaizen'>('overview');

  const [logDate, setLogDate] = useState(todayStr);
  const [projectId, setProjectId] = useState<string>(scopedProject?.id ?? '');
  const [projectLabel, setProjectLabel] = useState(scopedProject?.title ?? '');
  const [buildVersion, setBuildVersion] = useState(scopedProject?.buildVersion ?? '');
  const [hours, setHours] = useState(8);
  const [visibility, setVisibility] = useState<VisibilityFlag>('confidential');
  const [summary, setSummary] = useState('');
  const [workCompleted, setWorkCompleted] = useState<WorkCompletedRow[]>([
    { testGroup: 'Functional', whatIDid: '', output: '' },
  ]);
  const [learnings, setLearnings] = useState('');
  const [todaysKaizenAction, setTodaysKaizenAction] = useState('');
  const [todaysKaizenWhy, setTodaysKaizenWhy] = useState('');
  const [questionsGaps, setQuestionsGaps] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [tools, setTools] = useState<string[]>([]);
  const [customTool, setCustomTool] = useState('');
  const [planTomorrow, setPlanTomorrow] = useState('');
  const [metrics, setMetrics] = useState<DailyMetricsSummary>(EMPTY_METRICS);
  const [saving, setSaving] = useState(false);
  const [generatingMode, setGeneratingMode] = useState<'offline' | 'ai' | null>(null);
  const [suggestedAch, setSuggestedAch] = useState<DailyAutoDraftResult['suggestedAchievement']>(
    null,
  );
  const [savingSuggestedAch, setSavingSuggestedAch] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});

  const selectedLog =
    selectedId === 'new' ? null : visibleLogs.find((l) => l.id === selectedId) ?? null;

  useEffect(() => {
    if (selectedId !== 'new' && !visibleLogs.some((l) => l.id === selectedId)) {
      setSelectedId(visibleLogs[0]?.id ?? 'new');
    }
  }, [scopedProject?.id, listProjectFilter, visibleLogs, selectedId]);

  const hydrateFromLog = React.useCallback(
    (log: DailyLogRecord | null) => {
      if (!log) {
        setLogDate(todayStr);
        setProjectId(scopedProject?.id ?? '');
        setProjectLabel(scopedProject?.title ?? '');
        setBuildVersion(scopedProject?.buildVersion ?? '');
        setHours(8);
        setVisibility('confidential');
        setSummary('');
        setWorkCompleted([{ testGroup: 'Functional', whatIDid: '', output: '' }]);
        setLearnings('');
        setTodaysKaizenAction('');
        setTodaysKaizenWhy('');
        setQuestionsGaps('');
        setSkills([]);
        setTools([]);
        setPlanTomorrow('');
        setStep('overview');
        return;
      }
      setLogDate(log.logDate);
      setProjectId(log.projectId ?? '');
      setProjectLabel(log.projectLabel);
      setBuildVersion(log.buildVersion);
      setHours(log.hours);
      setVisibility(log.visibility);
      setSummary(log.summary);
      setWorkCompleted(
        log.workCompleted.length > 0
          ? log.workCompleted
          : [{ testGroup: 'Functional', whatIDid: '', output: '' }],
      );
      setLearnings(log.learnings);
      setTodaysKaizenAction(log.todaysKaizenAction);
      setTodaysKaizenWhy(log.todaysKaizenWhy);
      setQuestionsGaps(log.questionsGaps);
      setSkills(log.skills);
      setTools(log.tools);
      setPlanTomorrow(log.planTomorrow);
      setSuggestedAch(null);
    },
    [todayStr, scopedProject?.id, scopedProject?.title, scopedProject?.buildVersion],
  );

  useEffect(() => {
    hydrateFromLog(selectedLog);
  }, [selectedLog?.id, hydrateFromLog]);

  useEffect(() => {
    if (openCreateSignal > 0) {
      const existingToday = visibleLogs.find(
        (l) =>
          l.logDate === todayStr &&
          (scopedProject ? l.projectId === scopedProject.id : true),
      );
      if (existingToday) {
        setSelectedId(existingToday.id);
      } else {
        setSelectedId('new');
        hydrateFromLog(null);
      }
    }
  }, [openCreateSignal, visibleLogs, todayStr, scopedProject, hydrateFromLog]);

  // Fetch cross-project (or single-project) auto-computed daily metrics
  useEffect(() => {
    let active = true;
    if (!logDate) return;
    void window.qaizen.myKaizen
      .getMetrics(logDate, projectId || null)
      .then((m) => {
        if (active) setMetrics(m);
      })
      .catch(() => {
        if (active) setMetrics(EMPTY_METRICS);
      });
    return () => {
      active = false;
    };
  }, [logDate, projectId, myKaizen.crossProjectTotals.totalTestCases, myKaizen.crossProjectTotals.totalBugs]);

  const logEvidence = selectedLog
    ? evidence.filter((ev) => ev.linkedType === 'log_entry' && ev.linkedId === selectedLog.id)
    : [];
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const imageItems = logEvidence.filter((ev) => ev.mimeType.startsWith('image/'));
    if (imageItems.length === 0) {
      setPreviews({});
      return () => {
        active = false;
      };
    }
    const loadPreviews = async () => {
      const pairs = await Promise.all(
        imageItems.map(async (ev) => {
          try {
            const p = await window.qaizen.myKaizen.getEvidencePreview(ev.id, 'thumb');
            return [ev.id, p.dataUrl] as const;
          } catch {
            return [ev.id, null] as const;
          }
        }),
      );
      if (active) setPreviews(Object.fromEntries(pairs));
    };
    void loadPreviews();
    return () => {
      active = false;
    };
  }, [selectedLog?.id, logEvidence.length]);

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      logEvidence.map((ev) => ({
        record: ev,
        sourceLabel: selectedLog?.logDate ?? logDate,
        loadFullUrl: async () => {
          if (!ev.mimeType.startsWith('image/')) return null;
          const res = await window.qaizen.myKaizen.getEvidencePreview(ev.id, 'full');
          return res.dataUrl;
        },
        onOpenExternal: () => {
          void window.qaizen.myKaizen.openEvidenceFile(ev.id);
        },
      })),
    [logEvidence, selectedLog?.logDate, logDate],
  );

  const handleProjectSelect = (nextProjId: string) => {
    setProjectId(nextProjId);
    const found = projects.find((p) => p.id === nextProjId);
    if (found) {
      setProjectLabel(found.title);
      if (!buildVersion && found.buildVersion) {
        setBuildVersion(found.buildVersion);
      }
    } else {
      setProjectLabel('');
    }
  };

  const applyDailyDraft = (draft: DailyAutoDraftResult) => {
    if (!scopedProject && draft.projectLabel && !projectLabel) {
      setProjectLabel(draft.projectLabel);
    }
    if (draft.buildVersion && !buildVersion) {
      setBuildVersion(draft.buildVersion);
    }
    setSummary(draft.summary);
    if (draft.workCompleted.length > 0) {
      setWorkCompleted(draft.workCompleted);
    }
    if (draft.learnings) setLearnings(draft.learnings);
    if (draft.todaysKaizenAction) setTodaysKaizenAction(draft.todaysKaizenAction);
    if (draft.todaysKaizenWhy) setTodaysKaizenWhy(draft.todaysKaizenWhy);
    if (draft.questionsGaps) setQuestionsGaps(draft.questionsGaps);
    if (draft.skills.length > 0) {
      setSkills((prev) => Array.from(new Set([...prev, ...draft.skills])));
    }
    if (draft.planTomorrow) setPlanTomorrow(draft.planTomorrow);
    setSuggestedAch(draft.suggestedAchievement);
  };

  const handleGenerateDaily = async (mode: 'offline' | 'ai') => {
    if (!logDate) return;
    setGeneratingMode(mode);
    const effectiveProjectId = scopedProject ? scopedProject.id : projectId || null;
    try {
      const draft =
        mode === 'offline'
          ? await window.qaizen.myKaizen.generateDailyDraftOffline(logDate, effectiveProjectId)
          : await window.qaizen.myKaizen.summarizeDailyWithAi({
              logDate,
              projectId: effectiveProjectId,
              maskSensitive: true,
              maskTerms: [],
            });
      if (!draft.hasActivity) {
        onNotify(
          `No QA records were saved or executed on ${logDate}. Save or run a requirement, test case, run, or bug on that date first.`,
          true,
        );
        return;
      }
      applyDailyDraft(draft);
      onNotify(
        mode === 'ai'
          ? `AI summarized ${logDate}'s QA activity (${draft.redactionsApplied ?? 0} sensitive pattern(s) masked). Review & click Save Entry.`
          : `Auto-filled ${logDate} from ${draft.activityCounts.testCasesWritten} case(s), ${draft.activityCounts.testCasesExecuted} run(s), and ${draft.activityCounts.bugsReported} bug(s). Click Save Entry to keep.`,
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not summarize daily activity.',
        true,
      );
    } finally {
      setGeneratingMode(null);
    }
  };

  const handleSaveSuggestedAchievement = async () => {
    if (!suggestedAch) return;
    setSavingSuggestedAch(true);
    const effectiveProjectId = scopedProject ? scopedProject.id : projectId || null;
    const effectiveProjectLabel = scopedProject
      ? scopedProject.title
      : projectLabel.trim();
    try {
      await window.qaizen.myKaizen.saveAchievement({
        scope: 'daily',
        projectId: effectiveProjectId,
        projectLabel: effectiveProjectLabel,
        logEntryId: selectedLog?.id ?? null,
        achievementDate: logDate,
        title: suggestedAch.title,
        situation: suggestedAch.situation,
        task: suggestedAch.task,
        action: suggestedAch.action,
        result: suggestedAch.result,
        metricsNote: suggestedAch.metricsNote,
        visibility,
      });
      setSuggestedAch(null);
      await onRefreshMyKaizen();
      onNotify(`Saved Daily Achievement (STAR) for ${logDate}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save achievement.', true);
    } finally {
      setSavingSuggestedAch(false);
    }
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setSaving(true);
    const effectiveProjectId = scopedProject ? scopedProject.id : projectId || null;
    const effectiveProjectLabel = scopedProject
      ? scopedProject.title
      : projectLabel.trim();
    try {
      const saved = await window.qaizen.myKaizen.saveDailyLog({
        id: selectedLog?.id,
        logDate,
        projectId: effectiveProjectId,
        projectLabel: effectiveProjectLabel,
        buildVersion,
        hours,
        visibility,
        summary,
        workCompleted,
        learnings,
        todaysKaizenAction,
        todaysKaizenWhy,
        questionsGaps,
        skills,
        tools,
        planTomorrow,
      });
      setSelectedId(saved.id);
      await onRefreshMyKaizen();
      onNotify(
        scopedProject
          ? `Saved Accomplishment Report for "${scopedProject.title}" (${saved.logDate}) — synced to Personal MyKaizen.`
          : `Saved Personal Accomplishment Report for ${saved.logDate}.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save daily report.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLog = async () => {
    if (!selectedLog) return;
    try {
      await window.qaizen.myKaizen.deleteDailyLog(selectedLog.id);
      setSelectedId(visibleLogs.find((l) => l.id !== selectedLog.id)?.id ?? 'new');
      await onRefreshMyKaizen();
      onNotify(`Removed daily report for ${selectedLog.logDate}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete log.', true);
    }
  };

  const handlePromoteKaizen = async () => {
    if (!todaysKaizenAction.trim()) {
      onNotify("Enter Today's Kaizen improvement first.", true);
      return;
    }
    try {
      await window.qaizen.myKaizen.saveKaizenIdea({
        ideaDate: logDate,
        idea: todaysKaizenAction.trim(),
        reason: todaysKaizenWhy.trim(),
        status: 'Trying',
      });
      await onRefreshMyKaizen();
      onNotify("Added Today's Kaizen to your personal Kaizen Idea Backlog.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add Kaizen idea.', true);
    }
  };

  const handleAttachEvidence = async () => {
    if (!selectedLog) return;
    setAttaching(true);
    try {
      const added = await window.qaizen.myKaizen.pickAndAttachEvidence(selectedLog.id, '', false, 'log_entry');
      if (added.length > 0) {
        await onRefreshMyKaizen();
        onNotify(`Attached ${added.length} media file(s) (Internal reports only).`);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not attach media.', true);
    } finally {
      setAttaching(false);
    }
  };

  const handleRemoveEvidence = async (ev: EvidenceRecord) => {
    await window.qaizen.myKaizen.removeEvidence(ev.id);
    await onRefreshMyKaizen();
    onNotify(`Removed ${ev.originalName}.`);
  };

  const handleCopyMarkdown = async () => {
    const md = [
      `# Daily Report: ${logDate}`,
      '',
      `**Project:** ${visibility === 'portfolio_safe' ? 'Internal / general' : projectLabel || 'Cross-Project / General'}`,
      `**Build / version:** ${buildVersion || 'N/A'}`,
      `**Hours:** ${hours}`,
      `**Visibility:** [${visibility === 'portfolio_safe' ? 'x' : ' '}] Portfolio-safe   [${visibility === 'confidential' ? 'x' : ' '}] Confidential`,
      '',
      '## Summary',
      summary || '(none)',
      '',
      '## Work completed',
      '| Test group | What I did | Output |',
      '|---|---|---|',
      ...workCompleted
        .filter((r) => r.whatIDid.trim() || r.output.trim())
        .map(
          (r) =>
            `| ${TEST_GROUP_MAP[r.testGroup]?.label ?? r.testGroup} | ${r.whatIDid} | ${r.output} |`,
        ),
      '',
      '## Metrics',
      `- Requirements reviewed: ${metrics.requirementsReviewed}`,
      `- Test cases written: ${metrics.testCasesWritten}`,
      `- Test cases executed: ${metrics.testCasesExecuted} (${metrics.passed} pass / ${metrics.failed} fail / ${metrics.blocked} blocked)`,
      `- Bugs reported (C/H/M/L): ${metrics.bugsCritical} / ${metrics.bugsHigh} / ${metrics.bugsMedium} / ${metrics.bugsLow}`,
      `- Retests completed: ${metrics.retestsCompleted}`,
      '',
      "## Today's Kaizen",
      `- What I will do better or differently: ${todaysKaizenAction || '—'}`,
      `- Why it matters: ${todaysKaizenWhy || '—'}`,
      '',
      '## What I learned',
      learnings || '-',
      '',
      '## Questions raised / gaps found',
      questionsGaps || '-',
      '',
      '## Skills and tools used',
      `- Skills: ${skills.join(', ') || '—'}`,
      `- Tools: ${tools.join(', ') || '—'}`,
      '',
      '## Plan for tomorrow',
      planTomorrow || '-',
    ].join('\n');

    try {
      await navigator.clipboard.writeText(md);
      onNotify('Copied daily report in Markdown format.');
    } catch {
      onNotify('Unable to access clipboard.', true);
    }
  };

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const dayAchievements = selectedLog
    ? achievements.filter(
        (a) =>
          a.scope === 'daily' &&
          (a.logEntryId === selectedLog.id || a.achievementDate === selectedLog.logDate),
      )
    : [];

  const sameDateLogs = dailyLogs.filter((l) => l.logDate === logDate);
  const sameDateTotalHours = sameDateLogs.reduce((sum, l) => sum + l.hours, 0);

  return (
    <div className="split-view" style={{ gridTemplateColumns: 'minmax(275px, 29%) minmax(0, 71%)' }}>
      {/* Left Date List */}
      <div className="split-list">
        <div className="split-list-toolbar">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13 }}>
              {scopedProject
                ? `Project Reports (${visibleLogs.length})`
                : `Accomplishment Reports (${visibleLogs.length})`}
            </strong>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setSelectedId('new');
                hydrateFromLog(null);
              }}
            >
              <Plus size={14} /> New Report
            </button>
          </div>
          {scopedProject ? (
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              Scoped to <strong>{scopedProject.title}</strong>. Automatically rolls up into your Whole-App MyKaizen portfolio.
            </div>
          ) : (
            <>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                Personal accomplishment reports combining every project&apos;s QA work in one place.
              </div>
              <select
                className="select"
                style={{ padding: '5px 8px', fontSize: 12 }}
                value={listProjectFilter}
                onChange={(e) => setListProjectFilter(e.target.value)}
              >
                <option value="all">All Projects Combined ({dailyLogs.length})</option>
                <option value="general">
                  General / Non-Project Days ({dailyLogs.filter((l) => !l.projectId).length})
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({dailyLogs.filter((l) => l.projectId === p.id).length})
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        <div className="split-list-items">
          {selectedId === 'new' && (
            <div className="list-row selected">
              <div className="list-row-top">
                <span className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                  {logDate} (New)
                </span>
                <span className="badge badge-accent">Unsaved</span>
              </div>
              <div className="list-row-meta">
                {scopedProject ? scopedProject.title : 'Fill the 3 quick steps and save'}
              </div>
            </div>
          )}

          {visibleLogs.map((log) => (
            <button
              key={log.id}
              type="button"
              className={`list-row ${selectedId === log.id ? 'selected' : ''}`}
              onClick={() => setSelectedId(log.id)}
            >
              <div className="list-row-top">
                <span className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                  {log.logDate}
                </span>
                <span
                  className={`badge ${log.visibility === 'portfolio_safe' ? 'badge-pass' : 'badge-fail'}`}
                >
                  {log.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}
                </span>
              </div>
              <div
                className="list-row-title"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                {log.summary || 'No summary yet'}
              </div>
              <div className="list-row-meta">
                <span>{log.projectLabel || 'General / Cross-Project'}</span>
                <span>· {log.hours}h</span>
                <span>· {log.skills.length} skills</span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right Guided 3-Step Daily Log Editor */}
      <form className="split-detail" onSubmit={(e) => void handleSave(e)}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Accomplishment Report: {logDate}
              {scopedProject ? ` · ${scopedProject.title}` : ''}
            </h2>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {scopedProject
                ? 'Write your QA accomplishment report for this project (auto-included in your Whole-App MyKaizen portfolio).'
                : 'Personal accomplishment reports — document multiple projects on the same day or export a combined PDF.'}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void handleCopyMarkdown()}>
              <Copy size={13} /> Copy Markdown
            </button>
            {selectedLog && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onExportDailyPdf(
                    selectedLog.logDate,
                    scopedProject ? scopedProject.id : null,
                  )
                }
              >
                <FileDown size={13} />{' '}
                {scopedProject ? 'Export Project PDF' : 'Export Combined PDF'}
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              <Save size={13} /> {saving ? 'Saving...' : 'Save Report'}
            </button>
            {selectedLog && (
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm"
                onClick={() => void handleDeleteLog()}
                title="Delete daily report"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {!scopedProject && sameDateLogs.length > 1 && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 8,
              background: 'var(--accent-soft)',
              border: '1px solid var(--border-subtle)',
              marginBottom: 14,
              fontSize: 12,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong style={{ color: 'var(--accent)' }}>
                Combined Accomplishment Day ({logDate}):
              </strong>{' '}
              {sameDateLogs.length} project reports ({sameDateTotalHours}h total) —{' '}
              {sameDateLogs.map((l) => l.projectLabel || 'General').join(' + ')}.
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onExportDailyPdf(logDate, null)}
            >
              <FileDown size={12} /> Combined Accomplishment PDF
            </button>
          </div>
        )}

        {/* Auto-Fill (Offline) & Summarize Daily (AI) Strip */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            background: 'var(--bg-surface-subtle)',
            border: '1px solid var(--border-subtle)',
            marginBottom: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontSize: 12 }}>
            <strong>Auto-Populate from {logDate} Activity Only:</strong>{' '}
            <span style={{ color: 'var(--ink-secondary)' }}>
              Pulls strictly the Requirements, Test Cases, Test Runs, and Bugs saved/executed on{' '}
              <span className="mono">{logDate}</span>.
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={generatingMode !== null}
              onClick={() => void handleGenerateDaily('offline')}
              title="100% offline — builds your summary, work table, skills, and STAR achievement strictly from this date's saved records"
            >
              <Wand2 size={13} />{' '}
              {generatingMode === 'offline' ? 'Collecting...' : 'Auto-Fill (Offline)'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={generatingMode !== null}
              onClick={() => void handleGenerateDaily('ai')}
              title="Uses your encrypted Groq API key (with automatic sensitive-data masking) to polish this date's saved QA activity"
            >
              <Sparkles size={13} />{' '}
              {generatingMode === 'ai' ? 'Summarizing...' : 'Summarize Daily (AI)'}
            </button>
          </div>
        </div>

        {suggestedAch && (
          <div
            className="alert alert-info"
            style={{
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginBottom: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: 12.5 }}>
              <strong>Auto-Drafted Daily Achievement (STAR):</strong> {suggestedAch.title}
              <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginTop: 2 }}>
                {suggestedAch.result}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={savingSuggestedAch}
                onClick={() => void handleSaveSuggestedAchievement()}
              >
                <Award size={13} />{' '}
                {savingSuggestedAch ? 'Saving...' : 'Save as Daily Achievement'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSuggestedAch(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* 3-Step Sub-navigation for uncluttered daily logging */}
        <div className="tabs" style={{ marginBottom: 16 }}>
          <button
            type="button"
            className={`tab-btn ${step === 'overview' ? 'active' : ''}`}
            onClick={() => setStep('overview')}
          >
            1. Overview &amp; Metrics
          </button>
          <button
            type="button"
            className={`tab-btn ${step === 'work' ? 'active' : ''}`}
            onClick={() => setStep('work')}
          >
            2. Work, Skills &amp; Learnings ({skills.length})
          </button>
          <button
            type="button"
            className={`tab-btn ${step === 'kaizen' ? 'active' : ''}`}
            onClick={() => setStep('kaizen')}
          >
            3. Kaizen, Evidence &amp; Tomorrow
          </button>
        </div>

        {step === 'overview' && (
          <>
            <div className="form-row-3" style={{ marginBottom: 12 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Date</label>
                <input
                  type="date"
                  className="input"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>
                  {scopedProject ? 'Project Workspace (Locked)' : 'Project Context (OJT Rollup)'}
                </label>
                {scopedProject ? (
                  <input
                    className="input"
                    value={scopedProject.title}
                    disabled
                    title="Inside a project workspace, reports are automatically tied to this project."
                  />
                ) : (
                  <select
                    className="select"
                    value={projectId}
                    onChange={(e) => handleProjectSelect(e.target.value)}
                  >
                    <option value="">General OJT / Cross-Project (All Projects)</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="form-row" style={{ gap: 8 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Build</label>
                  <input
                    className="input"
                    placeholder="e.g., 1.2"
                    value={buildVersion}
                    onChange={(e) => setBuildVersion(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Hours</label>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    step={0.5}
                    className="input"
                    value={hours}
                    onChange={(e) => setHours(Number(e.target.value))}
                  />
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '9px 12px',
                borderRadius: 8,
                marginBottom: 14,
                background:
                  visibility === 'portfolio_safe' ? 'var(--status-pass-bg)' : 'var(--status-fail-bg)',
                border: `1px solid ${visibility === 'portfolio_safe' ? '#b8e3cf' : '#f2c3c1'}`,
              }}
            >
              <div style={{ fontSize: 12.5 }}>
                <strong>
                  Visibility: {visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}
                </strong>
                <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                  {visibility === 'portfolio_safe'
                    ? 'Keep out client names, internal URLs, credentials, and real user data.'
                    : 'Excluded automatically from Portfolio-safe PDF exports.'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${visibility === 'portfolio_safe' ? 'btn-success' : ''}`}
                  onClick={() => setVisibility('portfolio_safe')}
                >
                  <Shield size={13} /> Portfolio-safe
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${visibility === 'confidential' ? 'btn-danger' : ''}`}
                  onClick={() => setVisibility('confidential')}
                >
                  <ShieldOff size={13} /> Confidential
                </button>
              </div>
            </div>

            {/* Auto-computed Cross-Project or Project Metrics */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                marginBottom: 14,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                Auto-Computed QA Metrics for {logDate} (
                {projectId ? projectLabel || 'Selected Project' : 'All QAizen Projects Combined'})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8, fontSize: 12 }}>
                <div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Reqs Reviewed</div>
                  <strong>{metrics.requirementsReviewed}</strong>
                </div>
                <div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Cases Written</div>
                  <strong>{metrics.testCasesWritten}</strong>
                </div>
                <div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Executed (P/F/B)</div>
                  <strong>
                    {metrics.testCasesExecuted} ({metrics.passed}/{metrics.failed}/{metrics.blocked})
                  </strong>
                </div>
                <div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Bugs (C/H/M/L)</div>
                  <strong>
                    {metrics.bugsCritical}/{metrics.bugsHigh}/{metrics.bugsMedium}/{metrics.bugsLow}
                  </strong>
                </div>
                <div>
                  <div style={{ color: 'var(--ink-muted)', fontSize: 11 }}>Retests Done</div>
                  <strong>{metrics.retestsCompleted}</strong>
                </div>
              </div>
            </div>

            <div className="field">
              <label>Summary (2 to 3 sentences on what today was about)</label>
              <textarea
                className="textarea"
                style={{ minHeight: 82 }}
                placeholder="Write concrete facts and numbers—e.g., Wrote 12 API test cases and found 3 validation bugs..."
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </div>

            <div style={{ textAlign: 'right' }}>
              <button type="button" className="btn btn-sm" onClick={() => setStep('work')}>
                Next: Work, Skills &amp; Learnings →
              </button>
            </div>
          </>
        )}

        {step === 'work' && (
          <>
            <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ margin: 0 }}>Work Completed (grouped by Test Type)</label>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setWorkCompleted((prev) => [
                      ...prev,
                      { testGroup: 'Functional', whatIDid: '', output: '' },
                    ])
                  }
                >
                  <Plus size={12} /> Add Row
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                {workCompleted.map((row, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '175px 1fr 180px 30px',
                      gap: 6,
                      alignItems: 'center',
                    }}
                  >
                    <select
                      className="select"
                      style={{ padding: '6px 7px', fontSize: 12 }}
                      value={row.testGroup}
                      onChange={(e) =>
                        setWorkCompleted((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, testGroup: e.target.value as TestGroupId } : r,
                          ),
                        )
                      }
                    >
                      {TEST_GROUPS.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      placeholder="What I did..."
                      value={row.whatIDid}
                      onChange={(e) =>
                        setWorkCompleted((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, whatIDid: e.target.value } : r)),
                        )
                      }
                    />
                    <input
                      className="input"
                      style={{ padding: '6px 8px', fontSize: 12.5 }}
                      placeholder="Concrete output"
                      value={row.output}
                      onChange={(e) =>
                        setWorkCompleted((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, output: e.target.value } : r)),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: 4 }}
                      onClick={() => setWorkCompleted((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>What I Learned</label>
                <textarea
                  className="textarea"
                  placeholder="- Technical, process, or domain learnings..."
                  value={learnings}
                  onChange={(e) => setLearnings(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Questions Raised / Gaps Found</label>
                <textarea
                  className="textarea"
                  placeholder="- Unclear requirements or business-logic questions asked..."
                  value={questionsGaps}
                  onChange={(e) => setQuestionsGaps(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label>Skills Practiced Today ({skills.length} tagged)</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {SKILL_CATEGORIES.map((cat) => (
                  <div key={cat.category} style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', width: 118 }}>
                      {cat.category}:
                    </span>
                    {cat.skills.map((skill) => {
                      const active = skills.includes(skill);
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => toggleItem(skills, skill, setSkills)}
                          className={`badge ${active ? 'badge-accent' : ''}`}
                          style={{
                            border: active
                              ? '1px solid var(--accent)'
                              : '1px solid var(--border-subtle)',
                            cursor: 'pointer',
                          }}
                        >
                          {skill}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>

            <div className="field">
              <label>Tools Used ({tools.length} tagged)</label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                {Array.from(new Set([...COMMON_QA_TOOLS, ...tools])).map((tool) => {
                  const active = tools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleItem(tools, tool, setTools)}
                      className={`badge ${active ? 'badge-accent' : ''}`}
                      style={{
                        border: active
                          ? '1px solid var(--accent)'
                          : '1px solid var(--border-subtle)',
                        cursor: 'pointer',
                      }}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 6, maxWidth: 320 }}>
                <input
                  className="input"
                  style={{ padding: '5px 8px', fontSize: 12 }}
                  placeholder="Add custom tool..."
                  value={customTool}
                  onChange={(e) => setCustomTool(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!customTool.trim()}
                  onClick={() => {
                    if (customTool.trim() && !tools.includes(customTool.trim())) {
                      setTools([...tools, customTool.trim()]);
                    }
                    setCustomTool('');
                  }}
                >
                  Add
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <button type="button" className="btn btn-sm" onClick={() => setStep('overview')}>
                ← Back: Overview
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setStep('kaizen')}>
                Next: Today&apos;s Kaizen &amp; Tomorrow →
              </button>
            </div>
          </>
        )}

        {step === 'kaizen' && (
          <>
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 8,
                background: 'var(--kaizen-red-soft)',
                border: '1px solid var(--border-subtle)',
                borderLeft: '4px solid var(--kaizen-red)',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ color: 'var(--kaizen-red)', fontSize: 13 }}>
                  Today&apos;s Kaizen — One Small Improvement
                </strong>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handlePromoteKaizen()}
                  disabled={!todaysKaizenAction.trim()}
                >
                  <Lightbulb size={13} /> Add to Idea Backlog
                </button>
              </div>
              <div className="form-row">
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>What I will do better or differently</label>
                  <input
                    className="input"
                    placeholder="e.g., Write expected results before running each negative test"
                    value={todaysKaizenAction}
                    onChange={(e) => setTodaysKaizenAction(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Why it matters</label>
                  <input
                    className="input"
                    placeholder="e.g., Judged against a fixed standard rather than improvised"
                    value={todaysKaizenWhy}
                    onChange={(e) => setTodaysKaizenWhy(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {selectedLog && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--accent-soft)',
                  border: '1px solid var(--border-subtle)',
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong style={{ color: 'var(--accent)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Award size={15} /> Daily Achievement (STAR) — {dayAchievements.length}
                  </strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onCreateAchievementForLog(selectedLog)}
                  >
                    <Plus size={12} /> Add Daily Achievement
                  </button>
                </div>
                {dayAchievements.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    Log a STAR story for today&apos;s strongest QA win (separate from Completed Project Achievements).
                  </div>
                ) : (
                  dayAchievements.map((a) => (
                    <div key={a.id} style={{ fontSize: 12.5, marginTop: 4 }}>
                      <strong>{a.title}</strong> — {a.result || a.action}
                    </div>
                  ))
                )}
              </div>
            )}

            <div className="field">
              <label>Plan for Tomorrow</label>
              <textarea
                className="textarea"
                style={{ minHeight: 62 }}
                placeholder="- Retest fixed bugs on next build..."
                value={planTomorrow}
                onChange={(e) => setPlanTomorrow(e.target.value)}
              />
            </div>

            {selectedLog ? (
              <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>
                      Attached Media &amp; Screenshots ({logEvidence.length})
                    </strong>
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      Stored in <code>mykaizen/evidence/</code>. Restricted to{' '}
                      <strong>Internal reports only</strong> (automatically excluded from Portfolio-safe PDFs).
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleAttachEvidence()}
                    disabled={attaching}
                  >
                    <Paperclip size={13} /> {attaching ? 'Copying...' : '+ Attach Media'}
                  </button>
                </div>

                {logEvidence.length > 0 && (
                  <div className="evidence-grid">
                    {logEvidence.map((ev, idx) => (
                      <div key={ev.id} className="evidence-card">
                        {previews[ev.id] ? (
                          <img
                            src={previews[ev.id]!}
                            alt={ev.originalName}
                            className="evidence-thumb"
                            onClick={() => setLightboxIndex(idx)}
                            title="Click to inspect full-size inside QAizen"
                          />
                        ) : (
                          <div
                            className="evidence-file-icon"
                            onClick={() => void window.qaizen.myKaizen.openEvidenceFile(ev.id)}
                          >
                            <FileIcon size={22} />
                            <span style={{ fontSize: 11 }}>FILE</span>
                          </div>
                        )}
                        <div style={{ fontSize: 12, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ev.originalName}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span
                            className="badge badge-fail"
                            title="Attached media is restricted to Internal reports only"
                          >
                            <Lock size={10} /> Internal Only
                          </span>
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: 4 }}
                              onClick={() => void window.qaizen.myKaizen.openEvidenceFile(ev.id)}
                              title="Open in Windows"
                            >
                              <ExternalLink size={12} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              style={{ padding: 4, color: 'var(--kaizen-red)' }}
                              onClick={() => void handleRemoveEvidence(ev)}
                              title="Remove media"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Save this daily report first to attach screenshots or evidence files.
              </div>
            )}

            <div style={{ marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setStep('work')}>
                ← Back: Work &amp; Skills
              </button>
            </div>
          </>
        )}
      </form>

      {lightboxIndex !== null && (
        <MediaLightboxModal
          items={lightboxItems}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
