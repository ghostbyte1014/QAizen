/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPYRIGHT_NOTICE, TERMS_VERSION, TEST_GROUPS } from '@shared/constants';
import { COPYRIGHT_STATEMENT, TERMS_SECTIONS } from '@shared/legal';
import { protectPdfBufferWithPassword } from '../src/main/providers/shareDelivery';
import { isEncryptedBuffer } from '../src/main/security/dataVault';
import { signRoleAuthorizationKey } from '../src/main/security/roleAuth';
import type { OsCryptoBridge } from '../src/main/security/secretStore';
import type { AuthProvider, WindowsAuthAvailability } from '../src/main/security/windowsAuth';
import {
  MAX_STORED_IMAGE_DIM,
  optimizeAttachedImage,
  type ElectronNativeImageModule,
} from '../src/main/storage/mediaCache';
import { AddressService } from '../src/main/services/addressService';
import {
  buildDailyExportHtml,
  buildDateRangeOrAchievementExportHtml,
  buildGlobalDailyExportHtml,
  buildProjectExportHtml,
} from '../src/main/services/exportService';
import { QaizenService } from '../src/main/services/qaizenService';
import type { AuthVerifyResult } from '@shared/types';

class MockWindowsAuth implements AuthProvider {
  public nextResult: AuthVerifyResult = {
    verified: true,
    method: 'windows_hello',
    code: 'verified',
    message: 'Mock Windows Security verified.',
  };
  public verifyCalls = 0;

  async checkAvailability(): Promise<WindowsAuthAvailability> {
    return {
      supported: true,
      windowsHelloAvailable: true,
      availabilityLabel: 'Windows Hello (Fingerprint / PIN / Password) available',
    };
  }

  async verify(_reason: string): Promise<AuthVerifyResult> {
    this.verifyCalls++;
    return this.nextResult;
  }
}

describe('QAizen Phase 1 Backend & Security', () => {
  let tmpDir: string;
  let mockAuth: MockWindowsAuth;
  let service: QaizenService;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qaizen-test-'));
    mockAuth = new MockWindowsAuth();
    service = new QaizenService(tmpDir, mockAuth);
    await service.init();
  });

  afterEach(() => {
    service.closeAll();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('uses Ghostbyte for copyright notices, excludes app name from copyright claim, and keeps fixed 14 test groups', () => {
    const allLegalText = [
      COPYRIGHT_NOTICE,
      ...COPYRIGHT_STATEMENT,
      ...TERMS_SECTIONS.flatMap((s) => [...s.paragraphs, ...(s.bullets ?? [])]),
    ].join(' ');
    expect(allLegalText).toContain('Ghostbyte');
    expect(allLegalText).not.toMatch(/John\s+Christian|Gabriel/i);
    expect(allLegalText).not.toContain('templates, name, and artwork');
    expect(allLegalText).toContain('MIT License');
    expect(TERMS_VERSION).toBe('1.0-mit');

    expect(TEST_GROUPS.map((g) => g.id)).toEqual([
      'Frontend-UI',
      'Functional',
      'Backend',
      'API',
      'Database',
      'Negative-Validation',
      'Security',
      'Compatibility',
      'Usability',
      'Accessibility',
      'Performance',
      'Integration',
      'Smoke-Regression',
      'Documentation-Review',
    ]);
  });

  it('enforces Windows Security lock on startup and blocks data access until verified', async () => {
    const initial = service.getAppState();
    expect(initial.auth.requireWindowsAuth).toBe(true);
    expect(initial.auth.isLocked).toBe(true);

    // Data access must reject while locked
    await expect(service.listProjects()).rejects.toThrow(/AUTH_REQUIRED/);
    await expect(service.createProject({ title: 'Blocked Project' })).rejects.toThrow(/AUTH_REQUIRED/);

    // Cancelled Windows Security prompt keeps app locked
    mockAuth.nextResult = {
      verified: false,
      method: 'windows_hello',
      code: 'canceled',
      message: 'Cancelled by user.',
    };
    const canceled = await service.unlock();
    expect(canceled.result.verified).toBe(false);
    expect(canceled.state.auth.isLocked).toBe(true);

    // Verified Windows Security prompt unlocks app
    mockAuth.nextResult = {
      verified: true,
      method: 'windows_hello',
      code: 'verified',
      message: 'Verified.',
    };
    const unlocked = await service.unlock();
    expect(unlocked.result.verified).toBe(true);
    expect(unlocked.state.auth.isLocked).toBe(false);
    expect(unlocked.state.auth.lastUnlockedAt).toBeTruthy();

    // Disabling lock requires fresh verification
    mockAuth.nextResult = {
      verified: false,
      method: 'windows_hello',
      code: 'canceled',
      message: 'Cancelled.',
    };
    const denyDisable = await service.setAuthConfig({ requireWindowsAuth: false });
    expect(denyDisable.updated).toBe(false);
    expect(denyDisable.state.auth.requireWindowsAuth).toBe(true);

    // Re-locking blocks data access again
    const locked = service.lock();
    expect(locked.auth.isLocked).toBe(true);
    await expect(service.listProjects()).rejects.toThrow(/AUTH_REQUIRED/);
  });

  it('records first-run Terms acceptance and persists across restarts', async () => {
    await service.unlock();
    expect(service.getAppState().termsNeedsAcceptance).toBe(true);

    const accepted = service.acceptTerms();
    expect(accepted.termsNeedsAcceptance).toBe(false);
    expect(accepted.termsAcceptedVersion).toBe(TERMS_VERSION);
    expect(accepted.termsAcceptedAt).toBeTruthy();

    service.closeAll();
    const restarted = new QaizenService(tmpDir, mockAuth);
    await restarted.init();
    expect(restarted.getAppState().termsNeedsAcceptance).toBe(false);
    expect(restarted.getAppState().termsAcceptedVersion).toBe(TERMS_VERSION);
    restarted.closeAll();
  });

  it('creates on-disk layout, enforces validation, never reuses IDs, and preserves data across restarts', async () => {
    await service.unlock();
    service.acceptTerms();

    // Validation errors on empty titles
    await expect(service.createProject({ title: '   ' })).rejects.toThrow(/required/i);

    const project = await service.createProject({
      title: 'Resident Portal QA',
      purpose: 'Verify core workflows',
      buildVersion: '1.0.0',
    });

    // Verify Section 7.3 on-disk layout
    expect(fs.existsSync(path.join(project.folderPath, 'project.db'))).toBe(true);
    expect(fs.existsSync(path.join(project.folderPath, 'notes'))).toBe(true);
    expect(fs.existsSync(path.join(project.folderPath, 'evidence'))).toBe(true);
    expect(fs.existsSync(path.join(project.folderPath, 'exports', 'daily'))).toBe(true);
    expect(fs.existsSync(path.join(project.folderPath, 'exports', 'project'))).toBe(true);

    // Modules & Roles (+ auto Access Checklist item)
    const mod = await service.createModule(project.id, { name: 'Auth' });
    const { role, accessItem } = await service.createRole(project.id, { name: 'Admin' });
    expect(accessItem.roleId).toBe(role.id);
    expect(accessItem.description).toContain('Admin');

    // Syncs status from Access Item back to Role
    await service.updateAccessItem(project.id, { id: accessItem.id, status: 'Received' });

    // Requirement + Test Cases + Never-reused IDs
    const req = await service.createRequirement(project.id, {
      moduleId: mod.id,
      title: 'Admin login flow',
    });
    expect(req.id).toBe('REQ-001');

    const tc1 = await service.createTestCase(project.id, {
      title: 'Valid Admin login succeeds',
      moduleId: mod.id,
      roleId: role.id,
      requirementId: req.id,
      testGroup: 'Functional',
      steps: '1. Go to /login\n2. Submit valid Admin creds',
      expectedResult: 'Redirects to Admin dashboard',
    });
    expect(tc1.id).toBe('TC-001');

    // Delete impact warns about linked records
    const impact = await service.getDeleteImpact(project.id, 'module', mod.id);
    expect(impact.warnings.length).toBeGreaterThanOrEqual(2);

    // Soft delete -> Trash -> Restore -> Purge -> Next ID must NOT reuse TC-001
    await service.softDelete(project.id, 'test_case', tc1.id);
    let ws = await service.loadWorkspace(project.id);
    expect(ws.testCases.length).toBe(0);
    expect(ws.trash.some((t) => t.id === 'TC-001')).toBe(true);

    await service.restoreFromTrash(project.id, 'test_case', tc1.id);
    ws = await service.loadWorkspace(project.id);
    expect(ws.testCases.length).toBe(1);

    await service.softDelete(project.id, 'test_case', tc1.id);
    await service.purgeFromTrash(project.id, 'test_case', tc1.id);

    const tc2 = await service.createTestCase(project.id, {
      title: 'Invalid password shows error',
      moduleId: mod.id,
      roleId: role.id,
      requirementId: req.id,
      testGroup: 'Negative-Validation',
    });
    expect(tc2.id).toBe('TC-002'); // TC-001 is NEVER reused!

    const tcCopy = await service.duplicateTestCase(project.id, tc2.id);
    expect(tcCopy.id).toBe('TC-003');
    expect(tcCopy.title).toContain('(Copy)');

    // Test Run & Bug Creation from Failed Case
    const run = await service.createTestRun(project.id, {
      buildVersion: '1.0.0',
      runDate: '2026-12-14',
      runType: 'smoke',
      testCaseIds: [tc2.id, tcCopy.id],
    });
    expect(run.id).toBe('RUN-001');

    const failRes = await service.setTestResult(project.id, {
      runId: run.id,
      testCaseId: tc2.id,
      result: 'fail',
      actualNote: 'Returned 500 Internal Server Error',
    });
    expect(failRes.result).toBe('fail');

    const bug = await service.createBug(project.id, {
      title: '[Auth] Login throws 500 on wrong password',
      testCaseId: tc2.id,
      testRunId: run.id,
      moduleId: mod.id,
      testGroup: 'Negative-Validation',
      severity: 'Critical',
      priority: 'P1',
      status: 'New',
    });
    expect(bug.id).toBe('BUG-001');

    // Evidence copying into local project evidence/ folder
    const externalFile = path.join(tmpDir, 'sample-screenshot.png');
    fs.writeFileSync(externalFile, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const attached = await service.attachEvidenceFiles(
      project.id,
      'bug',
      bug.id,
      [externalFile],
      '500 error screenshot',
      true,
    );
    expect(attached.length).toBe(1);
    expect(attached[0].storedRelPath).toMatch(/^evidence\/BUG-001\//);
    const copiedAbsPath = await service.resolveEvidenceAbsolutePath(project.id, attached[0].id);
    expect(fs.existsSync(copiedAbsPath)).toBe(true);

    const preview = await service.getEvidencePreview(project.id, attached[0].id);
    expect(preview.dataUrl).toMatch(/^data:image\/png;base64,/);

    // Removing evidence removes copy but never touches original external file
    await service.removeEvidence(project.id, attached[0].id);
    expect(fs.existsSync(copiedAbsPath)).toBe(false);
    expect(fs.existsSync(externalFile)).toBe(true);

    // Close & reload from disk to prove SQLite persistence
    service.closeAll();
    const reopened = new QaizenService(tmpDir, mockAuth);
    await reopened.init();
    await reopened.unlock();
    const reloaded = await reopened.loadWorkspace(project.id);
    expect(reloaded.project.title).toBe('Resident Portal QA');
    expect(reloaded.roles[0].testAccountStatus).toBe('Received');
    expect(reloaded.testCases.map((c) => c.id)).toEqual(['TC-002', 'TC-003']);
    expect(reloaded.bugs[0].id).toBe('BUG-001');
    expect(reloaded.testResults.find((r) => r.testCaseId === 'TC-002')?.result).toBe('fail');
    reopened.closeAll();
  });

  it('seeds fictional sample project cleanly', async () => {
    await service.unlock();
    const sample = await service.seedSampleProject();
    const ws = await service.loadWorkspace(sample.id);
    expect(ws.modules.length).toBe(3);
    expect(ws.roles.length).toBe(3);
    expect(ws.requirements.length).toBe(3);
    expect(ws.testCases.length).toBe(8);
    expect(ws.testRuns.length).toBe(1);
    expect(ws.bugs.length).toBe(3);
    expect(ws.dailyLogs.length).toBe(1);
    expect(ws.achievements.length).toBe(1);
    expect(ws.kaizenIdeas.length).toBe(2);
  });

  it('supports Phase 2 Daily Log, auto metrics, Achievements, Kaizen ideas, and Weekly Hansei', async () => {
    await service.unlock();
    const project = await service.createProject({ title: 'Phase 2 Verification' });
    const today = new Date().toISOString().slice(0, 10);

    const tc = await service.createTestCase(project.id, {
      title: 'Check invalid email rejection',
      testGroup: 'Negative-Validation',
    });
    const run = await service.createTestRun(project.id, {
      buildVersion: '2.0',
      runDate: today,
      runType: 'regression',
      testCaseIds: [tc.id],
    });
    await service.setTestResult(project.id, {
      runId: run.id,
      testCaseId: tc.id,
      result: 'fail',
      actualNote: 'Accepted invalid email',
    });
    await service.createBug(project.id, {
      title: 'Invalid email accepted',
      severity: 'High',
      testCaseId: tc.id,
      testRunId: run.id,
    });

    const metrics = await service.getDailyMetrics(project.id, today);
    expect(metrics.testCasesWritten).toBe(1);
    expect(metrics.testCasesExecuted).toBe(1);
    expect(metrics.failed).toBe(1);
    expect(metrics.bugsHigh).toBe(1);

    const log = await service.saveDailyLog(project.id, {
      logDate: today,
      buildVersion: '2.0',
      hours: 7.5,
      visibility: 'portfolio_safe',
      summary: 'Tested email validation rules.',
      workCompleted: [
        { testGroup: 'Negative-Validation', whatIDid: 'Ran email format checks', output: '1 bug logged' },
      ],
      todaysKaizenAction: 'Test unicode emails too',
      todaysKaizenWhy: 'Catches regex edge cases',
      skills: ['Negative testing', 'Bug reporting'],
      tools: ['Browser developer tools'],
    });
    expect(log.visibility).toBe('portfolio_safe');

    const ach = await service.saveAchievement(project.id, {
      logEntryId: log.id,
      achievementDate: today,
      title: 'Caught email validation bypass',
      action: 'Executed negative email tests',
      result: 'Logged 1 High severity bug before release',
      visibility: 'portfolio_safe',
    });
    expect(ach.logEntryId).toBe(log.id);

    const idea = await service.saveKaizenIdea(project.id, {
      idea: 'Keep a standard negative input cheat sheet',
      reason: 'Faster boundary coverage',
      status: 'Adopted',
    });
    expect(idea.status).toBe('Adopted');

    const review = await service.saveWeeklyReview(project.id, {
      weekStart: today,
      weekEnd: today,
      highlights: 'Completed regression cycle',
      whatWentWrong: 'Late staging access',
      doDifferently: 'Check access checklist on Day 1',
      nextWeekChange: 'Automate checklist review',
    });
    expect(review.whatWentWrong).toBe('Late staging access');
  });

  it('enforces Phase 3 Portfolio-safe exclusion, redaction, and read-only PDF export generation', async () => {
    await service.unlock();
    const project = await service.createProject({
      title: 'Acme Secret Client Portal',
      url: 'https://internal.acme-secret.local/admin',
      buildVersion: '3.1',
    });
    const today = '2026-12-14';

    // Confidential daily log must be rejected in Portfolio-safe daily export
    await service.saveDailyLog(project.id, {
      logDate: '2026-12-13',
      visibility: 'confidential',
      summary: 'Secret client details for Acme Corp',
    });

    const safeLog = await service.saveDailyLog(project.id, {
      logDate: today,
      visibility: 'portfolio_safe',
      summary: 'Tested portal at https://internal.acme-secret.local with admin@acme.com for Acme Corp',
    });

    // Add both Confidential and Portfolio-safe achievements
    await service.saveAchievement(project.id, {
      logEntryId: safeLog.id,
      achievementDate: today,
      title: 'CONFIDENTIAL_ACHIEVEMENT_DO_NOT_LEAK',
      result: 'Internal secret',
      visibility: 'confidential',
    });
    await service.saveAchievement(project.id, {
      logEntryId: safeLog.id,
      achievementDate: today,
      title: 'Sanitized Portfolio Achievement',
      result: 'Found 4 defects on https://internal.acme-secret.local',
      visibility: 'portfolio_safe',
    });

    const wsBefore = await service.loadWorkspace(project.id);
    const metrics = await service.getDailyMetrics(project.id, today);

    // Rejects exporting a confidential daily log in Portfolio-safe mode
    expect(() =>
      buildDailyExportHtml(wsBefore, metrics, {
        logDate: '2026-12-13',
        authorName: 'Ghostbyte',
        audience: 'portfolio_safe',
        evidenceMode: 'exclude',
        includePlanTomorrow: false,
        includeFooterCredit: true,
        maskTerms: ['Acme Corp'],
      }),
    ).toThrow(/Confidential/i);

    // Portfolio-safe Daily Export excludes confidential achievement and masks URL, email, and custom term
    const dailyPreview = buildDailyExportHtml(wsBefore, metrics, {
      logDate: today,
      authorName: 'Ghostbyte',
      audience: 'portfolio_safe',
      evidenceMode: 'exclude',
      includePlanTomorrow: false,
      includeFooterCredit: true,
      maskTerms: ['Acme Corp'],
      genericProjectLabel: 'Web Records System',
    });

    expect(dailyPreview.suggestedFilename).toBe('Daily_2026-12-14_portfolio.pdf');
    expect(dailyPreview.excludedConfidentialCount).toBe(1);
    expect(dailyPreview.redactionsApplied).toBeGreaterThanOrEqual(4);
    expect(dailyPreview.html).not.toContain('CONFIDENTIAL_ACHIEVEMENT_DO_NOT_LEAK');
    expect(dailyPreview.html).not.toContain('admin@acme.com');
    expect(dailyPreview.html).not.toContain('https://internal.acme-secret.local');
    expect(dailyPreview.html).not.toContain('Acme Corp');
    expect(dailyPreview.html).toContain('Web Records System');

    // Portfolio-safe Project Report excludes real project name/URL & confidential items
    const projectPreview = buildProjectExportHtml(wsBefore, {
      authorName: 'Ghostbyte',
      audience: 'portfolio_safe',
      detailLevel: 'summary',
      evidenceMode: 'exclude',
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: true,
        requirements: true,
        coverageMatrix: true,
        testCases: true,
        testRuns: true,
        bugs: true,
        retestResults: true,
        lessonsAndKaizen: true,
        signOff: true,
      },
      includeFooterCredit: true,
      maskTerms: ['Acme Corp'],
      genericProjectLabel: 'Enterprise Web Portal',
    });

    expect(projectPreview.suggestedFilename).toMatch(/_portfolio\.pdf$/);
    expect(projectPreview.excludedConfidentialCount).toBe(2); // 1 confidential log + 1 confidential achievement
    expect(projectPreview.html).not.toContain('Acme Secret Client Portal');
    expect(projectPreview.html).not.toContain('CONFIDENTIAL_ACHIEVEMENT_DO_NOT_LEAK');
    expect(projectPreview.html).not.toContain('https://internal.acme-secret.local');

    // Exporting must never modify project data (Section 12.8)
    const wsAfter = await service.loadWorkspace(project.id);
    expect(wsAfter.dailyLogs.length).toBe(wsBefore.dailyLogs.length);
    expect(wsAfter.achievements.length).toBe(wsBefore.achievements.length);
    expect(wsAfter.project.title).toBe('Acme Secret Client Portal');
  });

  it('supports Phase 4-5 Intake, default Documents checklist, Milestones, Lessons Learned, and Portfolio-safe lesson filtering', async () => {
    await service.unlock();
    const project = await service.createProject({ title: 'Intake Readiness Test' });
    let ws = await service.loadWorkspace(project.id);

    // Default 7 technical documents seeded automatically on project creation
    expect(ws.documents.length).toBe(7);
    expect(ws.documents.every((d) => d.status === 'Missing')).toBe(true);

    // Save Intake answers & deliverables
    const updatedIntake = await service.saveIntake(project.id, {
      systemReadiness: 'Staging live',
      exitCriteria: 'Zero Critical/High open bugs',
      deliverables: { signedEvaluation: true },
      supportedBrowsersDevices: 'Chrome & Edge Desktop',
    });
    expect(updatedIntake.deliverables.signedEvaluation).toBe(true);
    expect(updatedIntake.exitCriteria).toBe('Zero Critical/High open bugs');

    // Update a document item & add a milestone
    const firstDoc = ws.documents[0];
    await service.saveDocumentItem(project.id, {
      id: firstDoc.id,
      name: firstDoc.name,
      status: 'Received',
      notes: 'Uploaded v1.0 SRS',
    });

    const ms = await service.saveMilestone(project.id, {
      name: 'UAT Sign-off',
      targetDate: '2026-12-20',
      status: 'In Progress',
      notes: 'Pending final retest',
    });
    expect(ms.name).toBe('UAT Sign-off');

    // Add both Confidential and Portfolio-safe Lessons Learned
    await service.saveLessonLearned(project.id, {
      category: 'Environment & Setup',
      title: 'CONFIDENTIAL_LESSON_SECRET',
      takeaway: 'Do not include in portfolio export',
      visibility: 'confidential',
    });
    await service.saveLessonLearned(project.id, {
      category: 'Testing Technique',
      title: 'Always verify whitespace trimming',
      takeaway: 'Prevents empty-string bypasses',
      visibility: 'portfolio_safe',
    });

    ws = await service.loadWorkspace(project.id);
    expect(ws.documents[0].status).toBe('Received');
    expect(ws.milestones.length).toBe(1);
    expect(ws.lessonsLearned.length).toBe(2);

    // Project PDF export in Portfolio-safe mode includes safe lesson + exit criteria + documents, excludes confidential lesson
    const preview = buildProjectExportHtml(ws, {
      authorName: 'Ghostbyte',
      audience: 'portfolio_safe',
      detailLevel: 'summary',
      evidenceMode: 'exclude',
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: true,
        requirements: true,
        coverageMatrix: true,
        testCases: true,
        testRuns: true,
        bugs: true,
        retestResults: true,
        lessonsAndKaizen: true,
        signOff: false,
      },
      includeFooterCredit: true,
      maskTerms: [],
      genericProjectLabel: 'Sanitized Web System',
    });
    expect(preview.html).toContain('Always verify whitespace trimming');
    expect(preview.html).toContain('Zero Critical/High open bugs');
    expect(preview.html).toContain('Technical Documents Received');
    expect(preview.html).not.toContain('CONFIDENTIAL_LESSON_SECRET');
    expect(preview.excludedConfidentialCount).toBe(1);
  });

  it('encrypts & SHA-256 hashes Groq API key on disk, enforces per-project consent, masks outbound AI prompts, and rejects malformed AI output', async () => {
    const capturedRequests: Array<{ url: string; authHeader: string; body: string }> = [];
    let mockResponseBody = JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              summary: 'Generated 2 draft cases.',
              bullets: ['Check valid and invalid input'],
              draftTestCases: [
                {
                  title: 'Submit valid login',
                  testGroup: 'Functional',
                  preconditions: 'Account exists',
                  steps: '1. Enter creds\n2. Submit',
                  expectedResult: 'Logs in',
                  priority: 'High',
                },
                {
                  title: 'Reject blank password',
                  testGroup: 'Negative-Validation',
                  preconditions: 'On login page',
                  steps: '1. Leave password blank\n2. Submit',
                  expectedResult: 'Shows validation error',
                  priority: 'High',
                },
              ],
            }),
          },
        },
      ],
    });
    let shouldThrowNetwork = false;

    const aiServiceInst = new QaizenService(tmpDir, mockAuth, {
      fetchFn: async (url, init) => {
        if (shouldThrowNetwork) {
          throw new Error('getaddrinfo ENOTFOUND api.groq.com');
        }
        const headers = (init?.headers ?? {}) as Record<string, string>;
        capturedRequests.push({
          url,
          authHeader: headers.Authorization || '',
          body: String(init?.body ?? ''),
        });
        return {
          ok: true,
          status: 200,
          text: async () => mockResponseBody,
        };
      },
    });
    await aiServiceInst.init();
    await aiServiceInst.unlock();

    const project = await aiServiceInst.createProject({ title: 'AI Masking Project' });
    const rawSecret = 'gsk_test_supersecret_9876543210abcd';

    const stateAfterSave = aiServiceInst.saveAiApiKey(rawSecret);
    expect(stateAfterSave.ai.keyInfo.hasKey).toBe(true);
    expect(stateAfterSave.ai.keyInfo.keyHashSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(stateAfterSave.ai.keyInfo.maskedHint).toBe('gsk_••••abcd');

    // Plaintext API key MUST NEVER exist on disk or in serialized app state
    const secretFileText = fs.readFileSync(path.join(tmpDir, 'ai-secrets.json'), 'utf8');
    expect(secretFileText).not.toContain(rawSecret);
    expect(secretFileText).toContain(stateAfterSave.ai.keyInfo.keyHashSha256!);
    expect(JSON.stringify(stateAfterSave)).not.toContain(rawSecret);

    // Must reject AI feature until project explicitly opts in with consent
    await expect(
      aiServiceInst.runAiFeature({
        projectId: project.id,
        feature: 'generate_test_cases',
        inputText: 'Login requirement',
        maskSensitive: true,
        maskTerms: [],
      }),
    ).rejects.toThrow(/turned off|consent/i);

    // Opt in with explicit consent
    aiServiceInst.setProjectAiEnabled(project.id, true, true);

    const res = await aiServiceInst.runAiFeature({
      projectId: project.id,
      feature: 'generate_test_cases',
      inputText: 'Test SecretCorp portal at https://internal.secretcorp.local using alice@secretcorp.com',
      maskSensitive: true,
      maskTerms: ['SecretCorp'],
    });

    expect(res.draftTestCases?.length).toBe(2);
    expect(res.redactionsApplied).toBeGreaterThanOrEqual(3);
    expect(capturedRequests.length).toBe(1);
    expect(capturedRequests[0].authHeader).toBe(`Bearer ${rawSecret}`);
    // Masked values MUST NEVER be sent to Groq (Section 14.3)
    expect(capturedRequests[0].body).not.toContain('alice@secretcorp.com');
    expect(capturedRequests[0].body).not.toContain('https://internal.secretcorp.local');
    expect(capturedRequests[0].body).not.toContain('SecretCorp');

    // Rejects malformed non-JSON AI output cleanly
    mockResponseBody = JSON.stringify({
      choices: [{ message: { content: 'not-valid-json-here' } }],
    });
    await expect(
      aiServiceInst.runAiFeature({
        projectId: project.id,
        feature: 'requirement_clarity',
        inputText: 'Some requirement',
        maskSensitive: true,
        maskTerms: [],
      }),
    ).rejects.toThrow(/JSON format/i);

    // Handles offline / network unavailability gracefully
    shouldThrowNetwork = true;
    await expect(
      aiServiceInst.runAiFeature({
        projectId: project.id,
        feature: 'requirement_clarity',
        inputText: 'Some requirement',
        maskSensitive: true,
        maskTerms: [],
      }),
    ).rejects.toThrow(/offline|network/i);

    // Removing key wipes ai-secrets.json
    const afterDelete = aiServiceInst.deleteAiApiKey();
    expect(afterDelete.ai.keyInfo.hasKey).toBe(false);
    expect(fs.existsSync(path.join(tmpDir, 'ai-secrets.json'))).toBe(false);
    aiServiceInst.closeAll();
  });

  it('persists Theme selection and performs clean Project Backup & Restore without leaking API keys', async () => {
    await service.unlock();
    service.saveAiApiKey('gsk_never_backup_this_key_123456');

    const themed = service.setTheme('dark');
    expect(themed.theme).toBe('dark');

    const project = await service.createProject({ title: 'Backup Source App', buildVersion: '4.0' });
    const tc = await service.createTestCase(project.id, {
      title: 'Survives backup and restore',
      testGroup: 'Functional',
    });
    const evSource = path.join(tmpDir, 'evidence-proof.txt');
    fs.writeFileSync(evSource, 'sample evidence payload', 'utf8');
    await service.attachEvidenceFiles(project.id, 'test_case', tc.id, [evSource], 'Proof', true);

    const backupDestParent = fs.mkdtempSync(path.join(os.tmpdir(), 'qaizen-backup-dest-'));
    try {
      const backup = await service.backupProjectToFolder(project.id, backupDestParent);
      expect(fs.existsSync(path.join(backup.backupPath, 'project.db'))).toBe(true);
      expect(fs.existsSync(path.join(backup.backupPath, 'qaizen-backup.json'))).toBe(true);
      // API keys must NEVER be inside a project backup!
      expect(fs.existsSync(path.join(backup.backupPath, 'ai-secrets.json'))).toBe(false);

      const restored = await service.restoreProjectFromFolder(backup.backupPath);
      expect(restored.id).not.toBe(project.id);
      expect(restored.title).toContain('Backup Source App');

      const restoredWs = await service.loadWorkspace(restored.id);
      expect(restoredWs.testCases.length).toBe(1);
      expect(restoredWs.testCases[0].title).toBe('Survives backup and restore');
      expect(restoredWs.evidence.length).toBe(1);
      const restoredEvPath = await service.resolveEvidenceAbsolutePath(
        restored.id,
        restoredWs.evidence[0].id,
      );
      expect(fs.existsSync(restoredEvPath)).toBe(true);
    } finally {
      fs.rmSync(backupDestParent, { recursive: true, force: true });
    }

    // Verify theme persisted across restart
    service.closeAll();
    const restarted = new QaizenService(tmpDir, mockAuth);
    await restarted.init();
    expect(restarted.getAppState().theme).toBe('dark');
    restarted.closeAll();
  });

  it('keeps global MyKaizen outside projects while linking to projects and aggregating cross-project totals', async () => {
    await service.unlock();

    // Works with ZERO projects open
    const logNoProject = await service.saveGlobalDailyLog({
      logDate: '2026-12-10',
      projectId: null,
      projectLabel: '',
      hours: 6,
      visibility: 'portfolio_safe',
      summary: 'Onboarding day studying QA workflows and test design.',
      skills: ['Requirement analysis'],
      tools: ['Documentation tool'],
    });
    expect(logNoProject.projectId).toBeNull();

    // Create two distinct projects and verify cross-project aggregation
    const projA = await service.createProject({ title: 'Web App Alpha', buildVersion: '1.0' });
    const projB = await service.createProject({ title: 'API Service Beta', buildVersion: '2.0', status: 'Completed' });
    await service.createTestCase(projA.id, { title: 'UI check A', testGroup: 'Frontend-UI' });
    await service.createTestCase(projB.id, { title: 'API check B', testGroup: 'API' });
    await service.createBug(projB.id, { title: 'API 500 error', severity: 'High', status: 'Closed' });

    // Create both a Daily Achievement and a Completed Project Achievement
    const dailyAch = await service.saveGlobalAchievement({
      scope: 'daily',
      projectId: projA.id,
      projectLabel: projA.title,
      achievementDate: '2026-12-14',
      title: 'Caught UI validation defect',
      visibility: 'portfolio_safe',
    });
    const projectAch = await service.saveGlobalAchievement({
      scope: 'project',
      projectId: projB.id,
      projectLabel: projB.title,
      achievementDate: '2026-12-14',
      title: 'Completed end-to-end API QA for Beta',
      visibility: 'portfolio_safe',
    });

    expect(dailyAch.scope).toBe('daily');
    expect(projectAch.scope).toBe('project');

    const globalData = await service.loadMyKaizen();
    expect(globalData.dailyLogs.length).toBe(1);
    expect(globalData.achievements.length).toBe(2);
    expect(globalData.crossProjectTotals.totalProjects).toBe(2);
    expect(globalData.crossProjectTotals.completedProjects).toBe(1);
    expect(globalData.crossProjectTotals.totalTestCases).toBe(2);
    expect(globalData.crossProjectTotals.totalBugs).toBe(1);
    expect(globalData.crossProjectTotals.totalBugsClosed).toBe(1);

    // Project PDF export pulls global MyKaizen achievements linked to that project
    const wsB = await service.loadWorkspace(projB.id);
    const pdfB = buildProjectExportHtml(
      wsB,
      {
        authorName: 'Ghostbyte',
        audience: 'portfolio_safe',
        detailLevel: 'summary',
        evidenceMode: 'exclude',
        includeSections: {
          executiveSummary: true,
          scopeAndAccess: false,
          requirements: false,
          coverageMatrix: false,
          testCases: false,
          testRuns: false,
          bugs: false,
          retestResults: false,
          lessonsAndKaizen: true,
          signOff: false,
        },
        includeFooterCredit: true,
        maskTerms: [],
        genericProjectLabel: 'API Backend Service',
      },
      globalData,
    );
    expect(pdfB.html).toContain('Completed end-to-end API QA for Beta');
    expect(pdfB.html).not.toContain('改善');
  });

  it('supports two-level MyKaizen: multiple per-project daily logs on the same date + combined OJT Daily PDF rollup', async () => {
    await service.unlock();
    const logDate = new Date().toISOString().slice(0, 10);

    const projAlpha = await service.createProject({ title: 'Portal Alpha', buildVersion: '1.1' });
    const projBeta = await service.createProject({ title: 'Mobile Beta', buildVersion: '2.4' });

    await service.createTestCase(projAlpha.id, {
      title: 'Alpha login smoke check',
      testGroup: 'Smoke-Regression',
    });
    await service.createTestCase(projBeta.id, {
      title: 'Beta responsive layout check',
      testGroup: 'Compatibility',
    });
    await service.createBug(projBeta.id, {
      title: 'Beta navbar overlap on 375px',
      severity: 'Medium',
    });

    // Save two separate per-project logs on the exact same date without overwriting each other
    const logAlpha = await service.saveGlobalDailyLog({
      logDate,
      projectId: projAlpha.id,
      projectLabel: projAlpha.title,
      buildVersion: '1.1',
      hours: 4.5,
      visibility: 'portfolio_safe',
      summary: 'Executed login smoke suite on Portal Alpha.',
      workCompleted: [
        { testGroup: 'Smoke-Regression', whatIDid: 'Verified login & session', output: '1 TC written' },
      ],
      skills: ['Smoke testing'],
      tools: ['Browser developer tools'],
    });

    const logBeta = await service.saveGlobalDailyLog({
      logDate,
      projectId: projBeta.id,
      projectLabel: projBeta.title,
      buildVersion: '2.4',
      hours: 3.5,
      visibility: 'portfolio_safe',
      summary: 'Tested mobile viewport compatibility on Mobile Beta.',
      workCompleted: [
        { testGroup: 'Compatibility', whatIDid: 'Checked 375px mobile navbar', output: '1 bug reported' },
      ],
      skills: ['Responsive testing'],
      tools: ['Screenshot tool'],
    });

    expect(logAlpha.id).not.toBe(logBeta.id);

    // Updating Portal Alpha on the same date updates Alpha's entry without touching Beta
    const logAlphaUpdated = await service.saveGlobalDailyLog({
      logDate,
      projectId: projAlpha.id,
      projectLabel: projAlpha.title,
      buildVersion: '1.1',
      hours: 5,
      visibility: 'portfolio_safe',
      summary: 'Executed login and logout smoke suite on Portal Alpha.',
      workCompleted: [
        { testGroup: 'Smoke-Regression', whatIDid: 'Verified login & logout', output: '1 TC written' },
      ],
      skills: ['Smoke testing'],
      tools: ['Browser developer tools'],
    });
    expect(logAlphaUpdated.id).toBe(logAlpha.id);

    const myKaizen = await service.loadMyKaizen();
    const sameDayLogs = myKaizen.dailyLogs.filter((l) => l.logDate === logDate);
    expect(sameDayLogs.length).toBe(2);

    // Whole-App OJT metrics combine both projects; per-project metrics scope to one project
    const combinedMetrics = await service.getGlobalDailyMetrics(logDate, null);
    expect(combinedMetrics.testCasesWritten).toBe(2);
    expect(combinedMetrics.bugsMedium).toBe(1);

    const alphaOnlyMetrics = await service.getGlobalDailyMetrics(logDate, projAlpha.id);
    expect(alphaOnlyMetrics.testCasesWritten).toBe(1);
    expect(alphaOnlyMetrics.bugsMedium).toBe(0);

    // Combined Whole-App OJT Daily PDF merges both projects' hours (5 + 3.5 = 8.5 hrs), summaries, and work rows
    const combinedPdf = buildGlobalDailyExportHtml(
      myKaizen,
      path.join(tmpDir, 'mykaizen'),
      combinedMetrics,
      {
        logDate,
        projectId: null,
        authorName: 'Ghostbyte',
        audience: 'internal',
        evidenceMode: 'exclude',
        includePlanTomorrow: true,
        includeFooterCredit: true,
        maskTerms: [],
      },
    );
    expect(combinedPdf.html).toContain('8.5 hrs');
    expect(combinedPdf.html).toContain('Portal Alpha');
    expect(combinedPdf.html).toContain('Mobile Beta');
    expect(combinedPdf.html).toContain('Executed login and logout smoke suite on Portal Alpha.');
    expect(combinedPdf.html).toContain('Tested mobile viewport compatibility on Mobile Beta.');

    // Scoped Per-Project Daily PDF exports only Portal Alpha
    const alphaOnlyPdf = buildGlobalDailyExportHtml(
      myKaizen,
      path.join(tmpDir, 'mykaizen'),
      alphaOnlyMetrics,
      {
        logDate,
        projectId: projAlpha.id,
        authorName: 'Ghostbyte',
        audience: 'internal',
        evidenceMode: 'exclude',
        includePlanTomorrow: true,
        includeFooterCredit: true,
        maskTerms: [],
      },
    );
    expect(alphaOnlyPdf.html).toContain('5 hrs');
    expect(alphaOnlyPdf.html).toContain('Portal Alpha');
    expect(alphaOnlyPdf.html).not.toContain('Mobile Beta');
  });

  it('supports Project Archive/Revert, 30-Day Recycle Bin countdowns, and confirmed auto-deletion of 30+ day expired items', async () => {
    await service.unlock();
    const nowMs = new Date('2026-12-15T12:00:00.000Z').getTime();
    const dayMs = 86_400_000;

    // 1. Archive & Revert back to exact previous status
    const activeProj = await service.createProject({
      title: 'Inventory System',
      status: 'In Progress',
    });
    const archived = await service.archiveProject(activeProj.id);
    expect(archived.status).toBe('Archived');

    const reverted = await service.unarchiveProject(activeProj.id);
    expect(reverted.status).toBe('In Progress');

    // 2. Whole-Project Soft-Delete to Recycle Bin + Revert within 30 days
    const recentProj = await service.createProject({ title: 'Recent Deleted App' });
    await service.createTestCase(recentProj.id, {
      title: 'Preserved TC inside deleted project',
      testGroup: 'Functional',
    });
    const twoDaysAgo = new Date(nowMs - 2 * dayMs).toISOString();
    await service.deleteProject(recentProj.id, twoDaysAgo);

    // Excluded from normal listProjects(), but folder & DB remain safely on disk
    expect((await service.listProjects()).some((p) => p.id === recentProj.id)).toBe(false);
    expect(fs.existsSync(path.join(recentProj.folderPath, 'project.db'))).toBe(true);

    // Reverting project restores it with all test cases intact
    await service.restoreProject(recentProj.id);
    expect((await service.listProjects()).some((p) => p.id === recentProj.id)).toBe(true);
    expect((await service.loadWorkspace(recentProj.id)).testCases.length).toBe(1);

    // Move recentProj back into Recycle Bin (2 days old -> 28 days remaining)
    await service.deleteProject(recentProj.id, twoDaysAgo);

    // 3. Expiring-soon item (27 days old -> 3 days left, isExpiringSoon = true)
    const soonLog = await service.saveGlobalDailyLog({
      logDate: '2026-11-18',
      summary: 'Expiring soon OJT log',
      visibility: 'portfolio_safe',
    });
    const twentySevenDaysAgo = new Date(nowMs - 27 * dayMs).toISOString();
    await service.deleteGlobalDailyLog(soonLog.id, twentySevenDaysAgo);

    // 4. Expired items (> 30 days old -> 0 days left, isExpired = true): 1 whole project + 1 project record + 1 MyKaizen achievement
    const expiredProj = await service.createProject({ title: 'Expired 35-Day Project' });
    const thirtyFiveDaysAgo = new Date(nowMs - 35 * dayMs).toISOString();
    await service.deleteProject(expiredProj.id, thirtyFiveDaysAgo);

    const expiredTc = await service.createTestCase(activeProj.id, {
      title: 'Expired 31-Day Test Case',
      testGroup: 'API',
    });
    const thirtyOneDaysAgo = new Date(nowMs - 31 * dayMs).toISOString();
    await service.softDelete(activeProj.id, 'test_case', expiredTc.id, thirtyOneDaysAgo);

    const expiredAch = await service.saveGlobalAchievement({
      achievementDate: '2026-11-10',
      title: 'Expired 32-Day Achievement',
      visibility: 'portfolio_safe',
    });
    await service.deleteGlobalAchievement(
      expiredAch.id,
      new Date(nowMs - 32 * dayMs).toISOString(),
    );

    // Inspect Recycle Bin overview BEFORE user confirms auto-deletion (nothing silently wiped!)
    const overviewBefore = await service.getRecycleBinOverview(nowMs);
    expect(overviewBefore.totalCount).toBe(5);
    expect(overviewBefore.expiredCount).toBe(3);
    expect(overviewBefore.expiringSoonCount).toBe(1);
    expect(fs.existsSync(expiredProj.folderPath)).toBe(true);

    const recentEntry = overviewBefore.items.find((i) => i.id === recentProj.id)!;
    expect(recentEntry.daysRemaining).toBe(28);
    expect(recentEntry.isExpired).toBe(false);
    expect(recentEntry.isExpiringSoon).toBe(false);

    const soonEntry = overviewBefore.items.find((i) => i.id === soonLog.id)!;
    expect(soonEntry.daysRemaining).toBe(3);
    expect(soonEntry.isExpiringSoon).toBe(true);
    expect(soonEntry.isExpired).toBe(false);

    // 5. User confirms auto-deletion of expired items -> purges ONLY the 3 items >= 30 days old
    const purgeRes = await service.purgeExpiredRecycleBinItems(nowMs);
    expect(purgeRes.purgedCount).toBe(3);
    expect(fs.existsSync(expiredProj.folderPath)).toBe(false);

    const overviewAfter = await service.getRecycleBinOverview(nowMs);
    expect(overviewAfter.totalCount).toBe(2);
    expect(overviewAfter.expiredCount).toBe(0);
    expect(overviewAfter.items.map((i) => i.id).sort()).toEqual(
      [recentProj.id, soonLog.id].sort(),
    );

    // Reverting the expiring-soon MyKaizen daily log brings it back into active MyKaizen logs
    await service.restoreGlobalItem('daily_log', soonLog.id);
    const kaizenAfter = await service.loadMyKaizen();
    expect(kaizenAfter.dailyLogs.some((l) => l.id === soonLog.id)).toBe(true);
  });

  it('stores Testing Start Date and End Date on Projects & Test Runs, validates date order, and includes Testing Period in PDF', async () => {
    await service.unlock();

    // Rejects endDate earlier than startDate on project
    await expect(
      service.createProject({
        title: 'Invalid Date Order Project',
        startDate: '2026-12-20',
        endDate: '2026-12-10',
      }),
    ).rejects.toThrow(/earlier than/i);

    const proj = await service.createProject({
      title: 'Scheduled QA Project',
      buildVersion: '1.0',
      startDate: '2026-12-14',
      endDate: '2026-12-28',
    });
    expect(proj.startDate).toBe('2026-12-14');
    expect(proj.endDate).toBe('2026-12-28');

    // Rejects Test Run endDate earlier than runDate
    await expect(
      service.createTestRun(proj.id, {
        buildVersion: '1.0',
        runDate: '2026-12-16',
        endDate: '2026-12-15',
        runType: 'full',
        testCaseIds: [],
      }),
    ).rejects.toThrow(/earlier than/i);

    const run = await service.createTestRun(proj.id, {
      buildVersion: '1.0',
      runDate: '2026-12-14',
      endDate: '2026-12-16',
      runType: 'full',
      testCaseIds: [],
    });
    expect(run.runDate).toBe('2026-12-14');
    expect(run.endDate).toBe('2026-12-16');

    const ws = await service.loadWorkspace(proj.id);
    const pdf = buildProjectExportHtml(ws, {
      authorName: 'Ghostbyte',
      audience: 'internal',
      detailLevel: 'summary',
      evidenceMode: 'exclude',
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: false,
        requirements: false,
        coverageMatrix: false,
        testCases: false,
        testRuns: true,
        bugs: false,
        retestResults: false,
        lessonsAndKaizen: false,
        signOff: false,
      },
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(pdf.html).toContain('2026-12-14 to 2026-12-28');
    expect(pdf.html).toContain('2026-12-14 → 2026-12-16');
  });

  it('auto-fills daily accomplishments strictly from a single date (offline & AI) and auto-syncs Completed Project Achievement', async () => {
    const capturedBodies: string[] = [];
    const aiServiceInst = new QaizenService(tmpDir, mockAuth, {
      fetchFn: async (_url, init) => {
        capturedBodies.push(String(init?.body ?? ''));
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: JSON.stringify({
                      summary: 'AI-polished recap of today’s leave validation and bug reporting.',
                      workCompleted: [
                        {
                          testGroup: 'Negative-Validation',
                          whatIDid: 'Verified date-range validation and reported 1 High defect',
                          output: '1 TC written · 1 fail · 1 bug',
                        },
                      ],
                      learnings: '- Always test inverted date ranges.',
                      todaysKaizenAction: 'Check boundary dates first.',
                      todaysKaizenWhy: 'Catches validation defects faster.',
                      questionsGaps: '- Confirm past-date policy.',
                      planTomorrow: '- Retest BUG-001 on next build.',
                      suggestedAchievement: {
                        title: 'Caught inverted leave date validation defect',
                        situation: 'Tested leave portal date picker on build 1.0.',
                        task: 'Validate invalid date submissions.',
                        action: 'Authored and executed negative date-range cases.',
                        result: 'Reported 1 High defect before release.',
                        metricsNote: '1 TC written · 1 executed · 1 bug',
                      },
                    }),
                  },
                },
              ],
            }),
        };
      },
    });
    await aiServiceInst.init();
    await aiServiceInst.unlock();
    aiServiceInst.saveAiApiKey('gsk_daily_summary_test_key_123456');

    const today = new Date().toISOString().slice(0, 10);
    const proj = await aiServiceInst.createProject({
      title: 'Leave Portal QA',
      buildVersion: '1.0',
      startDate: today,
      endDate: today,
    });
    await aiServiceInst.createRequirement(proj.id, {
      title: 'Validate leave dates on https://secret.internal.local',
      openQuestions: 'Can employee@secret.com submit past dates?',
      clarityFlag: 'Needs Clarification',
    });
    const tc = await aiServiceInst.createTestCase(proj.id, {
      title: 'Reject end date before start date',
      testGroup: 'Negative-Validation',
    });
    const run = await aiServiceInst.createTestRun(proj.id, {
      buildVersion: '1.0',
      runDate: today,
      runType: 'smoke',
      testCaseIds: [tc.id],
    });
    await aiServiceInst.setTestResult(proj.id, {
      runId: run.id,
      testCaseId: tc.id,
      result: 'fail',
      actualNote: 'Accepted inverted dates',
    });
    await aiServiceInst.createBug(proj.id, {
      title: '[Leave] Accepts inverted date range',
      severity: 'High',
      testCaseId: tc.id,
      testRunId: run.id,
      testGroup: 'Negative-Validation',
    });

    // 1. Offline Auto-Fill strictly isolates today vs another date with zero activity
    const emptyDay = await aiServiceInst.generateDailyDraftOffline('2025-01-01', proj.id);
    expect(emptyDay.hasActivity).toBe(false);

    const offlineDraft = await aiServiceInst.generateDailyDraftOffline(today, proj.id);
    expect(offlineDraft.hasActivity).toBe(true);
    expect(offlineDraft.source).toBe('offline');
    expect(offlineDraft.activityCounts.testCasesWritten).toBe(1);
    expect(offlineDraft.activityCounts.failed).toBe(1);
    expect(offlineDraft.activityCounts.bugsReported).toBe(1);
    expect(offlineDraft.skills).toContain('Negative testing');
    expect(offlineDraft.skills).toContain('Bug reporting');
    expect(offlineDraft.suggestedAchievement?.title).toBeTruthy();

    // 2. AI Summarize Daily masks sensitive URL & email before calling Groq
    const aiDraft = await aiServiceInst.summarizeDailyWithAi({
      logDate: today,
      projectId: proj.id,
      maskSensitive: true,
    });
    expect(aiDraft.source).toBe('ai');
    expect(aiDraft.summary).toContain('AI-polished recap');
    expect(aiDraft.suggestedAchievement?.title).toBe('Caught inverted leave date validation defect');
    expect(capturedBodies.length).toBe(1);
    expect(capturedBodies[0]).not.toContain('https://secret.internal.local');
    expect(capturedBodies[0]).not.toContain('employee@secret.com');

    // 3. Marking project Completed auto-syncs a Completed Project Achievement
    await aiServiceInst.updateProject({ id: proj.id, status: 'Completed' });
    const myKaizen = await aiServiceInst.loadMyKaizen();
    const autoProjectAch = myKaizen.achievements.find(
      (a) => a.scope === 'project' && a.projectId === proj.id,
    );
    expect(autoProjectAch).toBeTruthy();
    expect(autoProjectAch?.title).toContain('Leave Portal QA');
    expect(autoProjectAch?.metricsNote).toContain('1 test cases');

    aiServiceInst.closeAll();
  });

  it('builds Date-Range (Mon–Fri) Accomplishment Summary PDFs (with unlogged-day recovery) and Single Daily STAR Achievement PDFs', async () => {
    await service.unlock();
    const proj = await service.createProject({ title: 'Payroll Portal', buildVersion: '2.0' });

    // Log Monday (portfolio_safe) and Tuesday (confidential)
    await service.saveGlobalDailyLog({
      logDate: '2026-12-07',
      projectId: proj.id,
      projectLabel: proj.title,
      hours: 8,
      visibility: 'portfolio_safe',
      summary: 'Monday payroll calculation verification.',
      skills: ['Functional testing'],
    });
    await service.saveGlobalDailyLog({
      logDate: '2026-12-08',
      projectId: proj.id,
      projectLabel: proj.title,
      hours: 8,
      visibility: 'confidential',
      summary: 'SECRET_TUESDAY_PAYROLL_DETAILS',
    });

    // Save a Daily STAR Achievement on Wednesday (2026-12-09)
    const starAch = await service.saveGlobalAchievement({
      scope: 'daily',
      projectId: proj.id,
      projectLabel: proj.title,
      achievementDate: '2026-12-09',
      title: 'Prevented overtime rounding bug before payroll release',
      situation: 'Tested overtime calculation rules for hourly employees.',
      task: 'Verify decimal rounding across boundary shift lengths.',
      action: 'Designed boundary test cases and verified database totals.',
      result: 'Caught a High rounding defect affecting 3 shift tiers.',
      metricsNote: '12 boundary cases · 1 High bug verified closed',
      visibility: 'portfolio_safe',
    });

    const myKaizen = await service.loadMyKaizen();
    const { days, totals } = await service.collectDateRangeBreakdown(
      '2026-12-07',
      '2026-12-11',
      null,
      true,
    );
    expect(days.map((d) => d.logDate)).toEqual(['2026-12-07', '2026-12-08']);

    // Portfolio-safe Mon-Fri summary includes Monday + Wednesday STAR, excludes confidential Tuesday
    const rangePdf = buildDateRangeOrAchievementExportHtml(
      myKaizen,
      days,
      totals,
      {
        startDate: '2026-12-07',
        endDate: '2026-12-11',
        projectId: null,
        includeUnloggedActivity: true,
        includeAchievements: true,
        authorName: 'Ghostbyte',
        audience: 'portfolio_safe',
        includeFooterCredit: true,
        maskTerms: [],
        genericProjectLabel: 'Payroll Web System',
      },
      null,
    );
    expect(rangePdf.suggestedFilename).toBe('Accomplishment_Summary_2026-12-07_to_2026-12-11_portfolio.pdf');
    expect(rangePdf.excludedConfidentialCount).toBe(1);
    expect(rangePdf.html).toContain('Monday payroll calculation verification.');
    expect(rangePdf.html).toContain('Prevented overtime rounding bug before payroll release');
    expect(rangePdf.html).not.toContain('SECRET_TUESDAY_PAYROLL_DETAILS');

    // Single Daily STAR Achievement PDF
    const starPdf = buildDateRangeOrAchievementExportHtml(
      myKaizen,
      [],
      totals,
      {
        startDate: '2026-12-09',
        endDate: '2026-12-09',
        projectId: proj.id,
        includeUnloggedActivity: false,
        includeAchievements: true,
        achievementId: starAch.id,
        authorName: 'Ghostbyte',
        audience: 'portfolio_safe',
        includeFooterCredit: true,
        maskTerms: [],
        genericProjectLabel: 'Payroll Web System',
      },
      proj.title,
    );
    expect(starPdf.suggestedFilename).toMatch(/^Achievement_2026-12-09_.*_portfolio\.pdf$/);
    expect(starPdf.html).toContain('Prevented overtime rounding bug before payroll release');
    expect(starPdf.html).toContain('Resume Bullet Summary');
    expect(starPdf.html).toContain('Payroll Web System');
    expect(starPdf.html).not.toContain('Sign-Off &amp; Acknowledgment');

    // Optional Intern & Supervisor sign-off block appears only when enabled
    const signedRangePdf = buildDateRangeOrAchievementExportHtml(
      myKaizen,
      days,
      totals,
      {
        startDate: '2026-12-07',
        endDate: '2026-12-11',
        projectId: null,
        includeUnloggedActivity: true,
        includeAchievements: true,
        authorName: 'Ghostbyte',
        audience: 'internal',
        includeFooterCredit: true,
        includeSignOff: true,
        internName: 'Ghostbyte Intern',
        supervisorName: 'Alex Rivera',
        maskTerms: [],
      },
      null,
    );
    expect(signedRangePdf.html).toContain('Sign-Off &amp; Acknowledgment');
    expect(signedRangePdf.html).toContain('Ghostbyte Intern');
    expect(signedRangePdf.html).toContain('Alex Rivera');

    // Single-Day PDF supports 3 layered summary levels at readable font sizes:
    // Expanded (full daily) -> Compact 2 (summary of expanded, ~2 pages) -> Compact 1 (summary of summary, 1 page)
    await service.saveGlobalDailyLog({
      logDate: '2026-12-10',
      projectId: proj.id,
      projectLabel: proj.title,
      hours: 8,
      visibility: 'portfolio_safe',
      summary:
        'Sentence one covers payroll tax bracket verification. Sentence two covers payslip PDF exports. Sentence three covers deduction rounding edge cases. Sentence four is extra detail only shown in expanded.',
      workCompleted: [
        { testGroup: 'Functional', whatIDid: 'Tested regular shift payroll', output: '10 cases passed' },
        { testGroup: 'Functional', whatIDid: 'Tested night differential payroll', output: '6 cases passed' },
        { testGroup: 'Frontend-UI', whatIDid: 'Verified payslip alignment', output: 'No clipping' },
      ],
      learnings: 'Decimal rounding matters on split shifts. Always check half-up rules.',
      questionsGaps: 'Clarify holiday rate multiplier with payroll lead.',
      skills: ['Functional testing'],
      tools: ['QAizen'],
      planTomorrow: 'Run regression pass on payslip export.',
    });
    await service.saveGlobalAchievement({
      scope: 'daily',
      projectId: proj.id,
      projectLabel: proj.title,
      achievementDate: '2026-12-10',
      title: 'Caught split-shift rounding discrepancy',
      situation: 'VERBOSE_SITUATION_CONTEXT_ONLY_IN_EXPANDED',
      task: 'VERBOSE_TASK_DETAILS_ONLY_IN_EXPANDED',
      action: 'Built boundary test matrix for fractional overtime hours.',
      result: 'Prevented payroll underpayment across 14 shift patterns.',
      visibility: 'portfolio_safe',
    });
    const refreshedKaizen = await service.loadMyKaizen();
    const zeroMetrics = {
      requirementsReviewed: 1,
      testCasesWritten: 2,
      testCasesExecuted: 2,
      passed: 2,
      failed: 0,
      blocked: 0,
      bugsCritical: 0,
      bugsHigh: 0,
      bugsMedium: 0,
      bugsLow: 0,
      retestsCompleted: 1,
      evidenceAdded: 0,
    };

    const compact1Pdf = buildGlobalDailyExportHtml(refreshedKaizen, tmpDir, zeroMetrics, {
      logDate: '2026-12-10',
      authorName: 'Ghostbyte',
      audience: 'internal',
      layout: 'compact',
      evidenceMode: 'exclude',
      includePlanTomorrow: true,
      includeFooterCredit: true,
      includeSignOff: true,
      internName: 'Ghostbyte',
      supervisorName: 'Alex Rivera',
      maskTerms: [],
    });
    expect(compact1Pdf.suggestedFilename).toBe('Daily_2026-12-10_compact1.pdf');
    expect(compact1Pdf.html).toContain('class="compact-daily"');
    expect(compact1Pdf.html).toContain('<h2>Summary</h2>');
    expect(compact1Pdf.html).toContain('<h2>Work Completed</h2>');
    expect(compact1Pdf.html).toContain('Key Takeaway, Skills &amp; Next Step');
    expect(compact1Pdf.html).toContain('Prevented payroll underpayment across 14 shift patterns.');
    expect(compact1Pdf.html).not.toContain('Executive Brief');
    expect(compact1Pdf.html).not.toContain('Compact 2 · Summary');
    expect(compact1Pdf.html).not.toContain('Expanded · Full Daily');
    expect(compact1Pdf.html).not.toContain('VERBOSE_SITUATION_CONTEXT_ONLY_IN_EXPANDED');
    expect(compact1Pdf.html).not.toContain('Sentence four is extra detail only shown in expanded.');
    expect(compact1Pdf.html).toContain('font-size: 9.8pt;');

    const compact2Pdf = buildGlobalDailyExportHtml(refreshedKaizen, tmpDir, zeroMetrics, {
      logDate: '2026-12-10',
      authorName: 'Ghostbyte',
      audience: 'internal',
      layout: 'compact_2',
      evidenceMode: 'exclude',
      includePlanTomorrow: true,
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(compact2Pdf.suggestedFilename).toBe('Daily_2026-12-10_compact2.pdf');
    expect(compact2Pdf.html).toContain('class="compact-2-daily"');
    expect(compact2Pdf.html).toContain('<h2>Work Completed</h2>');
    expect(compact2Pdf.html).toContain('Key Learnings &amp; Open Questions');
    expect(compact2Pdf.html).toContain('page-2-start');
    expect(compact2Pdf.html).toContain('Built boundary test matrix for fractional overtime hours.');
    expect(compact2Pdf.html).not.toContain('Compact 2 · Summary');
    expect(compact2Pdf.html).not.toContain('VERBOSE_SITUATION_CONTEXT_ONLY_IN_EXPANDED');
    expect(compact2Pdf.html).toContain('font-size: 10pt;');

    const expandedPdf = buildGlobalDailyExportHtml(refreshedKaizen, tmpDir, zeroMetrics, {
      logDate: '2026-12-10',
      authorName: 'Ghostbyte',
      audience: 'internal',
      layout: 'expanded',
      evidenceMode: 'exclude',
      includePlanTomorrow: true,
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(expandedPdf.suggestedFilename).toBe('Daily_2026-12-10.pdf');
    expect(expandedPdf.html).not.toContain('Expanded · Full Daily');
    expect(expandedPdf.html).toContain('Sentence four is extra detail only shown in expanded.');
    expect(expandedPdf.html).toContain('VERBOSE_SITUATION_CONTEXT_ONLY_IN_EXPANDED');
    expect(expandedPdf.html).toContain('VERBOSE_TASK_DETAILS_ONLY_IN_EXPANDED');
    expect(expandedPdf.html).not.toContain('page-2-start');
  });

  it('enforces Internal-only media checklist across Project, Daily, and Date-Range PDFs and strictly excludes all media from Portfolio-safe exports', async () => {
    await service.unlock();
    const proj = await service.createProject({ title: 'Contract Billing Portal', buildVersion: '3.1' });

    // 1x1 valid PNG bytes
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const shot1 = path.join(tmpDir, 'contract-screen-1.png');
    const shot2 = path.join(tmpDir, 'contract-screen-2.png');
    fs.writeFileSync(shot1, tinyPng);
    fs.writeFileSync(shot2, tinyPng);

    // Attach 2 screenshots to the project (even with legacy portfolioSafe: true on shot1)
    const projAttached = await service.attachEvidenceFiles(
      proj.id,
      'project',
      proj.id,
      [shot1, shot2],
      'Internal billing screen',
      true,
    );
    expect(projAttached.length).toBe(2);

    const log = await service.saveGlobalDailyLog({
      logDate: '2026-12-15',
      projectId: proj.id,
      projectLabel: proj.title,
      hours: 8,
      visibility: 'portfolio_safe',
      summary: 'Verified invoice totals.',
    });
    const dailyAttached = await service.attachGlobalEvidenceFiles(
      log.id,
      [shot1, shot2],
      'Daily screenshot',
      true,
      'log_entry',
    );
    expect(dailyAttached.length).toBe(2);

    const ws = await service.loadWorkspace(proj.id);
    const kaizen = await service.loadMyKaizen();

    // 1. Portfolio-safe Project PDF MUST embed 0 images even when includeMedia: true and legacy portfolioSafe: true
    const portfolioProjPdf = buildProjectExportHtml(ws, {
      authorName: 'Ghostbyte',
      audience: 'portfolio_safe',
      detailLevel: 'summary',
      evidenceMode: 'thumbnails',
      includeMedia: true,
      selectedEvidenceIds: projAttached.map((e) => e.id),
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: false,
        requirements: false,
        coverageMatrix: false,
        testCases: false,
        testRuns: false,
        bugs: false,
        retestResults: false,
        lessonsAndKaizen: false,
        signOff: false,
      },
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(portfolioProjPdf.html).not.toContain('data:image/');
    expect(portfolioProjPdf.html).not.toContain('contract-screen-1.png');
    expect(portfolioProjPdf.excludedConfidentialCount).toBe(2);

    // 2. Internal Project PDF with media checklist picks ONLY selectedEvidenceIds[0]
    const internalProjPdf = buildProjectExportHtml(ws, {
      authorName: 'Ghostbyte',
      audience: 'internal',
      detailLevel: 'summary',
      evidenceMode: 'include',
      includeMedia: true,
      selectedEvidenceIds: [projAttached[0].id],
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: false,
        requirements: false,
        coverageMatrix: false,
        testCases: false,
        testRuns: false,
        bugs: false,
        retestResults: false,
        lessonsAndKaizen: false,
        signOff: false,
      },
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(internalProjPdf.html).toContain('Attached Media &amp; Screenshots (1)');
    expect(internalProjPdf.html).toContain('contract-screen-1.png');
    expect(internalProjPdf.html).not.toContain('contract-screen-2.png');
    expect(internalProjPdf.html).toContain('data:image/');

    // 3. Internal Project PDF with includeMedia: false embeds 0 images
    const internalNoMedia = buildProjectExportHtml(ws, {
      authorName: 'Ghostbyte',
      audience: 'internal',
      detailLevel: 'summary',
      evidenceMode: 'thumbnails',
      includeMedia: false,
      includeSections: {
        executiveSummary: true,
        scopeAndAccess: false,
        requirements: false,
        coverageMatrix: false,
        testCases: false,
        testRuns: false,
        bugs: false,
        retestResults: false,
        lessonsAndKaizen: false,
        signOff: false,
      },
      includeFooterCredit: true,
      maskTerms: [],
    });
    expect(internalNoMedia.html).not.toContain('data:image/');

    // 4. Date-Range PDF embeds selected Internal media and strips 100% of media in Portfolio-safe
    const { days, totals } = await service.collectDateRangeBreakdown('2026-12-15', '2026-12-15', proj.id, true, kaizen);
    const internalRange = buildDateRangeOrAchievementExportHtml(
      kaizen,
      days,
      totals,
      {
        startDate: '2026-12-15',
        endDate: '2026-12-15',
        projectId: proj.id,
        includeUnloggedActivity: true,
        includeAchievements: false,
        authorName: 'Ghostbyte',
        audience: 'internal',
        evidenceMode: 'thumbnails',
        includeMedia: true,
        selectedEvidenceIds: [dailyAttached[1].id],
        includeFooterCredit: true,
        maskTerms: [],
      },
      proj.title,
      service.getMyKaizenRootDir(),
      service.getVault(),
    );
    expect(internalRange.html).toContain('contract-screen-2.png');
    expect(internalRange.html).not.toContain('contract-screen-1.png');

    const safeRange = buildDateRangeOrAchievementExportHtml(
      kaizen,
      days,
      totals,
      {
        startDate: '2026-12-15',
        endDate: '2026-12-15',
        projectId: proj.id,
        includeUnloggedActivity: true,
        includeAchievements: false,
        authorName: 'Ghostbyte',
        audience: 'portfolio_safe',
        evidenceMode: 'thumbnails',
        includeMedia: true,
        selectedEvidenceIds: dailyAttached.map((e) => e.id),
        includeFooterCredit: true,
        maskTerms: [],
      },
      proj.title,
      service.getMyKaizenRootDir(),
      service.getVault(),
    );
    expect(safeRange.html).not.toContain('data:image/');
    expect(safeRange.excludedConfidentialCount).toBe(2);
  });

  it('encrypts all databases, registry, profile, and media at rest with AES-256-GCM (QENC1), unlocks via Recovery Key on new PC, and rotates keys cleanly', async () => {
    const dpapiStore = new Map<string, string>();
    const workingDpapi: OsCryptoBridge = {
      isAvailable: () => true,
      encrypt: (plain) => {
        const token = Buffer.from(`dpapi-pc1:${plain}`, 'utf8');
        dpapiStore.set(token.toString('base64'), plain);
        return token;
      },
      decrypt: (buf) => {
        const hit = dpapiStore.get(buf.toString('base64'));
        if (!hit) throw new Error('DPAPI_OTHER_MACHINE');
        return hit;
      },
    };
    const newPcDpapi: OsCryptoBridge = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`dpapi-pc2:${plain}`, 'utf8'),
      decrypt: () => {
        throw new Error('DPAPI_OTHER_MACHINE');
      },
    };

    const vaultDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qaizen-vault-test-'));
    try {
      const svc1 = new QaizenService(vaultDir, mockAuth, { osCrypto: workingDpapi });
      await svc1.init();
      await svc1.unlock();

      const proj = await svc1.createProject({ title: 'SUPER_SECRET_CLIENT_PROJECT_999' });
      const evFile = path.join(vaultDir, 'secret-note.txt');
      fs.writeFileSync(evFile, 'CONFIDENTIAL_CONTRACT_CLAUSE_XYZ', 'utf8');
      const attached = await svc1.attachEvidenceFiles(proj.id, 'project', proj.id, [evFile], 'Contract', false);
      await svc1.saveGlobalDailyLog({
        logDate: '2026-12-15',
        projectId: proj.id,
        summary: 'SECRET_DAILY_REPORT_CONTENT_777',
      });

      // Prepare & activate AES-256-GCM encryption
      const prep = svc1.prepareVaultKey();
      expect(prep.recoveryKey).toMatch(/^QZN-/);
      const { state: encState, migratedFiles } = svc1.activateVaultEncryption(prep.recoveryKey);
      expect(encState.vault.enabled).toBe(true);
      expect(encState.vault.status).toBe('unlocked');
      expect(migratedFiles).toBeGreaterThanOrEqual(4);

      // Raw files on disk MUST be QENC1 encrypted and contain zero plaintext secrets
      const regRaw = fs.readFileSync(path.join(vaultDir, 'registry.json'));
      expect(isEncryptedBuffer(regRaw)).toBe(true);
      expect(regRaw.toString('utf8')).not.toContain('SUPER_SECRET_CLIENT_PROJECT_999');

      const dbRaw = fs.readFileSync(path.join(proj.folderPath, 'project.db'));
      expect(isEncryptedBuffer(dbRaw)).toBe(true);
      expect(dbRaw.toString('utf8')).not.toContain('SUPER_SECRET_CLIENT_PROJECT_999');

      const evAbs = await svc1.resolveEvidenceAbsolutePath(proj.id, attached[0].id);
      const evRaw = fs.readFileSync(evAbs);
      expect(isEncryptedBuffer(evRaw)).toBe(true);
      expect(evRaw.toString('utf8')).not.toContain('CONFIDENTIAL_CONTRACT_CLAUSE_XYZ');

      // Verify Recovery Key check
      expect(svc1.verifyVaultRecoveryKey(prep.recoveryKey).matches).toBe(true);
      const otherKey = svc1.prepareVaultKey().recoveryKey;
      expect(svc1.verifyVaultRecoveryKey(otherKey).matches).toBe(false);

      // Locking zeroes RAM key and blocks reads
      svc1.lock();
      expect(svc1.getVaultStatus().status).toBe('locked');
      svc1.closeAll();

      // Simulate moving encrypted data directory to a NEW PC where old DPAPI cannot unwrap
      const svcNewPc = new QaizenService(vaultDir, mockAuth, { osCrypto: newPcDpapi });
      await svcNewPc.init();
      await svcNewPc.unlock();
      expect(svcNewPc.getVaultStatus().status).toBe('recovery_required');
      await expect(svcNewPc.listProjects()).rejects.toThrow(/VAULT_RECOVERY_REQUIRED/i);

      // Wrong Recovery Key fails cleanly
      const badUnlock = svcNewPc.unlockVaultWithRecoveryKey(otherKey);
      expect(badUnlock.ok).toBe(false);

      // Correct Recovery Key unlocks everything seamlessly
      const goodUnlock = svcNewPc.unlockVaultWithRecoveryKey(prep.recoveryKey);
      expect(goodUnlock.ok).toBe(true);
      expect(goodUnlock.state.vault.status).toBe('unlocked');
      const projectsAfterRecovery = await svcNewPc.listProjects();
      expect(projectsAfterRecovery[0].title).toBe('SUPER_SECRET_CLIENT_PROJECT_999');

      // Rotate key re-encrypts files cleanly and invalidates old key
      const rotatedKey = svcNewPc.prepareVaultKey().recoveryKey;
      const rot = await svcNewPc.rotateVaultKey(rotatedKey);
      expect(rot.rotatedFiles).toBeGreaterThanOrEqual(4);
      expect(svcNewPc.verifyVaultRecoveryKey(rotatedKey).matches).toBe(true);
      expect(svcNewPc.verifyVaultRecoveryKey(prep.recoveryKey).matches).toBe(false);

      svcNewPc.closeAll();
    } finally {
      fs.rmSync(vaultDir, { recursive: true, force: true });
    }
  });

  it('defaults profile role strictly to Quality Assurance, verifies Ed25519 Maintenance Role Keys, hashes Device HWID, and password-protects exported PDFs', async () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const privPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qaizen-profile-test-'));
    try {
      const svc = new QaizenService(profileDir, mockAuth, { rolePublicKeyPem: pubPem });
      await svc.init();
      await svc.unlock();

      const st = svc.getAppState();
      expect(st.profileNeedsSetup).toBe(true);
      expect(st.profile.profileCompleted).toBe(false);
      expect(st.profile.contactCountryCode).toBe('PH');
      expect(st.profile.contactDialCode).toBe('+63');
      expect(st.profile.roleKey).toBe('quality_assurance');
      expect(st.profile.roleTitle).toBe('Quality Assurance');
      expect(st.profile.externalUserId).toBeNull();
      expect(st.device.deviceId.length).toBeGreaterThanOrEqual(16);
      expect(st.device.deviceFingerprintHash).toMatch(/^[a-f0-9]{64}$/);

      // Incomplete or invalid profile data is rejected cleanly
      expect(() =>
        svc.saveProfile({
          firstName: 'Juan',
          lastName: '',
          email: 'not-an-email',
          contactNumber: '123',
          address: {
            countryCode: '',
            country: '',
            regionCode: '',
            region: '',
            provinceCode: '',
            province: '',
            cityCode: '',
            city: '',
            barangayCode: '',
            barangay: '',
            postalCode: '',
          },
        }),
      ).toThrow(/required/i);
      expect(svc.getAppState().profileNeedsSetup).toBe(true);

      // Philippines profile requires Region and Barangay (all dropdown-selected)
      expect(() =>
        svc.saveProfile({
          firstName: 'Juan',
          lastName: 'Dela Cruz',
          email: 'juan.delacruz@example.com',
          contactNumber: '+63 917 123 4567',
          address: {
            countryCode: 'PH',
            country: 'Philippines',
            regionCode: '',
            region: '',
            provinceCode: '1300000000',
            province: 'Metro Manila (NCR)',
            cityCode: '1380300000',
            city: 'City of Makati',
            barangayCode: '',
            barangay: '',
            postalCode: '1209',
          },
        }),
      ).toThrow(/region/i);

      // Saving complete structured PH profile with an INDEPENDENT foreign calling code (+971 UAE) works cleanly
      const saved = svc.saveProfile({
        firstName: 'Juan',
        middleName: 'Reyes',
        lastName: 'Dela Cruz',
        email: 'juan.delacruz@example.com',
        contactCountryCode: 'AE',
        contactDialCode: '+971',
        contactLocalNumber: '050 123 4567',
        contactNumber: '+971 50 123 4567',
        address: {
          countryCode: 'PH',
          country: 'Philippines',
          regionCode: '1300000000',
          region: 'National Capital Region (NCR)',
          provinceCode: '1300000000',
          province: 'Metro Manila (NCR)',
          cityCode: '1380300000',
          city: 'City of Makati',
          barangayCode: '1380300002',
          barangay: 'Bel-Air',
          postalCode: '1209',
        },
        organization: 'QA Team',
        defaultSupervisorName: 'Lead Reviewer',
      });
      expect(saved.profileNeedsSetup).toBe(false);
      expect(saved.profile.profileCompleted).toBe(true);
      expect(saved.profile.firstName).toBe('Juan');
      expect(saved.profile.middleName).toBe('Reyes');
      expect(saved.profile.lastName).toBe('Dela Cruz');
      expect(saved.profile.displayName).toBe('Juan Reyes Dela Cruz');
      expect(saved.profile.email).toBe('juan.delacruz@example.com');
      expect(saved.profile.contactCountryCode).toBe('AE');
      expect(saved.profile.contactDialCode).toBe('+971');
      expect(saved.profile.contactNumber).toBe('+971 50 123 4567');
      expect(saved.profile.address.city).toBe('City of Makati');
      expect(saved.profile.address.barangay).toBe('Bel-Air');
      expect(saved.profile.address.postalCode).toBe('1209');
      expect(saved.profile.formattedAddress).toBe(
        'Bel-Air, City of Makati, Metro Manila (NCR) 1209, Philippines',
      );
      expect(saved.profile.defaultSupervisorName).toBe('Lead Reviewer');
      expect(saved.profile.roleKey).toBe('quality_assurance');

      // Updating to a global non-PH country without middleName recalculates displayName & formattedAddress cleanly
      const noMiddle = svc.saveProfile({
        firstName: 'Juan',
        middleName: '',
        lastName: 'Dela Cruz',
        email: 'juan.delacruz@example.com',
        contactNumber: '+1 617 555 0199',
        address: {
          countryCode: 'US',
          country: 'United States',
          provinceCode: 'MA',
          province: 'Massachusetts',
          cityCode: 'Boston',
          city: 'Boston',
          postalCode: '02108',
        },
        defaultSupervisorName: 'Lead Reviewer',
      });
      expect(noMiddle.profile.displayName).toBe('Juan Dela Cruz');
      expect(noMiddle.profile.formattedAddress).toBe(
        'Boston, Massachusetts 02108, United States',
      );

      // Persists across reload
      const svcReload = new QaizenService(profileDir, mockAuth, { rolePublicKeyPem: pubPem });
      await svcReload.init();
      await svcReload.unlock();
      expect(svcReload.getAppState().profileNeedsSetup).toBe(false);
      expect(svcReload.getAppState().profile.displayName).toBe('Juan Dela Cruz');
      expect(svcReload.getAppState().profile.address.postalCode).toBe('02108');
      svcReload.closeAll();

      // Forged role key is rejected
      const forged = svc.applyMaintenanceRoleKey('QZN-ROLE.ZmFrZQ.ZmFrZXNpZw');
      expect(forged.ok).toBe(false);
      expect(forged.state.profile.roleKey).toBe('quality_assurance');

      // Role key bound to a DIFFERENT deviceId is rejected
      const wrongDevToken = signRoleAuthorizationKey(
        {
          v: 1,
          roleKey: 'qa_manager',
          deviceId: 'other-device-uuid',
          issuedAt: new Date().toISOString(),
        },
        privPem,
      );
      expect(svc.applyMaintenanceRoleKey(wrongDevToken).ok).toBe(false);

      // Validly signed Developer Maintenance Role Key updates the role cleanly
      const validToken = signRoleAuthorizationKey(
        {
          v: 1,
          roleKey: 'qa_manager',
          deviceId: st.device.deviceId,
          issuedAt: new Date().toISOString(),
        },
        privPem,
      );
      const granted = svc.applyMaintenanceRoleKey(validToken);
      expect(granted.ok).toBe(true);
      expect(granted.state.profile.roleKey).toBe('qa_manager');
      expect(granted.state.profile.roleTitle).toBe('QA Manager');
      expect(granted.state.profile.roleAuthorizedBy).toBe('system_maintenance');

      // Offline PDF Share Password encryption produces a standard encrypted PDF with /Encrypt dictionary
      const minimalPdf = Buffer.from(
        '%PDF-1.4\n' +
          '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
          '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\n' +
          'xref\n0 4\n' +
          '0000000000 65535 f \n' +
          '0000000009 00000 n \n' +
          '0000000058 00000 n \n' +
          '0000000115 00000 n \n' +
          'trailer\n<< /Size 4 /Root 1 0 R >>\n' +
          'startxref\n190\n%%EOF\n',
        'ascii',
      );
      const protectedBuf = await protectPdfBufferWithPassword(minimalPdf, 'SharePass#2026');
      expect(protectedBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(protectedBuf.toString('latin1')).toContain('/Encrypt');

      svc.closeAll();
    } finally {
      fs.rmSync(profileDir, { recursive: true, force: true });
    }
  });

  it('resolves cascading Country -> Region -> Province -> City -> Barangay dropdowns and automatic Postal/ZIP codes (PH & Global)', async () => {
    const addrDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qaizen-address-test-'));
    try {
      const mockFetch = async (url: string): Promise<Response> => {
        if (url.includes('countriesnow.space/api/v0.1/countries/states')) {
          return new Response(
            JSON.stringify({
              error: false,
              data: [
                {
                  name: 'Philippines',
                  iso2: 'PH',
                  states: [{ name: 'Metro Manila', state_code: '00' }],
                },
                {
                  name: 'United States',
                  iso2: 'US',
                  states: [{ name: 'Massachusetts', state_code: 'MA' }],
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('psgc.cloud/api/regions/1300000000/provinces')) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (url.includes('psgc.cloud/api/regions/1300000000/cities-municipalities')) {
          return new Response(
            JSON.stringify([{ code: '1380300000', name: 'City of Makati ', zip_code: '' }]),
            { status: 200 },
          );
        }
        if (url.includes('psgc.cloud/api/regions')) {
          return new Response(
            JSON.stringify([{ code: '1300000000', name: 'National Capital Region (NCR)' }]),
            { status: 200 },
          );
        }
        if (url.includes('psgc.cloud/api/cities-municipalities/1380300000/barangays')) {
          return new Response(
            JSON.stringify([
              { code: '1380300001', name: 'Bangkal' },
              { code: '1380300002', name: 'Bel-Air' },
            ]),
            { status: 200 },
          );
        }
        if (url.includes('countriesnow.space/api/v0.1/countries/state/cities')) {
          return new Response(JSON.stringify({ error: false, data: ['Boston', 'Cambridge'] }), {
            status: 200,
          });
        }
        if (url.includes('api.zippopotam.us/us/MA/Boston')) {
          return new Response(
            JSON.stringify({
              places: [{ 'post code': '02108' }, { 'post code': '02109' }],
            }),
            { status: 200 },
          );
        }
        return new Response('[]', { status: 404 });
      };

      const addr = new AddressService(addrDir, mockFetch);

      const countries = await addr.getCountries();
      expect(countries.map((c) => c.code)).toEqual(['PH', 'US']);

      // Philippines NCR cascading flow + automatic PhilPost barangay ZIP resolution
      const regions = await addr.getPhRegions();
      expect(regions[0].code).toBe('1300000000');
      const ncrProvs = await addr.getStatesOrProvinces('PH', 'Philippines', '1300000000');
      expect(ncrProvs.autoSelectedSingle).toBe(true);
      expect(ncrProvs.items[0].name).toBe('Metro Manila (NCR)');

      const ncrCities = await addr.getCities({
        countryCode: 'PH',
        countryName: 'Philippines',
        regionCode: '1300000000',
        provinceCode: '1300000000',
        provinceName: 'Metro Manila (NCR)',
      });
      expect(ncrCities[0].name).toBe('City of Makati'); // trimmed cleanly

      const makatiBrgys = await addr.getPhBarangays('1380300000');
      expect(makatiBrgys.map((b) => b.name)).toEqual(['Bangkal', 'Bel-Air']);

      const belAirZip = await addr.resolvePostalCodes({
        countryCode: 'PH',
        countryName: 'Philippines',
        provinceName: 'Metro Manila (NCR)',
        cityName: 'City of Makati',
        barangayName: 'Bel-Air',
      });
      expect(belAirZip.autoSelected).toBe('1209');
      expect(belAirZip.source).toBe('philpost');

      const bangkalZip = await addr.resolvePostalCodes({
        countryCode: 'PH',
        countryName: 'Philippines',
        provinceName: 'Metro Manila (NCR)',
        cityName: 'City of Makati',
        barangayName: 'Bangkal',
      });
      expect(bangkalZip.autoSelected).toBe('1233');

      // Global Country -> State -> City -> Automatic Zippopotam Postal Code
      const usStates = await addr.getStatesOrProvinces('US', 'United States');
      expect(usStates.items[0]).toEqual({ code: 'MA', name: 'Massachusetts' });
      const usCities = await addr.getCities({
        countryCode: 'US',
        countryName: 'United States',
        provinceCode: 'MA',
        provinceName: 'Massachusetts',
      });
      expect(usCities.map((c) => c.name)).toEqual(['Boston', 'Cambridge']);

      const bostonZip = await addr.resolvePostalCodes({
        countryCode: 'US',
        countryName: 'United States',
        provinceCode: 'MA',
        provinceName: 'Massachusetts',
        cityName: 'Boston',
      });
      expect(bostonZip.postalCodes).toEqual(['02108', '02109']);
      expect(bostonZip.autoSelected).toBe('02108');
      expect(bostonZip.source).toBe('zippopotam');

      // Disk cache allows reloading offline cleanly
      const offlineAddr = new AddressService(addrDir, async () => {
        throw new Error('OFFLINE');
      });
      expect((await offlineAddr.getCountries()).map((c) => c.code)).toEqual(['PH', 'US']);
      expect((await offlineAddr.getPhBarangays('1380300000')).length).toBe(2);
    } finally {
      fs.rmSync(addrDir, { recursive: true, force: true });
    }
  });

  it('clones a completed project into a new independent version (Failed & Blocked carry-over with Passed baseline notes, Full Regression mode, and zero ID collisions when adding new feature cases)', async () => {
    await service.unlock();
    const src = await service.createProject({
      title: 'Billing Portal v1.0',
      buildVersion: '1.0',
      environment: 'Staging',
      status: 'Completed',
    });
    const modAuth = await service.createModule(src.id, { name: 'Authentication' });
    const modPay = await service.createModule(src.id, { name: 'Payments' });
    const role = await service.createRole(src.id, { name: 'Cashier', testAccountStatus: 'Received' });
    const req1 = await service.createRequirement(src.id, {
      title: 'Cashier Login',
      moduleId: modAuth.id,
    });
    const req2 = await service.createRequirement(src.id, {
      title: 'Invoice Payment',
      moduleId: modPay.id,
    });

    const tcPass = await service.createTestCase(src.id, {
      title: 'Valid cashier login succeeds',
      moduleId: modAuth.id,
      roleId: role.role.id,
      requirementId: req1.id,
      testGroup: 'Functional',
      status: 'Ready',
    });
    const tcFail = await service.createTestCase(src.id, {
      title: 'Reject negative payment amount',
      moduleId: modPay.id,
      requirementId: req2.id,
      testGroup: 'Negative-Validation',
      status: 'Ready',
    });
    const tcBlocked = await service.createTestCase(src.id, {
      title: 'Receipt email delivery on payment',
      moduleId: modPay.id,
      requirementId: req2.id,
      testGroup: 'Integration',
      status: 'Ready',
    });
    const tcDeprecated = await service.createTestCase(src.id, {
      title: 'Legacy CSV upload (deprecated)',
      moduleId: modPay.id,
      testGroup: 'Functional',
      status: 'Deprecated',
    });

    const run = await service.createTestRun(src.id, {
      buildVersion: '1.0',
      runDate: '2026-12-14',
      runType: 'full',
      testCaseIds: [tcPass.id, tcFail.id, tcBlocked.id],
    });
    await service.setTestResult(src.id, { runId: run.id, testCaseId: tcPass.id, result: 'pass' });
    await service.setTestResult(src.id, { runId: run.id, testCaseId: tcFail.id, result: 'fail' });
    await service.setTestResult(src.id, {
      runId: run.id,
      testCaseId: tcBlocked.id,
      result: 'blocked',
      actualNote: 'SMTP sandbox down',
    });

    const openBug = await service.createBug(src.id, {
      title: 'Negative payment accepted',
      testCaseId: tcFail.id,
      requirementId: req2.id,
      moduleId: modPay.id,
      severity: 'High',
      status: 'Fixed',
    });
    await service.createBug(src.id, {
      title: 'Minor login typo (already closed)',
      testCaseId: tcPass.id,
      moduleId: modAuth.id,
      severity: 'Low',
      status: 'Closed',
    });

    // 1. Retest Carry-Over Mode (Failed & Blocked only; Passed summarized as baseline notes; archive source)
    const carryOver = await service.cloneProjectForNewVersion({
      sourceProjectId: src.id,
      title: 'Billing Portal v1.1',
      buildVersion: '1.1',
      mode: 'failed_blocked_only',
      carryOverUnclosedBugs: true,
      archiveSourceProject: true,
    });
    expect(carryOver.summary.testCasesCloned).toBe(2);
    expect(carryOver.summary.passedSummarizedCount).toBe(1);
    expect(carryOver.summary.bugsCarriedOver).toBe(1);
    expect(carryOver.summary.sourceArchived).toBe(true);

    const v11Ws = await service.loadWorkspace(carryOver.project.id);
    expect(v11Ws.project.status).toBe('Active');
    expect(v11Ws.project.buildVersion).toBe('1.1');
    expect(v11Ws.modules.length).toBe(2);
    expect(v11Ws.roles.length).toBe(1);
    expect(v11Ws.requirements.length).toBe(2);
    expect(v11Ws.testRuns.length).toBe(0);
    expect(v11Ws.testCases.map((tc) => tc.id).sort()).toEqual([tcFail.id, tcBlocked.id].sort());
    expect(v11Ws.testCases.some((tc) => tc.id === tcPass.id || tc.id === tcDeprecated.id)).toBe(false);
    expect(v11Ws.bugs.map((b) => b.id)).toEqual([openBug.id]);
    expect(v11Ws.intake.scopeAgreementNotes).toContain('Previously Passed Baseline');
    expect(v11Ws.intake.scopeAgreementNotes).toContain(tcPass.id);
    expect(v11Ws.intake.scopeAgreementNotes).toContain('Valid cashier login succeeds');

    // Adding a brand-new test case for a new feature gets TC-005 (never collides with TC-001..TC-004)
    const newFeatureTc = await service.createTestCase(carryOver.project.id, {
      title: 'New feature: GCash QR checkout',
      testGroup: 'Functional',
    });
    expect(newFeatureTc.id).toBe('TC-005');

    // Source project was archived and remains completely untouched
    const srcAfter = await service.loadWorkspace(src.id);
    expect(srcAfter.project.status).toBe('Archived');
    expect(srcAfter.testCases.length).toBe(4);
    expect(srcAfter.testRuns.length).toBe(1);

    // 2. Full Regression Mode (all active non-deprecated test cases cloned, 0 old runs)
    const fullReg = await service.cloneProjectForNewVersion({
      sourceProjectId: src.id,
      title: 'Billing Portal v2.0',
      buildVersion: '2.0',
      mode: 'all_active',
      carryOverUnclosedBugs: true,
      archiveSourceProject: false,
    });
    expect(fullReg.summary.testCasesCloned).toBe(3);
    expect(fullReg.summary.passedSummarizedCount).toBe(0);
    const v20Ws = await service.loadWorkspace(fullReg.project.id);
    expect(v20Ws.testCases.map((tc) => tc.id).sort()).toEqual(
      [tcPass.id, tcFail.id, tcBlocked.id].sort(),
    );
    expect(v20Ws.testRuns.length).toBe(0);
  });

  it('automatically reduces high-resolution and oversized attached images while preserving small images and animated GIFs', () => {
    const resizeCalls: Array<{ width?: number; height?: number }> = [];
    const makeMockNativeImage = (w: number, h: number, jpegBytes: Buffer): ElectronNativeImageModule => ({
      createFromBuffer: () => ({
        isEmpty: () => false,
        getSize: () => ({ width: w, height: h }),
        resize: (opts) => {
          resizeCalls.push({ width: opts.width, height: opts.height });
          return {
            toJPEG: () => jpegBytes,
            toPNG: () => jpegBytes,
          };
        },
        toJPEG: () => jpegBytes,
      }),
    });

    // 1. High-res 4K landscape screenshot (3840x2160) -> resized to max width 1920 + JPEG
    const big4k = Buffer.alloc(3_000_000, 1);
    const smallJpeg = Buffer.alloc(120_000, 2);
    const res4k = optimizeAttachedImage(big4k, 'image/png', makeMockNativeImage(3840, 2160, smallJpeg));
    expect(res4k.wasReduced).toBe(true);
    expect(res4k.mimeType).toBe('image/jpeg');
    expect(res4k.extensionOverride).toBe('.jpg');
    expect(res4k.buffer.length).toBe(120_000);
    expect(resizeCalls[0]).toEqual({ width: MAX_STORED_IMAGE_DIM, height: undefined });

    // 2. High-res tall portrait screenshot (1440x3600) -> resized to max height 1920 + JPEG
    const resTall = optimizeAttachedImage(big4k, 'image/png', makeMockNativeImage(1440, 3600, smallJpeg));
    expect(resTall.wasReduced).toBe(true);
    expect(resizeCalls[1]).toEqual({ width: undefined, height: MAX_STORED_IMAGE_DIM });

    // 3. Within 1920px (1280x720) but heavy (> 450 KB PNG) -> compressed to JPEG when smaller
    const heavyPng = Buffer.alloc(900_000, 3);
    const resHeavy = optimizeAttachedImage(heavyPng, 'image/png', makeMockNativeImage(1280, 720, smallJpeg));
    expect(resHeavy.wasReduced).toBe(true);
    expect(resHeavy.mimeType).toBe('image/jpeg');

    // 4. Small crisp PNG (800x600, 80 KB) -> preserved untouched
    const smallPng = Buffer.alloc(80_000, 4);
    const resSmall = optimizeAttachedImage(smallPng, 'image/png', makeMockNativeImage(800, 600, smallJpeg));
    expect(resSmall.wasReduced).toBe(false);
    expect(resSmall.mimeType).toBe('image/png');
    expect(resSmall.buffer).toBe(smallPng);

    // 5. Animated GIF -> never raster-flattened
    const gifBuf = Buffer.alloc(2_000_000, 5);
    const resGif = optimizeAttachedImage(gifBuf, 'image/gif', makeMockNativeImage(3840, 2160, smallJpeg));
    expect(resGif.wasReduced).toBe(false);
    expect(resGif.mimeType).toBe('image/gif');
  });
});
