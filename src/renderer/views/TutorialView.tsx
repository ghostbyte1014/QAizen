/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  FolderPlus,
  Layers,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { PROJECT_PRESETS } from '@shared/constants';

interface TutorialViewProps {
  hasActiveProject: boolean;
  onNavigate: (section: string) => void;
  onCreateProjectWithPreset: (presetId: string) => void;
  onSeedSample: () => void;
}

export const TutorialView: React.FC<TutorialViewProps> = ({
  hasActiveProject,
  onNavigate,
  onCreateProjectWithPreset,
  onSeedSample,
}) => {
  return (
    <div style={{ maxWidth: 1040, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Intro Card */}
      <div className="card" style={{ padding: '20px 22px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>QAizen Interactive Tutorial &amp; Workflow Guide</h2>
            <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 13 }}>
              Learn how QAizen gives each project an <strong>Isolated QA Workspace</strong>, organizes testing in plain English (<strong>Plan → Do → Check → Act</strong>), and connects every project into your <strong>OJT / Internship MyKaizen Portfolio</strong>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onSeedSample}>
              <Sparkles size={14} /> Try with Fictional Sample Project
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('home')}>
              Open All Projects Hub
            </button>
          </div>
        </div>
      </div>

      {/* Plain-English Explanation of Plan -> Do -> Check -> Act (PDCA) */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 12 }}>
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Layers size={16} color="var(--accent)" /> 1. What Does Plan → Do → Check → Act (PDCA) Mean?
            </h3>
            <p className="card-subtitle">
              In Quality Assurance, continuous improvement follows a simple 4-stage loop (often abbreviated in industry as <strong>PDCA</strong>). QAizen spells out all 4 stages in plain English so you always know what to do next:
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)', marginBottom: 4 }}>
              1. Plan · Prepare &amp; Design
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Define what you are testing before running tests: <strong>Setup &amp; Intake</strong> (scope, modules, user roles, access accounts, readiness docs, timeline), <strong>Requirements</strong>, and <strong>Test Cases</strong>.
            </div>
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)', marginBottom: 4 }}>
              2. Do · Run Tests
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Execute your test cases on a specific build in <strong>Test Runs</strong>, mark each case <strong>Pass / Fail / Blocked</strong>, and click <strong>Create Bug</strong> directly on failures.
            </div>
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)', marginBottom: 4 }}>
              3. Check · Bugs &amp; Reports
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Inspect what passed or failed: track defects with screenshots in <strong>Bugs</strong>, spot untested gaps in the <strong>Coverage Matrix</strong>, and generate a <strong>Project PDF Report</strong>.
            </div>
          </div>

          <div style={{ padding: '12px 14px', borderRadius: 8, background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-subtle)' }}>
            <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--accent)', marginBottom: 4 }}>
              4. Act · Retest &amp; Improve
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              Verify developer fixes in <strong>Retest and Regression</strong> (Close or Reopen bugs) and record reusable takeaways in <strong>Lessons Learned</strong> so future builds improve.
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Project Workspaces vs Two-Level MyKaizen */}
      <div className="form-row">
        <div className="card">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
            <ClipboardCheck size={16} color="var(--accent)" /> 2. Isolated Single-Project Workspaces
          </h3>
          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 0 }}>
            When you click a project card on <strong>All Projects</strong>, QAizen enters <strong>only that project&apos;s isolated workspace</strong>:
          </p>
          <ul style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 12 }}>
            <li><strong>Zero cross-project mix-ups:</strong> The sidebar locks to that single project with a color-coded identity card and top breadcrumb banner on every screen.</li>
            <li><strong>Unified 4-Tab Setup &amp; Intake:</strong> Configure scope/test groups, modules/roles/access, intake readiness docs, and milestones in one clean flow.</li>
            <li><strong>Self-contained folder:</strong> Each project has its own local <code>project.db</code>, <code>evidence/</code>, and <code>exports/</code> folder.</li>
            <li><strong>Exit anytime:</strong> Click <strong>← All Projects &amp; OJT Hub</strong> (or press <code>Ctrl+H</code>) to switch projects safely.</li>
          </ul>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {hasActiveProject ? (
              <>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onNavigate('dashboard')}>
                  Open Project Overview <ArrowRight size={13} />
                </button>
                <button type="button" className="btn btn-sm" onClick={() => onNavigate('setup')}>
                  Setup &amp; Intake
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onCreateProjectWithPreset('web-app')}
              >
                <FolderPlus size={13} /> Create Your First Project
              </button>
            )}
          </div>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
            <TrendingUp size={16} color="var(--kaizen-red)" /> 3. Two-Level MyKaizen (Per-Project + Whole-App OJT)
          </h3>
          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', marginTop: 0 }}>
            MyKaizen works at <strong>both</strong> the individual project level and across the entire application for your OJT / internship documentation:
          </p>
          <ul style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 12 }}>
            <li><strong>Project MyKaizen (Inside a Project):</strong> Write daily QA reports and achievements specifically for the open project—everything automatically syncs to your personal MyKaizen database.</li>
            <li><strong>Whole-App MyKaizen (On All Projects Hub):</strong> Combines <strong>every project&apos;s</strong> daily reports, cross-project QA metrics, STAR achievements, and 1-click <strong>Completed Project Achievements</strong> in one place.</li>
            <li><strong>Combined Accomplishment PDF:</strong> Tested 2 or 3 projects on the same day? Export one merged <strong>Personal Accomplishment PDF</strong> combining all projects and hours for that date.</li>
          </ul>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('daily-log')}>
              <BookOpen size={13} /> Open Daily Reports
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('achievements')}>
              <Award size={13} /> Achievements
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate('kaizen')}>
              <TrendingUp size={13} /> Portfolio Growth
            </button>
          </div>
        </div>
      </div>

      {/* Choose the right QA Project Type */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Briefcase size={15} color="var(--accent)" /> 4. Choosing the Right Project Type
            </h3>
            <p className="card-subtitle">
              QAizen includes 6 project presets that pre-select the best test type groups for your assignment.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Project Type</th>
                <th>Best For</th>
                <th>Pre-selected Test Groups</th>
                <th style={{ width: 110 }} />
              </tr>
            </thead>
            <tbody>
              {PROJECT_PRESETS.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{p.label}</td>
                  <td style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{p.subtitle}</td>
                  <td style={{ fontSize: 12 }}>{p.groups.join(', ')}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onCreateProjectWithPreset(p.id)}
                    >
                      Start
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daily Routine & Confidentiality */}
      <div className="form-row">
        <div className="card">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
            <CheckCircle2 size={15} color="var(--status-pass)" /> 5. Recommended Personal QA Routine
          </h3>
          <ol style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)', margin: 0 }}>
            <li style={{ marginBottom: 6 }}><strong>Morning (2 min):</strong> Pick your project from <strong>All Projects</strong> → check <strong>Setup &amp; Intake Go/No-Go</strong> and <strong>Retest and Regression</strong>.</li>
            <li style={{ marginBottom: 6 }}><strong>During work:</strong> Write Test Cases, run a Test Run, and click <strong>Create Bug</strong> directly on failed cases with copied screenshot evidence.</li>
            <li style={{ marginBottom: 6 }}><strong>End of day (5 min):</strong> Open <strong>Project MyKaizen → Project Daily Reports</strong> (or <strong>Whole-App MyKaizen → Accomplishment Reports</strong> if you tested multiple apps today), tag skills, add 1 Today&apos;s Kaizen improvement, and export your Personal Accomplishment PDF anytime.</li>
            <li style={{ marginBottom: 6 }}><strong>End of week:</strong> Complete a <strong>Weekly Reflection (Hansei)</strong> on Home → <strong>Portfolio Growth &amp; Ideas</strong>.</li>
            <li><strong>Project finished:</strong> Open <strong>Achievements</strong> and click <strong>Import</strong> on your project to generate a <strong>Completed Project Achievement</strong> with real metrics.</li>
          </ol>
        </div>

        <div className="card">
          <h3 className="card-title" style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
            <ShieldCheck size={15} color="var(--accent)" /> 6. Security, Confidentiality &amp; Exports
          </h3>
          <ul style={{ paddingLeft: 18, fontSize: 12.5, color: 'var(--ink-secondary)', marginBottom: 12 }}>
            <li style={{ marginBottom: 5 }}><strong>Windows Security Lock:</strong> Press <code>Ctrl+L</code> anytime to lock QAizen with Windows Hello fingerprint, PIN, or Windows password.</li>
            <li style={{ marginBottom: 5 }}><strong>Mark visibility upfront:</strong> Choose <strong>Portfolio-safe</strong> or <strong>Confidential</strong> when writing each report or achievement.</li>
            <li style={{ marginBottom: 5 }}><strong>Always review PDF previews:</strong> Portfolio-safe flags and masking are aids, not guarantees—confirm all 8 checklist items before saving.</li>
            <li><strong>Optional Groq AI:</strong> Paste your API key in Settings → AI Assistance (encrypted via Windows DPAPI + SHA-256 hash fingerprint); AI stays off per project until consented.</li>
          </ul>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate('reports')}>
            <FileDown size={13} /> Open Reports &amp; PDF Export
          </button>
        </div>
      </div>
    </div>
  );
};
