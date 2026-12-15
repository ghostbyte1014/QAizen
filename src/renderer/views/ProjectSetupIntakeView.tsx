/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Edit2,
  FileCheck,
  FolderOpen,
  KeyRound,
  Layers,
  Plus,
  Save,
  ShieldAlert,
  Sliders,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ACCESS_STATUSES,
  DOCUMENT_STATUSES,
  MILESTONE_STATUSES,
  TEST_GROUPS,
  type AccessStatus,
  type DocumentStatus,
  type MilestoneStatus,
  type TestGroupId,
} from '@shared/constants';
import type {
  DeletableEntityType,
  DocumentItemRecord,
  IntakeDeliverables,
  MilestoneRecord,
  ProjectWorkspaceData,
} from '@shared/types';

export type SetupIntakeTab = 'scope' | 'modules-roles' | 'docs-intake' | 'timeline';

interface ProjectSetupIntakeViewProps {
  workspace: ProjectWorkspaceData;
  initialTab?: SetupIntakeTab;
  onRefresh: () => Promise<void>;
  onEditProject: () => void;
  onCloneProject: () => void;
  onToggleArchiveProject: () => void;
  onDeleteProject: () => void;
  onRequestDelete: (entityType: DeletableEntityType, id: string) => void;
  onNavigate: (section: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ProjectSetupIntakeView: React.FC<ProjectSetupIntakeViewProps> = ({
  workspace,
  initialTab = 'scope',
  onRefresh,
  onEditProject,
  onCloneProject,
  onToggleArchiveProject,
  onDeleteProject,
  onRequestDelete,
  onNavigate,
  onNotify,
}) => {
  const {
    project,
    modules,
    roles,
    accessItems,
    requirements,
    testCases,
    intake,
    documents,
    milestones,
  } = workspace;

  const [tab, setTab] = useState<SetupIntakeTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Tab 2: Modules, Roles & Access quick-add states
  const [modName, setModName] = useState('');
  const [modDesc, setModDesc] = useState('');
  const [editingModId, setEditingModId] = useState<string | null>(null);

  const [roleName, setRoleName] = useState('');
  const [roleStatus, setRoleStatus] = useState<AccessStatus>('Pending');
  const [roleNotes, setRoleNotes] = useState('');

  const [accessDesc, setAccessDesc] = useState('');
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('Pending');

  // Tab 3: Docs & Intake Questionnaire states
  const [docName, setDocName] = useState('');
  const [docStatus, setDocStatus] = useState<DocumentStatus>('Missing');
  const [docNotes, setDocNotes] = useState('');

  const [systemReadiness, setSystemReadiness] = useState(intake.systemReadiness);
  const [integrationsSummary, setIntegrationsSummary] = useState(intake.integrationsSummary);
  const [reportsDashboardsSummary, setReportsDashboardsSummary] = useState(
    intake.reportsDashboardsSummary,
  );
  const [deliverables, setDeliverables] = useState<IntakeDeliverables>(intake.deliverables);
  const [supportedBrowsersDevices, setSupportedBrowsersDevices] = useState(
    intake.supportedBrowsersDevices,
  );
  const [nonFunctionalScope, setNonFunctionalScope] = useState(intake.nonFunctionalScope);
  const [knownBugsOrSkipped, setKnownBugsOrSkipped] = useState(intake.knownBugsOrSkipped);
  const [buildDeliveryProcess, setBuildDeliveryProcess] = useState(intake.buildDeliveryProcess);
  const [exitCriteria, setExitCriteria] = useState(intake.exitCriteria);
  const [developerContactSla, setDeveloperContactSla] = useState(intake.developerContactSla);
  const [defenseOrSubmissionDate, setDefenseOrSubmissionDate] = useState(
    intake.defenseOrSubmissionDate,
  );
  const [scopeAgreementNotes, setScopeAgreementNotes] = useState(intake.scopeAgreementNotes);
  const [savingIntake, setSavingIntake] = useState(false);

  // Tab 4: Milestones states
  const [msName, setMsName] = useState('');
  const [msDate, setMsDate] = useState('');
  const [msStatus, setMsStatus] = useState<MilestoneStatus>('Upcoming');
  const [msNotes, setMsNotes] = useState('');

  useEffect(() => {
    setSystemReadiness(intake.systemReadiness);
    setIntegrationsSummary(intake.integrationsSummary);
    setReportsDashboardsSummary(intake.reportsDashboardsSummary);
    setDeliverables(intake.deliverables);
    setSupportedBrowsersDevices(intake.supportedBrowsersDevices);
    setNonFunctionalScope(intake.nonFunctionalScope);
    setKnownBugsOrSkipped(intake.knownBugsOrSkipped);
    setBuildDeliveryProcess(intake.buildDeliveryProcess);
    setExitCriteria(intake.exitCriteria);
    setDeveloperContactSla(intake.developerContactSla);
    setDefenseOrSubmissionDate(intake.defenseOrSubmissionDate);
    setScopeAgreementNotes(intake.scopeAgreementNotes);
  }, [project.id, intake.updatedAt]);

  // Live Go / No-Go Readiness Check
  const readiness = useMemo(() => {
    const blockers: Array<{ label: string; fixTab?: SetupIntakeTab; fixSection?: string }> = [];
    const warnings: Array<{ label: string; fixTab?: SetupIntakeTab; fixSection?: string }> = [];

    if (!project.buildVersion.trim()) {
      blockers.push({ label: 'Current build / version is not set.', fixTab: 'scope' });
    }
    if (modules.length === 0) {
      blockers.push({ label: 'No application modules defined yet.', fixTab: 'modules-roles' });
    }
    const pendingAccess = accessItems.filter(
      (a) => a.status === 'Pending' || a.status === 'Blocked',
    );
    if (pendingAccess.length > 0) {
      blockers.push({
        label: `${pendingAccess.length} access / test account item(s) still Pending or Blocked.`,
        fixTab: 'modules-roles',
      });
    }
    const receivedOrPartialDocs = documents.filter(
      (d) => d.status === 'Received' || d.status === 'Partial',
    );
    const missingDocs = documents.filter((d) => d.status === 'Missing');
    if (documents.length > 0 && receivedOrPartialDocs.length === 0) {
      blockers.push({
        label: 'No technical documentation marked Received or Partial yet.',
        fixTab: 'docs-intake',
      });
    } else if (missingDocs.length > 0) {
      warnings.push({
        label: `${missingDocs.length} technical document(s) still Missing.`,
        fixTab: 'docs-intake',
      });
    }

    if (roles.length === 0) {
      warnings.push({ label: 'No user roles defined yet.', fixTab: 'modules-roles' });
    }
    if (!exitCriteria.trim()) {
      warnings.push({ label: 'Pass / exit criteria not filled in yet.', fixTab: 'docs-intake' });
    }
    const unclearReqs = requirements.filter(
      (r) => r.clarityFlag !== 'Clear' || r.openQuestions.trim().length > 0,
    );
    if (unclearReqs.length > 0) {
      warnings.push({
        label: `${unclearReqs.length} requirement(s) have open questions.`,
        fixSection: 'requirements',
      });
    }

    return {
      isGo: blockers.length === 0,
      blockers,
      warnings,
    };
  }, [project.buildVersion, modules, roles, accessItems, documents, exitCriteria, requirements]);

  // Inline toggle of Test Type Groups in Scope
  const handleToggleGroupInScope = async (groupId: TestGroupId) => {
    const exists = project.groupsInScope.includes(groupId);
    if (exists && project.groupsInScope.length <= 1) {
      onNotify('Keep at least one Test Type Group in scope.', true);
      return;
    }
    const nextGroups = exists
      ? project.groupsInScope.filter((g) => g !== groupId)
      : [...project.groupsInScope, groupId];
    try {
      await window.qaizen.projects.update({
        id: project.id,
        groupsInScope: nextGroups,
      });
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update scope.', true);
    }
  };

  // Module / Role / Access handlers
  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modName.trim()) return;
    try {
      if (editingModId) {
        await window.qaizen.modules.update(project.id, {
          id: editingModId,
          name: modName.trim(),
          description: modDesc.trim(),
        });
        onNotify(`Updated module "${modName.trim()}".`);
      } else {
        await window.qaizen.modules.create(project.id, {
          name: modName.trim(),
          description: modDesc.trim(),
        });
        onNotify(`Added module "${modName.trim()}".`);
      }
      setModName('');
      setModDesc('');
      setEditingModId(null);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save module.', true);
    }
  };

  const handleAddRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleName.trim()) return;
    try {
      await window.qaizen.roles.create(project.id, {
        name: roleName.trim(),
        testAccountStatus: roleStatus,
        notes: roleNotes.trim(),
      });
      setRoleName('');
      setRoleNotes('');
      setRoleStatus('Pending');
      await onRefresh();
      onNotify(`Added role "${roleName.trim()}" and linked test account item.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add role.', true);
    }
  };

  const handleAddAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessDesc.trim()) return;
    try {
      await window.qaizen.accessItems.create(project.id, {
        description: accessDesc.trim(),
        status: accessStatus,
      });
      setAccessDesc('');
      setAccessStatus('Pending');
      await onRefresh();
      onNotify('Added access checklist item.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add access item.', true);
    }
  };

  const handleAccessStatusChange = async (id: string, status: AccessStatus) => {
    await window.qaizen.accessItems.update(project.id, { id, status });
    await onRefresh();
  };

  // Docs & Intake handlers
  const handleAddDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName.trim()) return;
    await window.qaizen.intake.saveDocument(project.id, {
      name: docName.trim(),
      status: docStatus,
      notes: docNotes.trim(),
    });
    setDocName('');
    setDocStatus('Missing');
    setDocNotes('');
    await onRefresh();
    onNotify('Added document item.');
  };

  const handleUpdateDocument = async (
    doc: DocumentItemRecord,
    patch: { status?: DocumentStatus; notes?: string },
  ) => {
    await window.qaizen.intake.saveDocument(project.id, {
      id: doc.id,
      name: doc.name,
      status: patch.status ?? doc.status,
      notes: patch.notes ?? doc.notes,
    });
    await onRefresh();
  };

  const handleSaveIntake = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIntake(true);
    try {
      await window.qaizen.intake.save(project.id, {
        systemReadiness,
        integrationsSummary,
        reportsDashboardsSummary,
        deliverables,
        supportedBrowsersDevices,
        nonFunctionalScope,
        knownBugsOrSkipped,
        buildDeliveryProcess,
        exitCriteria,
        developerContactSla,
        defenseOrSubmissionDate,
        scopeAgreementNotes,
      });
      await onRefresh();
      onNotify('Saved QA Intake assessment.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save Intake.', true);
    } finally {
      setSavingIntake(false);
    }
  };

  // Milestones handlers
  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msName.trim()) return;
    await window.qaizen.intake.saveMilestone(project.id, {
      name: msName.trim(),
      targetDate: msDate,
      status: msStatus,
      notes: msNotes.trim(),
    });
    setMsName('');
    setMsDate('');
    setMsStatus('Upcoming');
    setMsNotes('');
    await onRefresh();
    onNotify('Added project milestone.');
  };

  const handleUpdateMilestone = async (
    ms: MilestoneRecord,
    patch: { status?: MilestoneStatus; notes?: string },
  ) => {
    await window.qaizen.intake.saveMilestone(project.id, {
      id: ms.id,
      name: ms.name,
      targetDate: ms.targetDate,
      status: patch.status ?? ms.status,
      notes: patch.notes ?? ms.notes,
    });
    await onRefresh();
  };

  const toggleDeliverable = (key: keyof IntakeDeliverables) => {
    setDeliverables((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Live Go / No-Go Readiness Strip with direct Fix buttons */}
      <div
        className={`alert ${readiness.isGo ? 'alert-success' : 'alert-warn'}`}
        style={{ flexDirection: 'column', gap: 8, marginBottom: 0 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {readiness.isGo ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
            <strong>
              QA Readiness:{' '}
              {readiness.isGo
                ? 'GO — All core prerequisites ready for testing'
                : `NO-GO — ${readiness.blockers.length} blocker(s) need attention before execution`}
            </strong>
          </div>
          <span style={{ fontSize: 12 }}>
            {modules.length} modules · {roles.length} roles ·{' '}
            {documents.filter((d) => d.status === 'Received').length}/{documents.length} docs received
          </span>
        </div>

        {readiness.blockers.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, width: '100%' }}>
            {readiness.blockers.map((b, idx) => (
              <button
                key={idx}
                type="button"
                className="btn btn-sm"
                style={{ fontSize: 11.5 }}
                onClick={() => {
                  if (b.fixTab) setTab(b.fixTab);
                  else if (b.fixSection) onNavigate(b.fixSection);
                }}
              >
                <AlertTriangle size={12} color="var(--kaizen-red)" /> {b.label} <strong>Fix →</strong>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Clear 4-Step Planning Tabs */}
      <div className="tabs" style={{ marginBottom: 0 }}>
        <button
          type="button"
          className={`tab-btn ${tab === 'scope' ? 'active' : ''}`}
          onClick={() => setTab('scope')}
        >
          1. Project Info &amp; Scope ({project.groupsInScope.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'modules-roles' ? 'active' : ''}`}
          onClick={() => setTab('modules-roles')}
        >
          2. Modules, Roles &amp; Access ({modules.length} / {roles.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'docs-intake' ? 'active' : ''}`}
          onClick={() => setTab('docs-intake')}
        >
          3. Docs &amp; Intake Assessment ({documents.filter((d) => d.status === 'Received').length}/{documents.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'timeline' ? 'active' : ''}`}
          onClick={() => setTab('timeline')}
        >
          4. Timeline &amp; Milestones ({milestones.length})
        </button>
      </div>

      {/* TAB 1: Project Info & Test Scope */}
      {tab === 'scope' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                  <Sliders size={16} color="var(--accent)" /> Project Details
                </h3>
                <p className="card-subtitle">
                  {project.purpose || 'Add a short purpose description so reports explain what system is being tested.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void window.qaizen.app.openProjectFolder(project.id)}
                >
                  <FolderOpen size={13} /> Open Local Folder
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={onEditProject}>
                  <Edit2 size={13} /> Edit Project Details
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onCloneProject}
                  title="Start a new build/version cloned from this project (Failed & Blocked carry-over or Full Regression)"
                >
                  <Copy size={13} /> Clone for New Version
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onToggleArchiveProject}
                  title={
                    project.status === 'Archived'
                      ? 'Revert this project back to Active Projects'
                      : 'Archive this project (revertible anytime)'
                  }
                >
                  {project.status === 'Archived' ? (
                    <>
                      <ArchiveRestore size={13} /> Revert from Archive
                    </>
                  ) : (
                    <>
                      <Archive size={13} /> Archive Project
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  onClick={onDeleteProject}
                  title="Move project to the 30-day Recycle Bin (can be reverted within 30 days)"
                >
                  <Trash2 size={13} /> Move to Recycle Bin
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
                gap: 12,
                padding: '12px 14px',
                borderRadius: 8,
                background: 'var(--bg-surface-subtle)',
                border: '1px solid var(--border-subtle)',
                fontSize: 12.5,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Environment</div>
                <strong>{project.environment}</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Current Build / Version</div>
                <strong className="mono">{project.buildVersion || 'Not set'}</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Testing Start Date</div>
                <strong className="mono">{project.startDate || 'Not set'}</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Testing End Date</div>
                <strong className="mono">{project.endDate || project.targetDate || 'Not set'}</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>Status</div>
                <span className="badge badge-accent">{project.status}</span>
              </div>
            </div>

            {project.url && (
              <div style={{ marginTop: 10, fontSize: 12.5 }}>
                <span style={{ color: 'var(--ink-muted)' }}>Target Application URL: </span>
                <span className="mono">{project.url}</span>
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title">
                  Test Type Groups in Scope ({project.groupsInScope.length} of 14 enabled)
                </h3>
                <p className="card-subtitle">
                  Click any group below to include or exclude it from this project&apos;s Test Cases, Coverage Matrix, and Reports.
                </p>
              </div>
            </div>

            <div className="chip-grid">
              {TEST_GROUPS.map((g) => {
                const checked = project.groupsInScope.includes(g.id);
                const tcCount = testCases.filter((tc) => tc.testGroup === g.id).length;
                return (
                  <label
                    key={g.id}
                    className={`chip-check ${checked ? 'checked' : ''}`}
                    style={{ alignItems: 'center' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => void handleToggleGroupInScope(g.id)}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: 12.5 }}>{g.label}</strong>
                        {tcCount > 0 && <span className="badge">{tcCount} TC</span>}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>{g.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Modules, Roles & Access */}
      {tab === 'modules-roles' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="form-row">
            {/* Modules */}
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Layers size={15} color="var(--accent)" /> Application Modules ({modules.length})
                  </h3>
                  <p className="card-subtitle">
                    Feature areas of the system (e.g., Authentication, Checkout, Admin Reports).
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleSaveModule(e)} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                  <input
                    className="input"
                    placeholder="Module name (e.g., User Registration)"
                    value={modName}
                    onChange={(e) => setModName(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!modName.trim()}>
                    <Plus size={14} /> {editingModId ? 'Save' : 'Add'}
                  </button>
                  {editingModId && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setEditingModId(null);
                        setModName('');
                        setModDesc('');
                      }}
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <input
                  className="input"
                  placeholder="Optional short description"
                  value={modDesc}
                  onChange={(e) => setModDesc(e.target.value)}
                />
              </form>

              {modules.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                  No modules added yet. Add your first feature area above.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {modules.map((m) => {
                    const tcCount = testCases.filter((tc) => tc.moduleId === m.id).length;
                    const reqCount = requirements.filter((r) => r.moduleId === m.id).length;
                    return (
                      <div
                        key={m.id}
                        style={{
                          padding: '9px 11px',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600 }}>{m.name}</div>
                          {m.description && (
                            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{m.description}</div>
                          )}
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 3 }}>
                            {reqCount} req · {tcCount} test cases
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: 4 }}
                            onClick={() => {
                              setEditingModId(m.id);
                              setModName(m.name);
                              setModDesc(m.description);
                            }}
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: 4, color: 'var(--kaizen-red)' }}
                            onClick={() => onRequestDelete('module', m.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Roles */}
            <div className="card">
              <div className="card-header">
                <div>
                  <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Users size={15} color="var(--accent)" /> User Roles ({roles.length})
                  </h3>
                  <p className="card-subtitle">
                    Each role automatically creates a test-account row in the Access Checklist below.
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleAddRole(e)} style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                  <input
                    className="input"
                    placeholder="Role name (e.g., Admin, Staff, Customer)"
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                  />
                  <select
                    className="select"
                    style={{ width: 126 }}
                    value={roleStatus}
                    onChange={(e) => setRoleStatus(e.target.value as AccessStatus)}
                  >
                    {ACCESS_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!roleName.trim()}>
                    <Plus size={14} /> Add
                  </button>
                </div>
                <input
                  className="input"
                  placeholder="Optional permissions note"
                  value={roleNotes}
                  onChange={(e) => setRoleNotes(e.target.value)}
                />
              </form>

              {roles.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>No user roles defined yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {roles.map((r) => {
                    const tcCount = testCases.filter((tc) => tc.roleId === r.id).length;
                    return (
                      <div
                        key={r.id}
                        style={{
                          padding: '9px 11px',
                          border: '1px solid var(--border-subtle)',
                          borderRadius: 6,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <strong>{r.name}</strong>
                            <span
                              className={`badge ${
                                r.testAccountStatus === 'Received'
                                  ? 'badge-pass'
                                  : r.testAccountStatus === 'Blocked'
                                    ? 'badge-fail'
                                    : 'badge-blocked'
                              }`}
                            >
                              {r.testAccountStatus}
                            </span>
                          </div>
                          {r.notes && (
                            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                              {r.notes}
                            </div>
                          )}
                          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 2 }}>
                            {tcCount} tagged test cases
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: 4, color: 'var(--kaizen-red)' }}
                          onClick={() => onRequestDelete('role', r.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Access & Setup Checklist */}
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <KeyRound size={15} color="var(--accent)" /> Access &amp; Environment Checklist ({accessItems.length})
                </h3>
                <p className="card-subtitle">
                  Mark items <strong>Received</strong> once test accounts, staging URLs, and seed data are ready.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleAddAccess(e)} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <input
                className="input"
                placeholder="Add access requirement (e.g., Staging VPN, Test API token, Seeded DB)"
                value={accessDesc}
                onChange={(e) => setAccessDesc(e.target.value)}
              />
              <select
                className="select"
                style={{ width: 136 }}
                value={accessStatus}
                onChange={(e) => setAccessStatus(e.target.value as AccessStatus)}
              >
                {ACCESS_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <button type="submit" className="btn btn-primary btn-sm" disabled={!accessDesc.trim()}>
                <Plus size={14} /> Add Item
              </button>
            </form>

            {accessItems.length > 0 && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Access / Setup Item</th>
                      <th style={{ width: 160 }}>Status</th>
                      <th style={{ width: 52 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {accessItems.map((item) => (
                      <tr key={item.id}>
                        <td>{item.description}</td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: '4px 8px', fontSize: 12 }}
                            value={item.status}
                            onChange={(e) =>
                              void handleAccessStatusChange(item.id, e.target.value as AccessStatus)
                            }
                          >
                            {ACCESS_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: 4, color: 'var(--kaizen-red)' }}
                            onClick={() => onRequestDelete('access_item', item.id)}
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
        </div>
      )}

      {/* TAB 3: Docs & Intake Assessment */}
      {tab === 'docs-intake' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <FileCheck size={16} color="var(--accent)" /> Technical Documents Received
                </h3>
                <p className="card-subtitle">
                  Track which specs were provided by the client or team (automatically included in Project PDF Reports).
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleAddDocument(e)}
              style={{ display: 'grid', gridTemplateColumns: '1fr 130px 1fr auto', gap: 8, marginBottom: 14 }}
            >
              <input
                className="input"
                placeholder="Add custom document (e.g., Postman Collection)"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
              />
              <select
                className="select"
                value={docStatus}
                onChange={(e) => setDocStatus(e.target.value as DocumentStatus)}
              >
                {DOCUMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                className="input"
                placeholder="Notes or missing sections..."
                value={docNotes}
                onChange={(e) => setDocNotes(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm" disabled={!docName.trim()}>
                <Plus size={14} /> Add
              </button>
            </form>

            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th style={{ width: 140 }}>Status</th>
                    <th>Notes / Gaps</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <tr key={doc.id}>
                      <td style={{ fontWeight: 600 }}>{doc.name}</td>
                      <td>
                        <select
                          className="select"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          value={doc.status}
                          onChange={(e) =>
                            void handleUpdateDocument(doc, { status: e.target.value as DocumentStatus })
                          }
                        >
                          {DOCUMENT_STATUSES.map((s) => (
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
                          defaultValue={doc.notes}
                          placeholder="Add note..."
                          onBlur={(e) => {
                            if (e.target.value !== doc.notes) {
                              void handleUpdateDocument(doc, { notes: e.target.value });
                            }
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: 4, color: 'var(--kaizen-red)' }}
                          onClick={() => onRequestDelete('document_item', doc.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form className="card" onSubmit={(e) => void handleSaveIntake(e)}>
            <div className="card-header">
              <div>
                <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ClipboardCheck size={16} color="var(--accent)" /> QA Intake Questionnaire &amp; Deliverables
                </h3>
                <p className="card-subtitle">
                  Record agreed QA deliverables, exit criteria, browser matrix, and team communication details.
                </p>
              </div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingIntake}>
                <Save size={14} /> {savingIntake ? 'Saving...' : 'Save Assessment'}
              </button>
            </div>

            <div className="field">
              <label>Required QA Deliverables</label>
              <div className="chip-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {(
                  [
                    ['functionalTesting', 'Functional testing'],
                    ['negativeTesting', 'Negative & validation testing'],
                    ['uiUxTesting', 'UI / UX verification'],
                    ['testCasesAndResults', 'Test cases & execution results'],
                    ['formalBugReports', 'Formal bug reports with severity'],
                    ['retestingRequired', 'Retesting & regression'],
                    ['signedEvaluation', 'Signed QA evaluation required'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className={`chip-check ${deliverables[key] ? 'checked' : ''}`}
                    style={{ padding: '7px 10px' }}
                  >
                    <input
                      type="checkbox"
                      checked={deliverables[key]}
                      onChange={() => toggleDeliverable(key)}
                    />
                    <span style={{ fontSize: 12.5, fontWeight: 500 }}>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Pass / Exit Criteria</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 60 }}
                  placeholder="e.g., Zero Critical/High open bugs; 100% pass on smoke tests"
                  value={exitCriteria}
                  onChange={(e) => setExitCriteria(e.target.value)}
                />
              </div>
              <div className="field">
                <label>System Readiness &amp; Build Delivery Notes</label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 60 }}
                  placeholder="How staging builds are delivered and what is ready now..."
                  value={systemReadiness}
                  onChange={(e) => setSystemReadiness(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>Supported Browsers &amp; Devices</label>
                <input
                  className="input"
                  placeholder="e.g., Chrome/Edge Desktop + Mobile 375px"
                  value={supportedBrowsersDevices}
                  onChange={(e) => setSupportedBrowsersDevices(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Performance, Security, or Accessibility Scope</label>
                <input
                  className="input"
                  placeholder="e.g., Basic RBAC security checks; load testing out of scope"
                  value={nonFunctionalScope}
                  onChange={(e) => setNonFunctionalScope(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field">
                <label>External Integrations &amp; Reports/Dashboards</label>
                <input
                  className="input"
                  placeholder="e.g., Email notifications, CSV export, payment stub"
                  value={integrationsSummary}
                  onChange={(e) => setIntegrationsSummary(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Known Bugs / Out-of-Scope Features to Skip</label>
                <input
                  className="input"
                  placeholder="e.g., Feature X deferred to next release"
                  value={knownBugsOrSkipped}
                  onChange={(e) => setKnownBugsOrSkipped(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row">
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Developer Contact Channel &amp; Reply SLA</label>
                <input
                  className="input"
                  placeholder="e.g., Team chat #qa-dev; replies within 2 hours"
                  value={developerContactSla}
                  onChange={(e) => setDeveloperContactSla(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Scope Agreement Notes</label>
                <input
                  className="input"
                  placeholder="Stakeholder sign-off or special constraints..."
                  value={scopeAgreementNotes}
                  onChange={(e) => setScopeAgreementNotes(e.target.value)}
                />
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: Timeline & Milestones */}
      {tab === 'timeline' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Calendar size={16} color="var(--accent)" /> QA Schedule &amp; Milestones
              </h3>
              <p className="card-subtitle">
                QA Target Date: <strong>{project.targetDate || 'Not set'}</strong>
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Defense / Submission Date:</span>
              <input
                type="date"
                className="input"
                style={{ width: 155, padding: '5px 8px', fontSize: 12 }}
                value={defenseOrSubmissionDate}
                onChange={(e) => {
                  setDefenseOrSubmissionDate(e.target.value);
                  void window.qaizen.intake
                    .save(project.id, { defenseOrSubmissionDate: e.target.value })
                    .then(() => onRefresh());
                }}
              />
            </div>
          </div>

          <form
            onSubmit={(e) => void handleAddMilestone(e)}
            style={{ display: 'grid', gridTemplateColumns: '1fr 145px 135px 1fr auto', gap: 8, marginBottom: 14 }}
          >
            <input
              className="input"
              placeholder="Milestone name (e.g., Build 1.3 Retest Pass)"
              value={msName}
              onChange={(e) => setMsName(e.target.value)}
            />
            <input
              type="date"
              className="input"
              value={msDate}
              onChange={(e) => setMsDate(e.target.value)}
            />
            <select
              className="select"
              value={msStatus}
              onChange={(e) => setMsStatus(e.target.value as MilestoneStatus)}
            >
              {MILESTONE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <input
              className="input"
              placeholder="Notes..."
              value={msNotes}
              onChange={(e) => setMsNotes(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={!msName.trim()}>
              <Plus size={14} /> Add
            </button>
          </form>

          {milestones.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>No milestones added yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th style={{ width: 125 }}>Target Date</th>
                    <th>Milestone</th>
                    <th style={{ width: 145 }}>Status</th>
                    <th>Notes</th>
                    <th style={{ width: 44 }} />
                  </tr>
                </thead>
                <tbody>
                  {milestones.map((ms) => (
                    <tr key={ms.id}>
                      <td className="mono">{ms.targetDate || '—'}</td>
                      <td style={{ fontWeight: 600 }}>{ms.name}</td>
                      <td>
                        <select
                          className="select"
                          style={{ padding: '4px 7px', fontSize: 12 }}
                          value={ms.status}
                          onChange={(e) =>
                            void handleUpdateMilestone(ms, {
                              status: e.target.value as MilestoneStatus,
                            })
                          }
                        >
                          {MILESTONE_STATUSES.map((s) => (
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
                          defaultValue={ms.notes}
                          placeholder="Milestone notes..."
                          onBlur={(e) => {
                            if (e.target.value !== ms.notes) {
                              void handleUpdateMilestone(ms, { notes: e.target.value });
                            }
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: 4, color: 'var(--kaizen-red)' }}
                          onClick={() => onRequestDelete('milestone', ms.id)}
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
    </div>
  );
};
