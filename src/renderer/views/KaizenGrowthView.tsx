/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useMemo, useState } from 'react';
import { Flame, Lightbulb, Plus, Save, Sparkles, Trash2, TrendingUp } from 'lucide-react';
import {
  KAIZEN_IDEA_STATUSES,
  type KaizenIdeaStatus,
  type VisibilityFlag,
} from '@shared/constants';
import type { KaizenIdeaRecord, MyKaizenWorkspaceData } from '@shared/types';

interface KaizenGrowthViewProps {
  myKaizen: MyKaizenWorkspaceData;
  onRefreshMyKaizen: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STARTER_KAIZEN_IDEAS = [
  {
    idea: 'Write the expected result for every test case before running it.',
    reason: 'Judges outcomes against a fixed standard rather than deciding afterward.',
  },
  {
    idea: 'Use a boundary-value checklist (at limit, -1, +1) for every text field.',
    reason: 'Catches truncation and off-by-one validation bugs consistently.',
  },
  {
    idea: 'Annotate bug screenshots with arrows or highlights so the failure is obvious.',
    reason: 'Speeds up developer triage and reduces follow-up questions.',
  },
  {
    idea: 'Ask at least one business-logic question per requirement before designing cases.',
    reason: 'Uncovers acceptance criteria gaps early before execution begins.',
  },
] as const;

function computeStreakDays(dates: string[]): number {
  const unique = Array.from(new Set(dates)).sort().reverse();
  if (unique.length === 0) return 0;
  let streak = 1;
  for (let i = 1; i < unique.length; i++) {
    const prev = new Date(`${unique[i - 1]}T00:00:00Z`).getTime();
    const curr = new Date(`${unique[i]}T00:00:00Z`).getTime();
    if (Math.round((prev - curr) / 86400_000) === 1) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export const KaizenGrowthView: React.FC<KaizenGrowthViewProps> = ({
  myKaizen,
  onRefreshMyKaizen,
  onNotify,
}) => {
  const { dailyLogs, achievements, kaizenIdeas, weeklyReviews, crossProjectTotals } = myKaizen;

  const [tab, setTab] = useState<'growth' | 'ideas' | 'hansei'>('growth');
  const [ideaText, setIdeaText] = useState('');
  const [ideaReason, setIdeaReason] = useState('');
  const [ideaStatus, setIdeaStatus] = useState<KaizenIdeaStatus>('Trying');
  const [ideaFilter, setIdeaFilter] = useState<'all' | KaizenIdeaStatus>('all');

  const today = new Date();
  const weekAgo = new Date(today.getTime() - 6 * 86400_000);
  const [weekStart, setWeekStart] = useState(weekAgo.toISOString().slice(0, 10));
  const [weekEnd, setWeekEnd] = useState(today.toISOString().slice(0, 10));
  const [reviewVis, setReviewVis] = useState<VisibilityFlag>('portfolio_safe');
  const [highlights, setHighlights] = useState('');
  const [whatWentWrong, setWhatWentWrong] = useState('');
  const [doDifferently, setDoDifferently] = useState('');
  const [nextWeekChange, setNextWeekChange] = useState('');
  const [feedbackReceived, setFeedbackReceived] = useState('');
  const [nextWeekGoals, setNextWeekGoals] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const streak = useMemo(
    () => computeStreakDays(dailyLogs.map((l) => l.logDate)),
    [dailyLogs],
  );

  const skillCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of dailyLogs) {
      for (const s of log.skills) map.set(s, (map.get(s) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [dailyLogs]);

  const toolCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of dailyLogs) {
      for (const t of log.tools) map.set(t, (map.get(t) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [dailyLogs]);

  const weekSummaryStats = useMemo(() => {
    const inWeek = dailyLogs.filter((l) => l.logDate >= weekStart && l.logDate <= weekEnd);
    const hrs = inWeek.reduce((s, l) => s + l.hours, 0);
    const uniqueSkills = Array.from(new Set(inWeek.flatMap((l) => l.skills)));
    return { days: inWeek.length, hours: hrs, skills: uniqueSkills };
  }, [dailyLogs, weekStart, weekEnd]);

  const adoptedIdeas = kaizenIdeas.filter((k) => k.status === 'Adopted').length;
  const totalHours = dailyLogs.reduce((sum, l) => sum + l.hours, 0);
  const maxSkillCount = Math.max(1, skillCounts[0]?.[1] ?? 1);
  const projectAchs = achievements.filter((a) => a.scope === 'project').length;
  const dailyAchs = achievements.filter((a) => a.scope === 'daily').length;

  const handleAddIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaText.trim()) return;
    try {
      await window.qaizen.myKaizen.saveKaizenIdea({
        idea: ideaText.trim(),
        reason: ideaReason.trim(),
        status: ideaStatus,
      });
      setIdeaText('');
      setIdeaReason('');
      setIdeaStatus('Trying');
      await onRefreshMyKaizen();
      onNotify('Added Kaizen idea to your personal backlog.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save Kaizen idea.', true);
    }
  };

  const handleAdoptStarter = async (idea: string, reason: string) => {
    await window.qaizen.myKaizen.saveKaizenIdea({ idea, reason, status: 'Trying' });
    await onRefreshMyKaizen();
    onNotify('Added starter idea to your Kaizen Idea Backlog.');
  };

  const handleUpdateIdea = async (idea: KaizenIdeaRecord, patch: Partial<KaizenIdeaRecord>) => {
    await window.qaizen.myKaizen.saveKaizenIdea({
      id: idea.id,
      ideaDate: idea.ideaDate,
      idea: patch.idea ?? idea.idea,
      reason: patch.reason ?? idea.reason,
      status: patch.status ?? idea.status,
      resultNote: patch.resultNote ?? idea.resultNote,
    });
    await onRefreshMyKaizen();
  };

  const handleDeleteIdea = async (id: string) => {
    await window.qaizen.myKaizen.deleteKaizenIdea(id);
    await onRefreshMyKaizen();
    onNotify('Removed Kaizen idea.');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReview(true);
    try {
      await window.qaizen.myKaizen.saveWeeklyReview({
        weekStart,
        weekEnd,
        visibility: reviewVis,
        highlights,
        whatWentWrong,
        doDifferently,
        nextWeekChange,
        feedbackReceived,
        nextWeekGoals,
      });
      setHighlights('');
      setWhatWentWrong('');
      setDoDifferently('');
      setNextWeekChange('');
      setFeedbackReceived('');
      setNextWeekGoals('');
      await onRefreshMyKaizen();
      onNotify(`Saved Weekly Reflection (${weekStart} to ${weekEnd}).`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save weekly review.', true);
    } finally {
      setSavingReview(false);
    }
  };

  const filteredIdeas = kaizenIdeas.filter(
    (k) => ideaFilter === 'all' || k.status === ideaFilter,
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="tabs" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className={`tab-btn ${tab === 'growth' ? 'active' : ''}`}
          onClick={() => setTab('growth')}
        >
          Portfolio Growth
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'ideas' ? 'active' : ''}`}
          onClick={() => setTab('ideas')}
        >
          Kaizen Idea Backlog ({kaizenIdeas.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'hansei' ? 'active' : ''}`}
          onClick={() => setTab('hansei')}
        >
          Weekly Reflection · Hansei ({weeklyReviews.length})
        </button>
      </div>

      {tab === 'growth' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label" style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <Flame size={13} color="var(--kaizen-red)" /> Logging Streak
              </div>
              <div className="kpi-value">
                {streak} day{streak === 1 ? '' : 's'}
              </div>
              <div className="kpi-note">
                {dailyLogs.length} days logged · {totalHours} hrs total
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Cross-Project QA Output</div>
              <div className="kpi-value">{crossProjectTotals.totalTestCases} TCs</div>
              <div className="kpi-note">
                Across {crossProjectTotals.totalProjects} project(s) · {crossProjectTotals.totalBugs} bugs ({crossProjectTotals.totalBugsClosed} closed)
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Portfolio Achievements</div>
              <div className="kpi-value">{achievements.length}</div>
              <div className="kpi-note">
                {projectAchs} completed project · {dailyAchs} daily STAR
              </div>
            </div>

            <div className="kpi-card">
              <div className="kpi-label">Kaizen Ideas Adopted</div>
              <div className="kpi-value" style={{ color: 'var(--status-pass)' }}>
                {adoptedIdeas}
              </div>
              <div className="kpi-note">
                {kaizenIdeas.filter((k) => k.status === 'Trying').length} currently trying · {crossProjectTotals.totalReqGaps} req gaps found
              </div>
            </div>
          </div>

          <div className="form-row">
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <TrendingUp size={15} color="var(--accent)" /> Skills Practiced Matrix
                  </h3>
                  <p className="card-subtitle">Aggregated across all personal Daily Report entries.</p>
                </div>
              </div>
              {skillCounts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  Tag skills on your Daily Report entries to build your portfolio skills matrix.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {skillCounts.map(([skill, count]) => (
                    <div key={skill}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 3 }}>
                        <span>{skill}</span>
                        <strong>
                          {count} day{count === 1 ? '' : 's'}
                        </strong>
                      </div>
                      <div className="progress-bar" style={{ height: 7 }}>
                        <div
                          style={{
                            width: `${(count / maxSkillCount) * 100}%`,
                            background: 'var(--accent)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title">Tools Practiced ({toolCounts.length})</h3>
                  <p className="card-subtitle">Tools logged across all projects and study sessions.</p>
                </div>
              </div>
              {toolCounts.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>No tools logged yet.</div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {toolCounts.map(([tool, count]) => (
                    <span key={tool} className="badge badge-accent">
                      {tool} · {count}×
                    </span>
                  ))}
                </div>
              )}

              <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
                <strong style={{ fontSize: 12.5 }}>Recent Daily Kaizen Improvements</strong>
                {dailyLogs.filter((l) => l.todaysKaizenAction).length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4 }}>
                    No daily Kaizen notes yet.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                    {dailyLogs
                      .filter((l) => l.todaysKaizenAction)
                      .slice(0, 4)
                      .map((l) => (
                        <div
                          key={l.id}
                          style={{
                            padding: '7px 10px',
                            borderRadius: 6,
                            background: 'var(--kaizen-red-soft)',
                            borderLeft: '3px solid var(--kaizen-red)',
                            fontSize: 12.5,
                          }}
                        >
                          <span className="mono" style={{ color: 'var(--ink-muted)', marginRight: 6 }}>
                            {l.logDate}
                          </span>
                          {l.todaysKaizenAction}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'ideas' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Lightbulb size={16} color="var(--kaizen-red)" /> Personal Kaizen Idea Backlog
              </h3>
              <p className="card-subtitle">
                Track small habits and process tweaks across all your QA work — Trying, Adopted, or Dropped.
              </p>
            </div>
            <select
              className="select"
              style={{ width: 140, padding: '5px 8px', fontSize: 12 }}
              value={ideaFilter}
              onChange={(e) => setIdeaFilter(e.target.value as 'all' | KaizenIdeaStatus)}
            >
              <option value="all">All Statuses</option>
              {KAIZEN_IDEA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <form onSubmit={(e) => void handleAddIdea(e)} style={{ marginBottom: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 120px auto', gap: 8 }}>
              <input
                className="input"
                placeholder="Idea (e.g., Check exact limit, -1, +1 for every text input)"
                value={ideaText}
                onChange={(e) => setIdeaText(e.target.value)}
              />
              <input
                className="input"
                placeholder="Why it matters..."
                value={ideaReason}
                onChange={(e) => setIdeaReason(e.target.value)}
              />
              <select
                className="select"
                value={ideaStatus}
                onChange={(e) => setIdeaStatus(e.target.value as KaizenIdeaStatus)}
              >
                {KAIZEN_IDEA_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!ideaText.trim()}>
                <Plus size={14} /> Add Idea
              </button>
            </div>
          </form>

          {kaizenIdeas.length < 2 && (
            <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Sparkles size={13} color="var(--accent)" /> Starter QA Kaizen Ideas (Click to try):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {STARTER_KAIZEN_IDEAS.map((s) => (
                  <button
                    key={s.idea}
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleAdoptStarter(s.idea, s.reason)}
                  >
                    + {s.idea}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredIdeas.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>No Kaizen ideas match this filter.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 100 }}>Date</th>
                    <th>Idea &amp; Reason</th>
                    <th style={{ width: 130 }}>Status</th>
                    <th>Result Note</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {filteredIdeas.map((item) => (
                    <tr key={item.id}>
                      <td className="mono">{item.ideaDate}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.idea}</div>
                        {item.reason && (
                          <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{item.reason}</div>
                        )}
                      </td>
                      <td>
                        <select
                          className="select"
                          style={{ padding: '4px 6px', fontSize: 12 }}
                          value={item.status}
                          onChange={(e) =>
                            void handleUpdateIdea(item, {
                              status: e.target.value as KaizenIdeaStatus,
                            })
                          }
                        >
                          {KAIZEN_IDEA_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          className="input"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          defaultValue={item.resultNote}
                          placeholder="What happened when you tried it?"
                          onBlur={(e) => {
                            if (e.target.value !== item.resultNote) {
                              void handleUpdateIdea(item, { resultNote: e.target.value });
                            }
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: 4, color: 'var(--kaizen-red)' }}
                          onClick={() => void handleDeleteIdea(item.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'hansei' && (
        <div className="form-row">
          <form className="card" onSubmit={(e) => void handleSaveReview(e)}>
            <div className="card-header">
              <div>
                <h3 className="card-title">Weekly Reflection (Hansei)</h3>
                <p className="card-subtitle">
                  Auto-summarizes your selected week across all projects and guides honest reflection.
                </p>
              </div>
            </div>

            <div className="alert alert-info">
              <span>
                In <strong>{weekStart}</strong> to <strong>{weekEnd}</strong>: logged{' '}
                <strong>{weekSummaryStats.days} day(s)</strong> ({weekSummaryStats.hours} hrs) and practiced{' '}
                <strong>{weekSummaryStats.skills.length} skill(s)</strong>.
              </span>
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>Week Start</label>
                <input
                  type="date"
                  className="input"
                  value={weekStart}
                  onChange={(e) => setWeekStart(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Week End</label>
                <input
                  type="date"
                  className="input"
                  value={weekEnd}
                  onChange={(e) => setWeekEnd(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Visibility</label>
                <select
                  className="select"
                  value={reviewVis}
                  onChange={(e) => setReviewVis(e.target.value as VisibilityFlag)}
                >
                  <option value="portfolio_safe">Portfolio-safe</option>
                  <option value="confidential">Confidential</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Highlights of the Week</label>
              <textarea className="textarea" style={{ minHeight: 54 }} value={highlights} onChange={(e) => setHighlights(e.target.value)} />
            </div>
            <div className="field">
              <label>1. What went wrong this week, and what caused it?</label>
              <textarea className="textarea" style={{ minHeight: 54 }} value={whatWentWrong} onChange={(e) => setWhatWentWrong(e.target.value)} />
            </div>
            <div className="field">
              <label>2. What would I do differently?</label>
              <textarea className="textarea" style={{ minHeight: 54 }} value={doDifferently} onChange={(e) => setDoDifferently(e.target.value)} />
            </div>
            <div className="field">
              <label>3. What small change will I try next week?</label>
              <textarea className="textarea" style={{ minHeight: 54 }} value={nextWeekChange} onChange={(e) => setNextWeekChange(e.target.value)} />
            </div>

            <div className="form-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Feedback Received</label>
                <input className="input" value={feedbackReceived} onChange={(e) => setFeedbackReceived(e.target.value)} />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Goals for Next Week</label>
                <input className="input" value={nextWeekGoals} onChange={(e) => setNextWeekGoals(e.target.value)} />
              </div>
            </div>

            <div style={{ marginTop: 14, textAlign: 'right' }}>
              <button type="submit" className="btn btn-primary" disabled={savingReview}>
                <Save size={14} /> {savingReview ? 'Saving...' : 'Save Weekly Review'}
              </button>
            </div>
          </form>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Past Weekly Reflections ({weeklyReviews.length})</h3>
            </div>
            {weeklyReviews.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                No weekly reviews logged yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {weeklyReviews.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-surface-subtle)',
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <strong className="mono">
                        {r.weekStart} → {r.weekEnd}
                      </strong>
                      <span
                        className={`badge ${r.visibility === 'portfolio_safe' ? 'badge-pass' : 'badge-fail'}`}
                      >
                        {r.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}
                      </span>
                    </div>
                    {r.highlights && <p style={{ margin: '0 0 4px' }}><strong>Highlights:</strong> {r.highlights}</p>}
                    {r.whatWentWrong && <p style={{ margin: '0 0 4px' }}><strong>Went wrong:</strong> {r.whatWentWrong}</p>}
                    {r.doDifferently && <p style={{ margin: '0 0 4px' }}><strong>Do differently:</strong> {r.doDifferently}</p>}
                    {r.nextWeekChange && <p style={{ margin: 0 }}><strong>Next week change:</strong> {r.nextWeekChange}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
