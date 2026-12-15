/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  CalendarCheck,
  Copy,
  Edit2,
  FileDown,
  Search,
  Shield,
  ShieldOff,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { VisibilityFlag } from '@shared/constants';
import type {
  AchievementRecord,
  AchievementScope,
  MyKaizenWorkspaceData,
  ProjectStatsSnapshot,
  ProjectSummary,
} from '@shared/types';

interface AchievementsViewProps {
  myKaizen: MyKaizenWorkspaceData;
  projects: ProjectSummary[];
  scopedProject?: ProjectSummary | null;
  openCreateSignal: number;
  prefillLog?: {
    id: string;
    logDate: string;
    visibility: VisibilityFlag;
    projectId: string | null;
    projectLabel: string;
  } | null;
  onRefreshMyKaizen: () => Promise<void>;
  onExportAchievementPdf?: (ach: AchievementRecord) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const AchievementsView: React.FC<AchievementsViewProps> = ({
  myKaizen,
  projects,
  scopedProject = null,
  openCreateSignal,
  prefillLog = null,
  onRefreshMyKaizen,
  onExportAchievementPdf,
  onNotify,
}) => {
  const { achievements, dailyLogs, projectStats } = myKaizen;

  const [scopeTab, setScopeTab] = useState<'all' | AchievementScope>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(achievements[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [visFilter, setVisFilter] = useState<'all' | VisibilityFlag>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AchievementRecord | null>(null);

  // Form
  const [scope, setScope] = useState<AchievementScope>('daily');
  const [projectId, setProjectId] = useState('');
  const [projectLabel, setProjectLabel] = useState('');
  const [title, setTitle] = useState('');
  const [achievementDate, setAchievementDate] = useState(new Date().toISOString().slice(0, 10));
  const [logEntryId, setLogEntryId] = useState('');
  const [situation, setSituation] = useState('');
  const [task, setTask] = useState('');
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [metricsNote, setMetricsNote] = useState('');
  const [visibility, setVisibility] = useState<VisibilityFlag>('portfolio_safe');
  const [saving, setSaving] = useState(false);
  const [draftingStarMode, setDraftingStarMode] = useState<'offline' | 'ai' | null>(null);

  const handleDraftDailyStar = async (mode: 'offline' | 'ai') => {
    if (!achievementDate) return;
    setDraftingStarMode(mode);
    const targetProjectId = scopedProject ? scopedProject.id : projectId || null;
    try {
      const draft =
        mode === 'offline'
          ? await window.qaizen.myKaizen.generateDailyDraftOffline(
              achievementDate,
              targetProjectId,
            )
          : await window.qaizen.myKaizen.summarizeDailyWithAi({
              logDate: achievementDate,
              projectId: targetProjectId,
              maskSensitive: true,
              maskTerms: [],
            });
      if (!draft.hasActivity || !draft.suggestedAchievement) {
        onNotify(
          `No QA activity was saved on ${achievementDate}. Pick a date where you added or ran QA items.`,
          true,
        );
        return;
      }
      setScope('daily');
      if (!scopedProject && draft.projectLabel && !projectLabel) {
        setProjectLabel(draft.projectLabel);
      }
      setTitle(draft.suggestedAchievement.title);
      setSituation(draft.suggestedAchievement.situation);
      setTask(draft.suggestedAchievement.task);
      setAction(draft.suggestedAchievement.action);
      setResult(draft.suggestedAchievement.result);
      setMetricsNote(draft.suggestedAchievement.metricsNote);
      onNotify(
        mode === 'ai'
          ? `AI drafted STAR Daily Achievement strictly from ${achievementDate}'s saved QA data.`
          : `Auto-filled STAR Daily Achievement offline from ${achievementDate}'s saved QA data.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not draft daily achievement.', true);
    } finally {
      setDraftingStarMode(null);
    }
  };

  const openNew = React.useCallback(
    (
      defaultScope: AchievementScope = 'daily',
      logPrefill?: AchievementsViewProps['prefillLog'],
    ) => {
      setEditing(null);
      setScope(defaultScope);
      setProjectId(scopedProject?.id ?? logPrefill?.projectId ?? '');
      setProjectLabel(scopedProject?.title ?? logPrefill?.projectLabel ?? '');
      setTitle('');
      setAchievementDate(logPrefill?.logDate ?? new Date().toISOString().slice(0, 10));
      setLogEntryId(logPrefill?.id ?? '');
      setSituation('');
      setTask('');
      setAction('');
      setResult('');
      setMetricsNote('');
      setVisibility(logPrefill?.visibility ?? 'portfolio_safe');
      setModalOpen(true);
    },
    [scopedProject?.id, scopedProject?.title],
  );

  const openFromCompletedProject = (stat: ProjectStatsSnapshot) => {
    setEditing(null);
    setScope('project');
    setProjectId(stat.projectId);
    setProjectLabel(stat.projectTitle);
    setTitle(`End-to-End QA Delivery: ${stat.projectTitle}`);
    setAchievementDate(new Date().toISOString().slice(0, 10));
    setLogEntryId('');
    setSituation(
      `Tested a web application covering ${stat.modulesCount} core module(s) and ${stat.requirementsCount} requirement(s) on build ${stat.buildVersion || '1.0'}.`,
    );
    setTask(
      `Plan, design, and execute comprehensive QA across ${stat.groupsTested.length} test type group(s) and track defects through retest.`,
    );
    setAction(
      `Authored ${stat.testCasesCount} structured test cases (${stat.groupsTested.join(', ')}), executed ${stat.executedCount} test results across ${stat.testRunsCount} run(s), and logged formal defect reports with evidence.`,
    );
    setResult(
      `Identified ${stat.bugsCount} defect(s) (${stat.bugsClosedCount} verified closed on retest) and delivered a complete QA evaluation summary.`,
    );
    setMetricsNote(
      `${stat.modulesCount} modules · ${stat.testCasesCount} test cases · ${stat.executedCount} executed · ${stat.bugsCount} bugs reported · ${stat.bugsClosedCount} closed`,
    );
    setVisibility('portfolio_safe');
    setModalOpen(true);
  };

  useEffect(() => {
    if (openCreateSignal > 0) {
      openNew(prefillLog ? 'daily' : scopeTab === 'project' ? 'project' : 'daily', prefillLog);
    }
  }, [openCreateSignal, prefillLog, scopeTab, openNew]);

  const openEdit = (ach: AchievementRecord) => {
    setEditing(ach);
    setScope(ach.scope);
    setProjectId(ach.projectId ?? '');
    setProjectLabel(ach.projectLabel);
    setTitle(ach.title);
    setAchievementDate(ach.achievementDate);
    setLogEntryId(ach.logEntryId ?? '');
    setSituation(ach.situation);
    setTask(ach.task);
    setAction(ach.action);
    setResult(ach.result);
    setMetricsNote(ach.metricsNote);
    setVisibility(ach.visibility);
    setModalOpen(true);
  };

  const baseAchievements = useMemo(
    () =>
      scopedProject
        ? achievements.filter((a) => a.projectId === scopedProject.id)
        : achievements,
    [achievements, scopedProject],
  );

  const visibleProjectStats = useMemo(
    () =>
      scopedProject
        ? projectStats.filter((st) => st.projectId === scopedProject.id)
        : projectStats,
    [projectStats, scopedProject],
  );

  const projectCount = baseAchievements.filter((a) => a.scope === 'project').length;
  const dailyCount = baseAchievements.filter((a) => a.scope === 'daily').length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return baseAchievements.filter((a) => {
      if (scopeTab !== 'all' && a.scope !== scopeTab) return false;
      if (!scopedProject && projectFilter !== 'all') {
        if (projectFilter === 'general' && a.projectId) return false;
        if (projectFilter !== 'general' && a.projectId !== projectFilter) return false;
      }
      if (visFilter !== 'all' && a.visibility !== visFilter) return false;
      if (
        q &&
        !`${a.title} ${a.projectLabel} ${a.situation} ${a.task} ${a.action} ${a.result}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [baseAchievements, scopeTab, scopedProject, projectFilter, visFilter, search]);

  const selected = filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const saved = await window.qaizen.myKaizen.saveAchievement({
        id: editing?.id,
        scope,
        projectId: scopedProject ? scopedProject.id : projectId || null,
        projectLabel: projectLabel.trim() || (scopedProject ? scopedProject.title : ''),
        logEntryId: scope === 'daily' ? logEntryId || null : null,
        achievementDate,
        title: title.trim(),
        situation,
        task,
        action,
        result,
        metricsNote,
        visibility,
      });
      setSelectedId(saved.id);
      setModalOpen(false);
      await onRefreshMyKaizen();
      onNotify(
        editing
          ? 'Updated achievement.'
          : scope === 'project'
            ? 'Saved Completed Project Achievement.'
            : 'Saved Daily Achievement (STAR).',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save achievement.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await window.qaizen.myKaizen.deleteAchievement(id);
    await onRefreshMyKaizen();
    onNotify('Removed achievement.');
  };

  const buildResumeBullet = (ach: AchievementRecord): string => {
    const act = ach.action.trim().replace(/\.$/, '');
    const res = ach.result.trim().replace(/\.$/, '');
    if (act && res) return `${act}, resulting in: ${res.charAt(0).toLowerCase()}${res.slice(1)}.`;
    return act ? `${act}.` : res ? `${res}.` : `${ach.title}.`;
  };

  const handleCopyBullet = async (ach: AchievementRecord) => {
    try {
      await navigator.clipboard.writeText(`- ${buildResumeBullet(ach)}`);
      onNotify('Copied resume bullet to clipboard.');
    } catch {
      onNotify('Could not copy to clipboard.', true);
    }
  };

  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Clear two-track explanation & scope tabs */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`tab-btn ${scopeTab === 'all' ? 'active' : ''}`}
              onClick={() => setScopeTab('all')}
            >
              All Achievements ({baseAchievements.length})
            </button>
            <button
              type="button"
              className={`tab-btn ${scopeTab === 'project' ? 'active' : ''}`}
              onClick={() => setScopeTab('project')}
            >
              Completed Project Achievements ({projectCount})
            </button>
            <button
              type="button"
              className={`tab-btn ${scopeTab === 'daily' ? 'active' : ''}`}
              onClick={() => setScopeTab('daily')}
            >
              Daily Achievements · STAR ({dailyCount})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => openNew('daily', null)}
            >
              <CalendarCheck size={13} /> + Daily Achievement
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => openNew('project', null)}
            >
              <Briefcase size={13} /> + Completed Project Achievement
            </button>
          </div>
        </div>

        {/* One-click Project Stats Importer for Completed Project Achievements */}
        {visibleProjectStats.length > 0 && (scopeTab === 'project' || scopeTab === 'all') && (
          <div className="card" style={{ padding: '12px 15px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 12.5 }}>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={14} color="var(--accent)" />{' '}
                  {scopedProject
                    ? `Turn "${scopedProject.title}" into a Portfolio Achievement:`
                    : 'Turn a QAizen Project into an OJT Portfolio Achievement:'}
                </strong>{' '}
                <span style={{ color: 'var(--ink-secondary)' }}>
                  Auto-fill STAR metrics from real test cases, runs, and bugs (automatically visible in Whole-App OJT MyKaizen).
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {visibleProjectStats.map((st) => (
                  <button
                    key={st.projectId}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => openFromCompletedProject(st)}
                  >
                    <Briefcase size={12} /> Import &quot;{st.projectTitle}&quot; ({st.testCasesCount} TCs · {st.bugsCount} Bugs)
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="split-view" style={{ height: 'calc(100vh - 260px)' }}>
          <div className="split-list">
            <div className="split-list-toolbar">
              <div style={{ position: 'relative' }}>
                <Search
                  size={14}
                  style={{ position: 'absolute', left: 9, top: 10, color: 'var(--ink-muted)' }}
                />
                <input
                  className="input"
                  style={{ paddingLeft: 28 }}
                  placeholder="Search achievements..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 6 }}>
                {!scopedProject && (
                  <select
                    className="select"
                    style={{ padding: '5px 8px', fontSize: 12 }}
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                  >
                    <option value="all">All Projects (OJT)</option>
                    <option value="general">General / External</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                )}
                <select
                  className="select"
                  style={{ padding: '5px 8px', fontSize: 12 }}
                  value={visFilter}
                  onChange={(e) => setVisFilter(e.target.value as 'all' | VisibilityFlag)}
                >
                  <option value="all">All Visibility</option>
                  <option value="portfolio_safe">Portfolio-safe only</option>
                  <option value="confidential">Confidential only</option>
                </select>
              </div>
            </div>

            <div className="split-list-items">
              {filtered.length === 0 ? (
                <div className="empty-state" style={{ padding: 28 }}>
                  <Award size={28} color="var(--ink-muted)" />
                  <p>
                    {scopeTab === 'project'
                      ? 'No Completed Project Achievements yet. Click "Import" above or "+ Completed Project Achievement".'
                      : 'No achievements match these filters.'}
                  </p>
                </div>
              ) : (
                filtered.map((ach) => (
                  <button
                    key={ach.id}
                    type="button"
                    className={`list-row ${selected?.id === ach.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(ach.id)}
                  >
                    <div className="list-row-top">
                      <span
                        className={`badge ${ach.scope === 'project' ? 'badge-accent' : ''}`}
                      >
                        {ach.scope === 'project' ? 'Completed Project' : 'Daily STAR'}
                      </span>
                      <span
                        className={`badge ${ach.visibility === 'portfolio_safe' ? 'badge-pass' : 'badge-fail'}`}
                      >
                        {ach.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}
                      </span>
                    </div>
                    <div className="list-row-title">{ach.title}</div>
                    <div className="list-row-meta">
                      <span className="mono">{ach.achievementDate}</span>
                      {ach.projectLabel && <span>· {ach.projectLabel}</span>}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="split-detail">
            {!selected ? (
              <div className="empty-state">
                <h3>Select an Achievement</h3>
                <p>
                  Record both <strong>Completed Project Achievements</strong> (end-to-end portfolio case studies)
                  and <strong>Daily Achievements (STAR)</strong> here.
                </p>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                  <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                      <span className="badge badge-accent">
                        {selected.scope === 'project'
                          ? 'Completed Project Achievement'
                          : 'Daily Achievement (STAR)'}
                      </span>
                      <span className="mono badge">{selected.achievementDate}</span>
                      {selected.projectLabel && <span className="badge">{selected.projectLabel}</span>}
                      <span
                        className={`badge ${selected.visibility === 'portfolio_safe' ? 'badge-pass' : 'badge-fail'}`}
                      >
                        {selected.visibility === 'portfolio_safe' ? (
                          <>
                            <Shield size={11} /> Portfolio-safe
                          </>
                        ) : (
                          <>
                            <ShieldOff size={11} /> Confidential
                          </>
                        )}
                      </span>
                    </div>
                    <h2 style={{ margin: 0, fontSize: 18 }}>{selected.title}</h2>
                  </div>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                    {onExportAchievementPdf && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onExportAchievementPdf(selected)}
                        title="Preview and save a PDF copy of this achievement"
                      >
                        <FileDown size={13} /> Export PDF
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => openEdit(selected)}>
                      <Edit2 size={13} /> Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => void handleDelete(selected.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {(
                  [
                    ['Situation', selected.situation],
                    ['Task', selected.task],
                    ['Action', selected.action],
                    ['Result', selected.result],
                  ] as const
                ).map(([label, text]) => (
                  <div key={label} style={{ marginBottom: 12 }}>
                    <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{label}</strong>
                    {text ? (
                      <div className="pre-text">{text}</div>
                    ) : (
                      <div style={{ marginTop: 4 }}>
                        <span className="to-fill-cue">To fill in</span>
                      </div>
                    )}
                  </div>
                ))}

                {selected.metricsNote && (
                  <div style={{ marginBottom: 14 }}>
                    <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Supporting Portfolio Numbers
                    </strong>
                    <div className="pre-text mono">{selected.metricsNote}</div>
                  </div>
                )}

                <div
                  style={{
                    marginTop: 16,
                    padding: '12px 14px',
                    borderRadius: 8,
                    background: 'var(--accent-soft)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--accent)' }}>
                      Resume Bullet Draft (Action + Scale + Impact)
                    </strong>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleCopyBullet(selected)}
                    >
                      <Copy size={12} /> Copy Bullet
                    </button>
                  </div>
                  <div style={{ fontSize: 13 }}>{buildResumeBullet(selected)}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>
                {editing
                  ? 'Edit Achievement'
                  : scope === 'project'
                    ? 'Add Completed Project Achievement'
                    : 'Add Daily Achievement (STAR)'}
              </h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form
              onSubmit={(e) => void handleSave(e)}
              style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
            >
              <div className="modal-body">
                <div className="form-row-3">
                  <div className="field">
                    <label>Achievement Type</label>
                    <select
                      className="select"
                      value={scope}
                      onChange={(e) => setScope(e.target.value as AchievementScope)}
                    >
                      <option value="project">Completed Project Achievement</option>
                      <option value="daily">Daily Achievement (STAR)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Date</label>
                    <input
                      type="date"
                      className="input"
                      value={achievementDate}
                      onChange={(e) => setAchievementDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Visibility</label>
                    <select
                      className="select"
                      value={visibility}
                      onChange={(e) => setVisibility(e.target.value as VisibilityFlag)}
                    >
                      <option value="portfolio_safe">Portfolio-safe</option>
                      <option value="confidential">Confidential</option>
                    </select>
                  </div>
                </div>

                {scope === 'daily' && (
                  <div
                    style={{
                      padding: '9px 11px',
                      borderRadius: 8,
                      background: 'var(--bg-surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                      marginBottom: 12,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                      Auto-draft STAR strictly from <strong className="mono">{achievementDate}</strong> saved data:
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={draftingStarMode !== null}
                        onClick={() => void handleDraftDailyStar('offline')}
                      >
                        <Wand2 size={12} />{' '}
                        {draftingStarMode === 'offline' ? 'Filling...' : 'Auto-Fill (Offline)'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={draftingStarMode !== null}
                        onClick={() => void handleDraftDailyStar('ai')}
                      >
                        <Sparkles size={12} />{' '}
                        {draftingStarMode === 'ai' ? 'Summarizing...' : 'Summarize Daily (AI)'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="field">
                  <label>
                    Title <span className="field-req">*</span>
                  </label>
                  <input
                    className="input"
                    autoFocus
                    placeholder="e.g., Delivered end-to-end QA for a Web Records System"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label>
                      {scopedProject ? 'Linked Project (Workspace)' : 'Linked Project (Optional)'}
                    </label>
                    {scopedProject ? (
                      <input className="input" value={scopedProject.title} disabled />
                    ) : (
                      <select
                        className="select"
                        value={projectId}
                        onChange={(e) => {
                          setProjectId(e.target.value);
                          const found = projects.find((p) => p.id === e.target.value);
                          if (found && !projectLabel) setProjectLabel(found.title);
                        }}
                      >
                        <option value="">General OJT / External Project</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="field">
                    <label>Display Label (Use generic name if Portfolio-safe)</label>
                    <input
                      className="input"
                      placeholder="e.g., Web-Based Records System"
                      value={projectLabel}
                      onChange={(e) => setProjectLabel(e.target.value)}
                    />
                  </div>
                </div>

                {scope === 'daily' && dailyLogs.length > 0 && (
                  <div className="field">
                    <label>Link to Daily Report Entry (Optional)</label>
                    <select
                      className="select"
                      value={logEntryId}
                      onChange={(e) => setLogEntryId(e.target.value)}
                    >
                      <option value="">None</option>
                      {dailyLogs.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.logDate} — {l.summary.slice(0, 50) || 'Daily Report'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="form-row">
                  <div className="field">
                    <label>Situation</label>
                    <textarea className="textarea" value={situation} onChange={(e) => setSituation(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Task</label>
                    <textarea className="textarea" value={task} onChange={(e) => setTask(e.target.value)} />
                  </div>
                </div>

                <div className="form-row">
                  <div className="field">
                    <label>Action (start with strong verbs)</label>
                    <textarea className="textarea" value={action} onChange={(e) => setAction(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Result (include numbers &amp; impact)</label>
                    <textarea className="textarea" value={result} onChange={(e) => setResult(e.target.value)} />
                  </div>
                </div>

                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Supporting Numbers / Metrics</label>
                  <input
                    className="input"
                    placeholder="e.g., 3 modules · 45 test cases · 12 bugs found & verified"
                    value={metricsNote}
                    onChange={(e) => setMetricsNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
                  {saving ? 'Saving...' : 'Save Achievement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
