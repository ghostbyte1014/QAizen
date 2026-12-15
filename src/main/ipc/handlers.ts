/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type {
  AddressPostalLookupInput,
  AiRunRequest,
  CloneProjectForNewVersionInput,
  CreateAccessItemInput,
  CreateBugInput,
  CreateModuleInput,
  CreateProjectInput,
  CreateRequirementInput,
  CreateRoleInput,
  CreateTestCaseInput,
  CreateTestRunInput,
  DailyExportOptions,
  DateRangeExportOptions,
  DeletableEntityType,
  EvidenceLinkType,
  MediaPreviewVariant,
  MyKaizenDeletableType,
  ProjectExportOptions,
  SaveAchievementInput,
  SaveDailyLogInput,
  SaveDocumentItemInput,
  SaveIntakeInput,
  SaveKaizenIdeaInput,
  SaveLessonLearnedInput,
  SaveMilestoneInput,
  SaveUserProfileInput,
  SaveWeeklyReviewInput,
  SetTestResultInput,
  UpdateAccessItemInput,
  UpdateBugInput,
  UpdateModuleInput,
  UpdateProjectInput,
  UpdateRequirementInput,
  UpdateRoleInput,
  UpdateTestCaseInput,
  UpdateTestRunInput,
} from '@shared/types';
import type { AppTheme } from '@shared/constants';
import { LocalPdfDeliveryAdapter } from '../providers/shareDelivery';
import { buildRecoveryKeyFileContent } from '../security/dataVault';
import {
  buildDailyExportHtml,
  buildDateRangeOrAchievementExportHtml,
  buildGlobalDailyExportHtml,
  buildProjectExportHtml,
} from '../services/exportService';
import type { QaizenService } from '../services/qaizenService';

const pdfDelivery = new LocalPdfDeliveryAdapter();

function withProfileAuthor<T extends { authorName: string }>(
  service: QaizenService,
  options: T,
): T {
  const profileAuthor = service.getProfile().displayName.trim();
  if (!profileAuthor) return options;
  return { ...options, authorName: profileAuthor };
}

async function renderHtmlToPdfBuffer(html: string): Promise<Buffer> {
  const tmpHtml = path.join(os.tmpdir(), `qaizen-export-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
  fs.writeFileSync(tmpHtml, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      javascript: false,
    },
  });
  try {
    await win.loadFile(tmpHtml);
    return await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="font-size:8px;color:#777268;width:100%;text-align:right;padding:0 15mm;font-family:Segoe UI,Arial,sans-serif;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
    });
  } finally {
    win.destroy();
    if (fs.existsSync(tmpHtml)) {
      fs.unlinkSync(tmpHtml);
    }
  }
}

export function registerIpcHandlers(
  service: QaizenService,
  getMainWindow: () => BrowserWindow | null,
): void {
  // --- App lifecycle & state ---
  ipcMain.handle('app:getState', () => service.getAppState());
  ipcMain.handle('app:acceptTerms', () => service.acceptTerms());
  ipcMain.handle('app:setActiveProject', (_e, projectId: string | null) =>
    service.setActiveProject(projectId),
  );
  ipcMain.handle('app:setTheme', (_e, theme: AppTheme) => service.setTheme(theme));
  ipcMain.handle('app:openExternalUrl', async (_e, url: string) => {
    if (/^https:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });
  ipcMain.handle('app:openProjectsFolder', async () => {
    const state = service.getAppState();
    if (state.auth.isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    await shell.openPath(state.projectsDir);
  });
  ipcMain.handle('app:openProjectFolder', async (_e, projectId: string) => {
    const folder = service.getProjectFolderPath(projectId);
    await shell.openPath(folder);
  });
  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  // --- Windows Security Authentication ---
  ipcMain.handle('auth:getStatus', () => service.getAuthStatus());
  ipcMain.handle('auth:unlock', async () => {
    const win = getMainWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    return service.unlock();
  });
  ipcMain.handle('auth:lock', () => {
    const state = service.lock();
    getMainWindow()?.webContents.send('auth:locked', state);
    return state;
  });
  ipcMain.handle(
    'auth:setConfig',
    async (_e, patch: { requireWindowsAuth?: boolean; autoLockMinutes?: number }) => {
      const win = getMainWindow();
      if (win) win.focus();
      return service.setAuthConfig(patch);
    },
  );

  // --- Projects ---
  ipcMain.handle('projects:list', () => service.listProjects());
  ipcMain.handle('projects:create', (_e, input: CreateProjectInput) => service.createProject(input));
  ipcMain.handle('projects:update', (_e, input: UpdateProjectInput) => service.updateProject(input));
  ipcMain.handle('projects:archive', (_e, projectId: string) => service.archiveProject(projectId));
  ipcMain.handle('projects:unarchive', (_e, projectId: string) =>
    service.unarchiveProject(projectId),
  );
  ipcMain.handle('projects:delete', (_e, projectId: string) => service.deleteProject(projectId));
  ipcMain.handle('projects:restore', (_e, projectId: string) => service.restoreProject(projectId));
  ipcMain.handle('projects:purge', (_e, projectId: string) => service.purgeProject(projectId));
  ipcMain.handle('projects:cloneForNewVersion', (_e, input: CloneProjectForNewVersionInput) =>
    service.cloneProjectForNewVersion(input),
  );
  ipcMain.handle('projects:seedSample', () => service.seedSampleProject());
  ipcMain.handle('projects:loadWorkspace', (_e, projectId: string) =>
    service.loadWorkspace(projectId),
  );

  // --- Modules ---
  ipcMain.handle('modules:create', (_e, projectId: string, input: CreateModuleInput) =>
    service.createModule(projectId, input),
  );
  ipcMain.handle('modules:update', (_e, projectId: string, input: UpdateModuleInput) =>
    service.updateModule(projectId, input),
  );

  // --- Roles & Access Checklist ---
  ipcMain.handle('roles:create', (_e, projectId: string, input: CreateRoleInput) =>
    service.createRole(projectId, input),
  );
  ipcMain.handle('roles:update', (_e, projectId: string, input: UpdateRoleInput) =>
    service.updateRole(projectId, input),
  );
  ipcMain.handle('accessItems:create', (_e, projectId: string, input: CreateAccessItemInput) =>
    service.createAccessItem(projectId, input),
  );
  ipcMain.handle('accessItems:update', (_e, projectId: string, input: UpdateAccessItemInput) =>
    service.updateAccessItem(projectId, input),
  );

  // --- Requirements ---
  ipcMain.handle('requirements:create', (_e, projectId: string, input: CreateRequirementInput) =>
    service.createRequirement(projectId, input),
  );
  ipcMain.handle('requirements:update', (_e, projectId: string, input: UpdateRequirementInput) =>
    service.updateRequirement(projectId, input),
  );

  // --- Test Cases ---
  ipcMain.handle('testCases:create', (_e, projectId: string, input: CreateTestCaseInput) =>
    service.createTestCase(projectId, input),
  );
  ipcMain.handle('testCases:update', (_e, projectId: string, input: UpdateTestCaseInput) =>
    service.updateTestCase(projectId, input),
  );
  ipcMain.handle('testCases:duplicate', (_e, projectId: string, testCaseId: string) =>
    service.duplicateTestCase(projectId, testCaseId),
  );

  // --- Test Runs & Results ---
  ipcMain.handle('testRuns:create', (_e, projectId: string, input: CreateTestRunInput) =>
    service.createTestRun(projectId, input),
  );
  ipcMain.handle('testRuns:update', (_e, projectId: string, input: UpdateTestRunInput) =>
    service.updateTestRun(projectId, input),
  );
  ipcMain.handle('testRuns:addCases', (_e, projectId: string, runId: string, testCaseIds: string[]) =>
    service.addCasesToRun(projectId, runId, testCaseIds),
  );
  ipcMain.handle('testRuns:setResult', (_e, projectId: string, input: SetTestResultInput) =>
    service.setTestResult(projectId, input),
  );

  // --- Bugs ---
  ipcMain.handle('bugs:create', (_e, projectId: string, input: CreateBugInput) =>
    service.createBug(projectId, input),
  );
  ipcMain.handle('bugs:update', (_e, projectId: string, input: UpdateBugInput) =>
    service.updateBug(projectId, input),
  );
  ipcMain.handle('bugs:duplicate', (_e, projectId: string, bugId: string) =>
    service.duplicateBug(projectId, bugId),
  );

  // --- Evidence ---
  ipcMain.handle(
    'evidence:pickAndAttach',
    async (
      _e,
      projectId: string,
      linkedType: EvidenceLinkType,
      linkedId: string,
      description?: string,
      portfolioSafe?: boolean,
    ) => {
      // Ensure unlocked before opening native file picker
      if (service.getAuthStatus().isLocked) {
        throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
      }
      const win = getMainWindow();
      const options: Electron.OpenDialogOptions = {
        title: 'Attach Evidence (copied into project evidence/ folder)',
        properties: ['openFile', 'multiSelections'],
        filters: [
          {
            name: 'Evidence Files',
            extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'mp4', 'webm', 'pdf', 'json', 'txt', 'log', 'csv', 'har', 'md'],
          },
          { name: 'All Files', extensions: ['*'] },
        ],
      };
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);

      if (picked.canceled || picked.filePaths.length === 0) {
        return [];
      }
      return service.attachEvidenceFiles(
        projectId,
        linkedType,
        linkedId,
        picked.filePaths,
        description ?? '',
        portfolioSafe ?? false,
      );
    },
  );
  ipcMain.handle(
    'evidence:updateMeta',
    (_e, projectId: string, evidenceId: string, patch: { description?: string; portfolioSafe?: boolean }) =>
      service.updateEvidenceMeta(projectId, evidenceId, patch),
  );
  ipcMain.handle('evidence:remove', (_e, projectId: string, evidenceId: string) =>
    service.removeEvidence(projectId, evidenceId),
  );
  ipcMain.handle('evidence:openFile', async (_e, projectId: string, evidenceId: string) => {
    const absPath = await service.resolveEvidenceOpenablePath(projectId, evidenceId);
    await shell.openPath(absPath);
  });
  ipcMain.handle(
    'evidence:getPreview',
    (_e, projectId: string, evidenceId: string, variant?: MediaPreviewVariant) =>
      service.getEvidencePreview(projectId, evidenceId, variant ?? 'thumb'),
  );

  // --- Trash & Deletion ---
  ipcMain.handle(
    'trash:getDeleteImpact',
    (_e, projectId: string, entityType: DeletableEntityType, id: string) =>
      service.getDeleteImpact(projectId, entityType, id),
  );
  ipcMain.handle(
    'trash:softDelete',
    (_e, projectId: string, entityType: DeletableEntityType, id: string) =>
      service.softDelete(projectId, entityType, id),
  );
  ipcMain.handle(
    'trash:restore',
    (_e, projectId: string, entityType: DeletableEntityType, id: string) =>
      service.restoreFromTrash(projectId, entityType, id),
  );
  ipcMain.handle(
    'trash:purge',
    (_e, projectId: string, entityType: DeletableEntityType, id: string) =>
      service.purgeFromTrash(projectId, entityType, id),
  );
  ipcMain.handle('trash:getOverview', () => service.getRecycleBinOverview());
  ipcMain.handle(
    'trash:restoreMyKaizen',
    (_e, entityType: MyKaizenDeletableType, id: string) =>
      service.restoreGlobalItem(entityType, id),
  );
  ipcMain.handle(
    'trash:purgeMyKaizen',
    (_e, entityType: MyKaizenDeletableType, id: string) =>
      service.purgeGlobalItem(entityType, id),
  );
  ipcMain.handle('trash:purgeExpired', () => service.purgeExpiredRecycleBinItems());

  // --- Phase 2: Daily Logs, Achievements, Kaizen Ideas, Weekly Hansei ---
  ipcMain.handle('dailyLogs:save', (_e, projectId: string, input: SaveDailyLogInput) =>
    service.saveDailyLog(projectId, input),
  );
  ipcMain.handle('dailyLogs:getMetrics', (_e, projectId: string, logDate: string) =>
    service.getDailyMetrics(projectId, logDate),
  );
  ipcMain.handle('achievements:save', (_e, projectId: string, input: SaveAchievementInput) =>
    service.saveAchievement(projectId, input),
  );
  ipcMain.handle('kaizenIdeas:save', (_e, projectId: string, input: SaveKaizenIdeaInput) =>
    service.saveKaizenIdea(projectId, input),
  );
  ipcMain.handle('weeklyReviews:save', (_e, projectId: string, input: SaveWeeklyReviewInput) =>
    service.saveWeeklyReview(projectId, input),
  );

  // --- Global Personal MyKaizen (outside projects) ---
  ipcMain.handle('myKaizen:load', () => service.loadMyKaizen());
  ipcMain.handle('myKaizen:saveDailyLog', (_e, input: SaveDailyLogInput) =>
    service.saveGlobalDailyLog(input),
  );
  ipcMain.handle('myKaizen:deleteDailyLog', (_e, id: string) =>
    service.deleteGlobalDailyLog(id),
  );
  ipcMain.handle('myKaizen:getMetrics', (_e, logDate: string, projectId?: string | null) =>
    service.getGlobalDailyMetrics(logDate, projectId),
  );
  ipcMain.handle('myKaizen:saveAchievement', (_e, input: SaveAchievementInput) =>
    service.saveGlobalAchievement(input),
  );
  ipcMain.handle('myKaizen:deleteAchievement', (_e, id: string) =>
    service.deleteGlobalAchievement(id),
  );
  ipcMain.handle('myKaizen:saveKaizenIdea', (_e, input: SaveKaizenIdeaInput) =>
    service.saveGlobalKaizenIdea(input),
  );
  ipcMain.handle('myKaizen:deleteKaizenIdea', (_e, id: string) =>
    service.deleteGlobalKaizenIdea(id),
  );
  ipcMain.handle('myKaizen:saveWeeklyReview', (_e, input: SaveWeeklyReviewInput) =>
    service.saveGlobalWeeklyReview(input),
  );
  ipcMain.handle(
    'myKaizen:pickAndAttachEvidence',
    async (
      _e,
      linkedId: string,
      description?: string,
      portfolioSafe?: boolean,
      linkedType?: 'log_entry' | 'achievement',
    ) => {
      if (service.getAuthStatus().isLocked) {
        throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
      }
      const win = getMainWindow();
      const options: Electron.OpenDialogOptions = {
        title: 'Attach Media / Screenshot (Internal Only — stored in local MyKaizen evidence folder)',
        properties: ['openFile', 'multiSelections'],
      };
      const picked = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (picked.canceled || picked.filePaths.length === 0) return [];
      return service.attachGlobalEvidenceFiles(
        linkedId,
        picked.filePaths,
        description ?? '',
        portfolioSafe ?? false,
        linkedType ?? 'log_entry',
      );
    },
  );
  ipcMain.handle(
    'myKaizen:updateEvidenceMeta',
    (_e, evidenceId: string, patch: { description?: string; portfolioSafe?: boolean }) =>
      service.updateGlobalEvidenceMeta(evidenceId, patch),
  );
  ipcMain.handle('myKaizen:removeEvidence', (_e, evidenceId: string) =>
    service.removeGlobalEvidence(evidenceId),
  );
  ipcMain.handle('myKaizen:openEvidenceFile', async (_e, evidenceId: string) => {
    const absPath = await service.resolveGlobalEvidenceOpenablePath(evidenceId);
    await shell.openPath(absPath);
  });
  ipcMain.handle(
    'myKaizen:getEvidencePreview',
    (_e, evidenceId: string, variant?: MediaPreviewVariant) =>
      service.getGlobalEvidencePreview(evidenceId, variant ?? 'thumb'),
  );
  ipcMain.handle('myKaizen:previewDailyPdf', async (_e, options: DailyExportOptions) => {
    const resolvedOptions = withProfileAuthor(service, options);
    const myKaizen = await service.loadMyKaizen();
    const metrics = await service.getGlobalDailyMetrics(
      resolvedOptions.logDate,
      resolvedOptions.projectId ?? null,
    );
    return buildGlobalDailyExportHtml(
      myKaizen,
      service.getMyKaizenRootDir(),
      metrics,
      resolvedOptions,
      service.getVault(),
    );
  });
  ipcMain.handle(
    'myKaizen:generateDailyDraftOffline',
    (_e, logDate: string, projectId?: string | null) =>
      service.generateDailyDraftOffline(logDate, projectId),
  );
  ipcMain.handle(
    'myKaizen:summarizeDailyWithAi',
    (
      _e,
      input: {
        logDate: string;
        projectId?: string | null;
        maskSensitive?: boolean;
        maskTerms?: string[];
      },
    ) => service.summarizeDailyWithAi(input),
  );
  ipcMain.handle('myKaizen:syncProjectAchievement', (_e, projectId: string) =>
    service.syncCompletedProjectAchievement(projectId),
  );
  ipcMain.handle(
    'myKaizen:saveDailyPdf',
    async (_e, options: DailyExportOptions, chooseLocation = false) => {
      const resolvedOptions = withProfileAuthor(service, options);
      const myKaizen = await service.loadMyKaizen();
      const metrics = await service.getGlobalDailyMetrics(
        resolvedOptions.logDate,
        resolvedOptions.projectId ?? null,
      );
      const preview = buildGlobalDailyExportHtml(
        myKaizen,
        service.getMyKaizenRootDir(),
        metrics,
        resolvedOptions,
        service.getVault(),
      );

      const defaultDir = service.getGlobalExportsDailyDir();
      let destPath = path.join(defaultDir, preview.suggestedFilename);
      if (chooseLocation) {
        const win = getMainWindow();
        const saveOpts: Electron.SaveDialogOptions = {
          title: 'Save Personal Accomplishment PDF',
          defaultPath: destPath,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        };
        const chosen = win
          ? await dialog.showSaveDialog(win, saveOpts)
          : await dialog.showSaveDialog(saveOpts);
        if (chosen.canceled || !chosen.filePath) {
          return { savedPath: '', fileName: preview.suggestedFilename, canceled: true };
        }
        destPath = chosen.filePath;
      }

      const pdfBuffer = await renderHtmlToPdfBuffer(preview.html);
      const delivered = await pdfDelivery.deliverPdf({
        pdfBuffer,
        destPath,
        password: options.pdfPassword,
      });
      return { savedPath: delivered.savedPath, fileName: delivered.fileName };
    },
  );
  ipcMain.handle('myKaizen:previewRangePdf', async (_e, options: DateRangeExportOptions) => {
    const resolvedOptions = withProfileAuthor(service, options);
    const [myKaizen, projects] = await Promise.all([
      service.loadMyKaizen(),
      service.listProjects(),
    ]);
    const scopedTitle = resolvedOptions.projectId
      ? projects.find((p) => p.id === resolvedOptions.projectId)?.title ?? null
      : null;
    const { days, totals } = resolvedOptions.achievementId
      ? {
          days: [],
          totals: {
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
          },
        }
      : await service.collectDateRangeBreakdown(
          resolvedOptions.startDate,
          resolvedOptions.endDate,
          resolvedOptions.projectId ?? null,
          resolvedOptions.includeUnloggedActivity,
          myKaizen,
        );
    return buildDateRangeOrAchievementExportHtml(
      myKaizen,
      days,
      totals,
      resolvedOptions,
      scopedTitle,
      service.getMyKaizenRootDir(),
      service.getVault(),
    );
  });
  ipcMain.handle(
    'myKaizen:saveRangePdf',
    async (_e, options: DateRangeExportOptions, chooseLocation = false) => {
      const resolvedOptions = withProfileAuthor(service, options);
      const [myKaizen, projects] = await Promise.all([
        service.loadMyKaizen(),
        service.listProjects(),
      ]);
      const scopedTitle = resolvedOptions.projectId
        ? projects.find((p) => p.id === resolvedOptions.projectId)?.title ?? null
        : null;
      const { days, totals } = resolvedOptions.achievementId
        ? {
            days: [],
            totals: {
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
            },
          }
        : await service.collectDateRangeBreakdown(
            resolvedOptions.startDate,
            resolvedOptions.endDate,
            resolvedOptions.projectId ?? null,
            resolvedOptions.includeUnloggedActivity,
            myKaizen,
          );
      const preview = buildDateRangeOrAchievementExportHtml(
        myKaizen,
        days,
        totals,
        resolvedOptions,
        scopedTitle,
        service.getMyKaizenRootDir(),
        service.getVault(),
      );

      const defaultDir = service.getGlobalExportsDailyDir();
      let destPath = path.join(defaultDir, preview.suggestedFilename);
      if (chooseLocation) {
        const win = getMainWindow();
        const saveOpts: Electron.SaveDialogOptions = {
          title: options.achievementId
            ? 'Save Achievement PDF'
            : 'Save Accomplishment Summary PDF',
          defaultPath: destPath,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        };
        const chosen = win
          ? await dialog.showSaveDialog(win, saveOpts)
          : await dialog.showSaveDialog(saveOpts);
        if (chosen.canceled || !chosen.filePath) {
          return { savedPath: '', fileName: preview.suggestedFilename, canceled: true };
        }
        destPath = chosen.filePath;
      }

      const pdfBuffer = await renderHtmlToPdfBuffer(preview.html);
      const delivered = await pdfDelivery.deliverPdf({
        pdfBuffer,
        destPath,
        password: options.pdfPassword,
      });
      return { savedPath: delivered.savedPath, fileName: delivered.fileName };
    },
  );

  // --- Phase 4 & 5: Intake Questionnaire, Documents, Milestones & Lessons Learned ---
  ipcMain.handle('intake:save', (_e, projectId: string, input: SaveIntakeInput) =>
    service.saveIntake(projectId, input),
  );
  ipcMain.handle('intake:saveDocument', (_e, projectId: string, input: SaveDocumentItemInput) =>
    service.saveDocumentItem(projectId, input),
  );
  ipcMain.handle('intake:saveMilestone', (_e, projectId: string, input: SaveMilestoneInput) =>
    service.saveMilestone(projectId, input),
  );
  ipcMain.handle('lessons:save', (_e, projectId: string, input: SaveLessonLearnedInput) =>
    service.saveLessonLearned(projectId, input),
  );

  // --- Phase 3: Daily & Project PDF Exports ---
  ipcMain.handle('exports:previewDaily', async (_e, projectId: string, options: DailyExportOptions) => {
    const resolvedOptions = withProfileAuthor(service, options);
    const workspace = await service.loadWorkspace(projectId);
    const metrics = await service.getDailyMetrics(projectId, resolvedOptions.logDate);
    return buildDailyExportHtml(workspace, metrics, resolvedOptions, service.getVault());
  });

  ipcMain.handle(
    'exports:saveDailyPdf',
    async (_e, projectId: string, options: DailyExportOptions, chooseLocation = false) => {
      const resolvedOptions = withProfileAuthor(service, options);
      const workspace = await service.loadWorkspace(projectId);
      const metrics = await service.getDailyMetrics(projectId, resolvedOptions.logDate);
      const preview = buildDailyExportHtml(workspace, metrics, resolvedOptions, service.getVault());

      const defaultDir = path.join(workspace.project.folderPath, 'exports', 'daily');
      fs.mkdirSync(defaultDir, { recursive: true });
      let destPath = path.join(defaultDir, preview.suggestedFilename);

      if (chooseLocation) {
        const win = getMainWindow();
        const saveOpts: Electron.SaveDialogOptions = {
          title: 'Save Daily QA PDF Export',
          defaultPath: destPath,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        };
        const chosen = win
          ? await dialog.showSaveDialog(win, saveOpts)
          : await dialog.showSaveDialog(saveOpts);
        if (chosen.canceled || !chosen.filePath) {
          return { savedPath: '', fileName: preview.suggestedFilename, canceled: true };
        }
        destPath = chosen.filePath;
      }

      const pdfBuffer = await renderHtmlToPdfBuffer(preview.html);
      const delivered = await pdfDelivery.deliverPdf({
        pdfBuffer,
        destPath,
        password: options.pdfPassword,
      });
      return { savedPath: delivered.savedPath, fileName: delivered.fileName };
    },
  );

  ipcMain.handle('exports:previewProject', async (_e, projectId: string, options: ProjectExportOptions) => {
    const resolvedOptions = withProfileAuthor(service, options);
    const [workspace, myKaizen] = await Promise.all([
      service.loadWorkspace(projectId),
      service.loadMyKaizen(),
    ]);
    return buildProjectExportHtml(workspace, resolvedOptions, myKaizen, service.getVault());
  });

  ipcMain.handle(
    'exports:saveProjectPdf',
    async (_e, projectId: string, options: ProjectExportOptions, chooseLocation = false) => {
      const resolvedOptions = withProfileAuthor(service, options);
      const [workspace, myKaizen] = await Promise.all([
        service.loadWorkspace(projectId),
        service.loadMyKaizen(),
      ]);
      const preview = buildProjectExportHtml(workspace, resolvedOptions, myKaizen, service.getVault());

      const defaultDir = path.join(workspace.project.folderPath, 'exports', 'project');
      fs.mkdirSync(defaultDir, { recursive: true });
      let destPath = path.join(defaultDir, preview.suggestedFilename);

      if (chooseLocation) {
        const win = getMainWindow();
        const saveOpts: Electron.SaveDialogOptions = {
          title: 'Save Project QA Report PDF',
          defaultPath: destPath,
          filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
        };
        const chosen = win
          ? await dialog.showSaveDialog(win, saveOpts)
          : await dialog.showSaveDialog(saveOpts);
        if (chosen.canceled || !chosen.filePath) {
          return { savedPath: '', fileName: preview.suggestedFilename, canceled: true };
        }
        destPath = chosen.filePath;
      }

      const pdfBuffer = await renderHtmlToPdfBuffer(preview.html);
      const delivered = await pdfDelivery.deliverPdf({
        pdfBuffer,
        destPath,
        password: options.pdfPassword,
      });
      return { savedPath: delivered.savedPath, fileName: delivered.fileName };
    },
  );

  ipcMain.handle('exports:openExportFile', async (_e, filePath: string) => {
    if (service.getAuthStatus().isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    await shell.openPath(filePath);
  });

  // --- Phase 6: Groq AI Assistance ---
  ipcMain.handle('ai:saveApiKey', (_e, rawApiKey: string) => service.saveAiApiKey(rawApiKey));
  ipcMain.handle('ai:deleteApiKey', () => service.deleteAiApiKey());
  ipcMain.handle('ai:setModel', (_e, model: string) => service.setAiModel(model));
  ipcMain.handle(
    'ai:setProjectEnabled',
    (_e, projectId: string, enabled: boolean, consented: boolean) =>
      service.setProjectAiEnabled(projectId, enabled, consented),
  );
  ipcMain.handle('ai:testConnection', () => service.testAiConnection());
  ipcMain.handle(
    'ai:previewMaskedInput',
    (_e, inputText: string, maskSensitive: boolean, maskTerms: string[]) =>
      service.previewAiMaskedInput(inputText, maskSensitive, maskTerms),
  );
  ipcMain.handle('ai:runFeature', (_e, request: AiRunRequest) => service.runAiFeature(request));

  // --- Phase 7: Project Backup & Restore ---
  ipcMain.handle('backup:exportProject', async (_e, projectId: string) => {
    if (service.getAuthStatus().isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    const win = getMainWindow();
    const opts: Electron.OpenDialogOptions = {
      title: 'Choose Destination Folder for QAizen Project Backup',
      properties: ['openDirectory', 'createDirectory'],
    };
    const picked = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts);
    if (picked.canceled || picked.filePaths.length === 0) {
      return { backupPath: '', fileCount: 0, canceled: true };
    }
    return service.backupProjectToFolder(projectId, picked.filePaths[0]);
  });

  ipcMain.handle('backup:restoreProject', async (_e, recoveryKey?: string) => {
    if (service.getAuthStatus().isLocked) {
      throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
    }
    const win = getMainWindow();
    const opts: Electron.OpenDialogOptions = {
      title: 'Select a QAizen Backup Folder (containing project.db)',
      properties: ['openDirectory'],
    };
    const picked = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts);
    if (picked.canceled || picked.filePaths.length === 0) {
      return { canceled: true };
    }
    const project = await service.restoreProjectFromFolder(picked.filePaths[0], recoveryKey);
    return { project };
  });

  // --- Dynamic Profile, Signed Role Key & Hashed Device Identity ---
  ipcMain.handle('profile:get', () => service.getProfile());
  ipcMain.handle('profile:save', (_e, input: SaveUserProfileInput) => service.saveProfile(input));
  ipcMain.handle('profile:applyRoleKey', (_e, maintenanceRoleKey: string) =>
    service.applyMaintenanceRoleKey(maintenanceRoleKey),
  );
  ipcMain.handle('profile:getDevice', () => service.getDeviceIdentity());
  ipcMain.handle('profile:getRoles', () => service.getAvailableRoles());

  // --- Cascading Address API & Automatic Postal/ZIP Code Resolution ---
  ipcMain.handle('address:getCountries', () => service.getAddressService().getCountries());
  ipcMain.handle('address:getPhRegions', () => service.getAddressService().getPhRegions());
  ipcMain.handle(
    'address:getStatesOrProvinces',
    (_e, countryCode: string, countryName: string, regionCode?: string) =>
      service.getAddressService().getStatesOrProvinces(countryCode, countryName, regionCode),
  );
  ipcMain.handle(
    'address:getCities',
    (
      _e,
      params: {
        countryCode: string;
        countryName: string;
        regionCode?: string;
        provinceCode?: string;
        provinceName: string;
      },
    ) => service.getAddressService().getCities(params),
  );
  ipcMain.handle('address:getPhBarangays', (_e, cityCode: string) =>
    service.getAddressService().getPhBarangays(cityCode),
  );
  ipcMain.handle('address:resolvePostalCodes', (_e, input: AddressPostalLookupInput) =>
    service.getAddressService().resolvePostalCodes(input),
  );

  // --- At-Rest AES-256-GCM Encryption Vault & Downloadable Recovery Key ---
  ipcMain.handle('vault:getStatus', () => service.getVaultStatus());
  ipcMain.handle('vault:prepareKey', () => service.prepareVaultKey());
  ipcMain.handle(
    'vault:downloadRecoveryKeyFile',
    async (_e, recoveryKey: string, keyFingerprintSha256: string) => {
      if (service.getAuthStatus().isLocked) {
        throw new Error('AUTH_REQUIRED: Unlock QAizen first.');
      }
      const win = getMainWindow();
      const stamp = new Date().toISOString().slice(0, 10);
      const saveOpts: Electron.SaveDialogOptions = {
        title: 'Save QAizen Encryption Recovery Key (Store Safely Offline)',
        defaultPath: path.join(app.getPath('documents'), `QAizen-Recovery-Key_${stamp}.txt`),
        filters: [{ name: 'Recovery Key Text File', extensions: ['txt'] }],
      };
      const chosen = win
        ? await dialog.showSaveDialog(win, saveOpts)
        : await dialog.showSaveDialog(saveOpts);
      if (chosen.canceled || !chosen.filePath) {
        return { savedPath: '', canceled: true };
      }
      const content = buildRecoveryKeyFileContent(recoveryKey, keyFingerprintSha256);
      fs.writeFileSync(chosen.filePath, content, 'utf8');
      return { savedPath: chosen.filePath };
    },
  );
  ipcMain.handle('vault:activateEncryption', (_e, recoveryKey: string) =>
    service.activateVaultEncryption(recoveryKey),
  );
  ipcMain.handle('vault:unlockWithRecoveryKey', (_e, recoveryKey: string) =>
    service.unlockVaultWithRecoveryKey(recoveryKey),
  );
  ipcMain.handle('vault:verifyRecoveryKey', (_e, recoveryKey: string) =>
    service.verifyVaultRecoveryKey(recoveryKey),
  );
  ipcMain.handle('vault:exportCurrentRecoveryKey', async () => {
    const exported = await service.exportCurrentRecoveryKeyAuthorized();
    const win = getMainWindow();
    const stamp = new Date().toISOString().slice(0, 10);
    const saveOpts: Electron.SaveDialogOptions = {
      title: 'Download Copy of QAizen Recovery Key',
      defaultPath: path.join(app.getPath('documents'), `QAizen-Recovery-Key_${stamp}.txt`),
      filters: [{ name: 'Recovery Key Text File', extensions: ['txt'] }],
    };
    const chosen = win
      ? await dialog.showSaveDialog(win, saveOpts)
      : await dialog.showSaveDialog(saveOpts);
    if (chosen.canceled || !chosen.filePath) {
      return { savedPath: '', canceled: true };
    }
    const content = buildRecoveryKeyFileContent(
      exported.recoveryKey,
      exported.keyFingerprintSha256,
    );
    fs.writeFileSync(chosen.filePath, content, 'utf8');
    return { savedPath: chosen.filePath, message: 'Recovery Key copy saved securely.' };
  });
  ipcMain.handle('vault:rotateKey', (_e, newRecoveryKey: string) =>
    service.rotateVaultKey(newRecoveryKey),
  );
}
