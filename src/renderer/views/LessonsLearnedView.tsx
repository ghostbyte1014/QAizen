/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { BookMarked, Edit2, Lightbulb, Plus, Search, Shield, ShieldOff, Trash2, X } from 'lucide-react';
import {
  LESSON_CATEGORIES,
  type LessonCategory,
  type VisibilityFlag,
} from '@shared/constants';
import type {
  DeletableEntityType,
  LessonLearnedRecord,
  ProjectWorkspaceData,
} from '@shared/types';

interface LessonsLearnedViewProps {
  workspace: ProjectWorkspaceData;
  openCreateSignal: number;
  onRefresh: () => Promise<void>;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const LessonsLearnedView: React.FC<LessonsLearnedViewProps> = ({
  workspace,
  openCreateSignal,
  onRefresh,
  onRequestDelete,
  onNotify,
}) => {
  const { project, lessonsLearned } = workspace;

  const [selectedId, setSelectedId] = useState<string | null>(lessonsLearned[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LessonLearnedRecord | null>(null);

  // Form
  const [title, setTitle] = useState('');
  const [lessonDate, setLessonDate] = useState(new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<LessonCategory>('Testing Technique');
  const [whatHappened, setWhatHappened] = useState('');
  const [takeaway, setTakeaway] = useState('');
  const [actionToStandardize, setActionToStandardize] = useState('');
  const [visibility, setVisibility] = useState<VisibilityFlag>('portfolio_safe');
  const [saving, setSaving] = useState(false);

  const openNew = React.useCallback(() => {
    setEditing(null);
    setTitle('');
    setLessonDate(new Date().toISOString().slice(0, 10));
    setCategory('Testing Technique');
    setWhatHappened('');
    setTakeaway('');
    setActionToStandardize('');
    setVisibility('portfolio_safe');
    setModalOpen(true);
  }, []);

  useEffect(() => {
    if (openCreateSignal > 0) {
      openNew();
    }
  }, [openCreateSignal, openNew]);

  const openEdit = (item: LessonLearnedRecord) => {
    setEditing(item);
    setTitle(item.title);
    setLessonDate(item.lessonDate);
    setCategory(item.category);
    setWhatHappened(item.whatHappened);
    setTakeaway(item.takeaway);
    setActionToStandardize(item.actionToStandardize);
    setVisibility(item.visibility);
    setModalOpen(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessonsLearned.filter((l) => {
      if (catFilter && l.category !== catFilter) return false;
      if (
        q &&
        !`${l.title} ${l.whatHappened} ${l.takeaway} ${l.actionToStandardize}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [lessonsLearned, catFilter, search]);

  const selected = filtered.find((l) => l.id === selectedId) ?? filtered[0] ?? null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const saved = await window.qaizen.lessons.save(project.id, {
        id: editing?.id,
        lessonDate,
        category,
        title: title.trim(),
        whatHappened,
        takeaway,
        actionToStandardize,
        visibility,
      });
      setSelectedId(saved.id);
      setModalOpen(false);
      await onRefresh();
      onNotify(editing ? 'Updated lesson learned.' : 'Saved lesson learned.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save lesson.', true);
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteToKaizen = async (lesson: LessonLearnedRecord) => {
    const idea = lesson.actionToStandardize.trim() || lesson.takeaway.trim() || lesson.title;
    try {
      await window.qaizen.kaizenIdeas.save(project.id, {
        ideaDate: lesson.lessonDate,
        idea,
        reason: lesson.takeaway || lesson.whatHappened,
        status: 'Trying',
      });
      await onRefresh();
      onNotify('Promoted lesson into your Kaizen Idea Backlog.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not promote to Kaizen.', true);
    }
  };

  return (
    <>
      <div className="split-view">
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
                  placeholder="Search lessons..."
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
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
            >
              <option value="">All Categories</option>
              {LESSON_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="split-list-items">
            {filtered.length === 0 ? (
              <div className="empty-state" style={{ padding: 28 }}>
                <BookMarked size={28} color="var(--ink-muted)" />
                <p>Capture takeaways from each build or sprint so the next QA cycle (Plan → Do → Check → Act) gets stronger.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
                  <Plus size={14} /> Add Lesson Learned
                </button>
              </div>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`list-row ${selected?.id === item.id ? 'selected' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <div className="list-row-top">
                    <span className="badge badge-accent">{item.category}</span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      {item.lessonDate}
                    </span>
                  </div>
                  <div className="list-row-title">{item.title}</div>
                  <div className="list-row-meta">
                    <span
                      className={`badge ${item.visibility === 'portfolio_safe' ? 'badge-pass' : 'badge-fail'}`}
                    >
                      {item.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="split-detail">
          {!selected ? (
            <div className="empty-state">
              <h3>Act · Lessons Learned &amp; Improvements</h3>
              <p>Standardize what worked and prevent recurring defects in the next QA cycle.</p>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <div>
                  <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                    <span className="badge badge-accent">{selected.category}</span>
                    <span className="mono badge">{selected.lessonDate}</span>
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

                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handlePromoteToKaizen(selected)}
                  >
                    <Lightbulb size={13} /> To Kaizen Backlog
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => openEdit(selected)}>
                    <Edit2 size={13} /> Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => onRequestDelete('lesson_learned', selected.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>What Happened</strong>
                {selected.whatHappened ? (
                  <div className="pre-text">{selected.whatHappened}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div style={{ marginBottom: 14 }}>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Key Takeaway</strong>
                {selected.takeaway ? (
                  <div className="pre-text">{selected.takeaway}</div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>

              <div>
                <strong style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  Action to Standardize (for next Plan → Do → Check → Act cycle)
                </strong>
                {selected.actionToStandardize ? (
                  <div
                    className="pre-text"
                    style={{
                      background: 'var(--accent-soft)',
                      borderColor: 'var(--border-subtle)',
                      borderLeft: '4px solid var(--accent)',
                    }}
                  >
                    {selected.actionToStandardize}
                  </div>
                ) : (
                  <div style={{ marginTop: 4 }}>
                    <span className="to-fill-cue">To fill in</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editing ? 'Edit Lesson Learned' : 'Add Lesson Learned'}</h3>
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
                    placeholder="e.g., Always test whitespace-only input on required fields"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="form-row-3">
                  <div className="field">
                    <label>Date</label>
                    <input
                      type="date"
                      className="input"
                      value={lessonDate}
                      onChange={(e) => setLessonDate(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select
                      className="select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as LessonCategory)}
                    >
                      {LESSON_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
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
                <div className="field">
                  <label>What Happened</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 62 }}
                    value={whatHappened}
                    onChange={(e) => setWhatHappened(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Key Takeaway</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 62 }}
                    value={takeaway}
                    onChange={(e) => setTakeaway(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>Action to Standardize (for next sprint / build)</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 58 }}
                    value={actionToStandardize}
                    onChange={(e) => setActionToStandardize(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={!title.trim() || saving}>
                  {saving ? 'Saving...' : 'Save Lesson'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
