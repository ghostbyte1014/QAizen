/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useState } from 'react';
import { X } from 'lucide-react';
import {
  PROJECT_ENVIRONMENTS,
  PROJECT_PRESETS,
  PROJECT_STATUSES,
  TEST_GROUPS,
  type ProjectEnvironment,
  type ProjectStatus,
  type TestGroupId,
} from '@shared/constants';
import type { CreateProjectInput, ProjectSummary } from '@shared/types';

interface ProjectModalProps {
  open: boolean;
  initial?: ProjectSummary | null;
  initialPresetId?: string | null;
  onClose: () => void;
  onSubmit: (data: CreateProjectInput) => Promise<void>;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  open,
  initial,
  initialPresetId = null,
  onClose,
  onSubmit,
}) => {
  const initialPreset =
    PROJECT_PRESETS.find((p) => p.id === initialPresetId) ?? PROJECT_PRESETS[0];

  const [selectedPreset, setSelectedPreset] = useState<string>(
    initial ? 'custom' : initialPreset.id,
  );
  const [title, setTitle] = useState(initial?.title ?? '');
  const [purpose, setPurpose] = useState(initial?.purpose ?? '');
  const [environment, setEnvironment] = useState<ProjectEnvironment>(
    initial?.environment ?? initialPreset.defaultEnvironment,
  );
  const [url, setUrl] = useState(initial?.url ?? '');
  const [buildVersion, setBuildVersion] = useState(initial?.buildVersion ?? '1.0');
  const [startDate, setStartDate] = useState(
    initial?.startDate ?? (initial ? '' : new Date().toISOString().slice(0, 10)),
  );
  const [endDate, setEndDate] = useState(initial?.endDate || initial?.targetDate || '');
  const [status, setStatus] = useState<ProjectStatus>(initial?.status ?? 'Active');
  const [groups, setGroups] = useState<TestGroupId[]>(
    initial?.groupsInScope ?? [...initialPreset.groups],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const applyPreset = (presetId: string) => {
    setSelectedPreset(presetId);
    const preset = PROJECT_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setGroups([...preset.groups]);
      if (!initial) {
        setEnvironment(preset.defaultEnvironment);
      }
    }
  };

  const toggleGroup = (id: TestGroupId) => {
    setSelectedPreset('custom');
    setGroups((prev) =>
      prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Project title is required.');
      return;
    }
    if (groups.length === 0) {
      setError('Select at least one Test Type Group in scope.');
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setError('Testing End Date cannot be earlier than Testing Start Date.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        purpose: purpose.trim(),
        environment,
        url: url.trim(),
        buildVersion: buildVersion.trim(),
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        targetDate: endDate.trim(),
        status,
        groupsInScope: groups,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{initial ? 'Edit Project Settings' : 'Create New QA Project'}</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 1 }}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            {!initial && (
              <div className="field">
                <label>QA Project Type (Pre-selects recommended Test Type Groups)</label>
                <div className="chip-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                  {PROJECT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={`chip-check ${selectedPreset === preset.id ? 'checked' : ''}`}
                      style={{ textAlign: 'left', flexDirection: 'column', gap: 2 }}
                      onClick={() => applyPreset(preset.id)}
                    >
                      <strong style={{ fontSize: 12.5 }}>{preset.label}</strong>
                      <span style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
                        {preset.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field">
              <label>
                Project Title <span className="field-req">*</span>
              </label>
              <input
                className="input"
                autoFocus
                placeholder="e.g., Resident Records Web App"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Purpose / Description</label>
              <textarea
                className="textarea"
                style={{ minHeight: 60 }}
                placeholder="What system is being tested and what is the QA goal?"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
              />
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>Environment</label>
                <select
                  className="select"
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as ProjectEnvironment)}
                >
                  {PROJECT_ENVIRONMENTS.map((env) => (
                    <option key={env} value={env}>
                      {env}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Current Build / Version</label>
                <input
                  className="input"
                  placeholder="e.g., 1.2 or sprint-4"
                  value={buildVersion}
                  onChange={(e) => setBuildVersion(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Project Status</label>
                <select
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                >
                  {PROJECT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row-3">
              <div className="field">
                <label>Testing Start Date</label>
                <input
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Testing End Date</label>
                <input
                  type="date"
                  className="input"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Application URL (Optional)</label>
                <input
                  className="input"
                  placeholder="https://staging.example.local"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label>Test Type Groups in Scope ({groups.length} selected)</label>
              <div className="chip-grid">
                {TEST_GROUPS.map((g) => {
                  const checked = groups.includes(g.id);
                  return (
                    <label key={g.id} className={`chip-check ${checked ? 'checked' : ''}`}>
                      <input type="checkbox" checked={checked} onChange={() => toggleGroup(g.id)} />
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12.5 }}>{g.label}</div>
                        <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>{g.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : initial ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
