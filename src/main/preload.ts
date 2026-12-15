/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, MenuActionId, QaizenAPI } from '@shared/types';

const api: QaizenAPI = {
  app: {
    getState: () => ipcRenderer.invoke('app:getState'),
    acceptTerms: () => ipcRenderer.invoke('app:acceptTerms'),
    setActiveProject: (projectId) => ipcRenderer.invoke('app:setActiveProject', projectId),
    setTheme: (theme) => ipcRenderer.invoke('app:setTheme', theme),
    openProjectsFolder: () => ipcRenderer.invoke('app:openProjectsFolder'),
    openProjectFolder: (projectId) => ipcRenderer.invoke('app:openProjectFolder', projectId),
    openExternalUrl: (url) => ipcRenderer.invoke('app:openExternalUrl', url),
    onMenuAction: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, action: MenuActionId) => listener(action);
      ipcRenderer.on('menu:action', handler);
      return () => {
        ipcRenderer.removeListener('menu:action', handler);
      };
    },
    quit: () => ipcRenderer.invoke('app:quit'),
  },
  auth: {
    getStatus: () => ipcRenderer.invoke('auth:getStatus'),
    unlock: () => ipcRenderer.invoke('auth:unlock'),
    lock: () => ipcRenderer.invoke('auth:lock'),
    setConfig: (patch) => ipcRenderer.invoke('auth:setConfig', patch),
    onLocked: (listener) => {
      const handler = (_event: Electron.IpcRendererEvent, state: AppState) => listener(state);
      ipcRenderer.on('auth:locked', handler);
      return () => {
        ipcRenderer.removeListener('auth:locked', handler);
      };
    },
  },
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    create: (input) => ipcRenderer.invoke('projects:create', input),
    update: (input) => ipcRenderer.invoke('projects:update', input),
    archive: (projectId) => ipcRenderer.invoke('projects:archive', projectId),
    unarchive: (projectId) => ipcRenderer.invoke('projects:unarchive', projectId),
    delete: (projectId) => ipcRenderer.invoke('projects:delete', projectId),
    restore: (projectId) => ipcRenderer.invoke('projects:restore', projectId),
    purge: (projectId) => ipcRenderer.invoke('projects:purge', projectId),
    cloneForNewVersion: (input) => ipcRenderer.invoke('projects:cloneForNewVersion', input),
    seedSample: () => ipcRenderer.invoke('projects:seedSample'),
    loadWorkspace: (projectId) => ipcRenderer.invoke('projects:loadWorkspace', projectId),
  },
  modules: {
    create: (projectId, input) => ipcRenderer.invoke('modules:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('modules:update', projectId, input),
  },
  roles: {
    create: (projectId, input) => ipcRenderer.invoke('roles:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('roles:update', projectId, input),
  },
  accessItems: {
    create: (projectId, input) => ipcRenderer.invoke('accessItems:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('accessItems:update', projectId, input),
  },
  requirements: {
    create: (projectId, input) => ipcRenderer.invoke('requirements:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('requirements:update', projectId, input),
  },
  testCases: {
    create: (projectId, input) => ipcRenderer.invoke('testCases:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('testCases:update', projectId, input),
    duplicate: (projectId, testCaseId) => ipcRenderer.invoke('testCases:duplicate', projectId, testCaseId),
  },
  testRuns: {
    create: (projectId, input) => ipcRenderer.invoke('testRuns:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('testRuns:update', projectId, input),
    addCases: (projectId, runId, testCaseIds) =>
      ipcRenderer.invoke('testRuns:addCases', projectId, runId, testCaseIds),
    setResult: (projectId, input) => ipcRenderer.invoke('testRuns:setResult', projectId, input),
  },
  bugs: {
    create: (projectId, input) => ipcRenderer.invoke('bugs:create', projectId, input),
    update: (projectId, input) => ipcRenderer.invoke('bugs:update', projectId, input),
    duplicate: (projectId, bugId) => ipcRenderer.invoke('bugs:duplicate', projectId, bugId),
  },
  evidence: {
    pickAndAttach: (projectId, linkedType, linkedId, description, portfolioSafe) =>
      ipcRenderer.invoke('evidence:pickAndAttach', projectId, linkedType, linkedId, description, portfolioSafe),
    updateMeta: (projectId, evidenceId, patch) =>
      ipcRenderer.invoke('evidence:updateMeta', projectId, evidenceId, patch),
    remove: (projectId, evidenceId) => ipcRenderer.invoke('evidence:remove', projectId, evidenceId),
    openFile: (projectId, evidenceId) => ipcRenderer.invoke('evidence:openFile', projectId, evidenceId),
    getPreview: (projectId, evidenceId, variant) =>
      ipcRenderer.invoke('evidence:getPreview', projectId, evidenceId, variant),
  },
  trash: {
    getDeleteImpact: (projectId, entityType, id) =>
      ipcRenderer.invoke('trash:getDeleteImpact', projectId, entityType, id),
    softDelete: (projectId, entityType, id) =>
      ipcRenderer.invoke('trash:softDelete', projectId, entityType, id),
    restore: (projectId, entityType, id) =>
      ipcRenderer.invoke('trash:restore', projectId, entityType, id),
    purge: (projectId, entityType, id) =>
      ipcRenderer.invoke('trash:purge', projectId, entityType, id),
    getOverview: () => ipcRenderer.invoke('trash:getOverview'),
    restoreMyKaizen: (entityType, id) =>
      ipcRenderer.invoke('trash:restoreMyKaizen', entityType, id),
    purgeMyKaizen: (entityType, id) =>
      ipcRenderer.invoke('trash:purgeMyKaizen', entityType, id),
    purgeExpired: () => ipcRenderer.invoke('trash:purgeExpired'),
  },
  dailyLogs: {
    save: (projectId, input) => ipcRenderer.invoke('dailyLogs:save', projectId, input),
    getMetrics: (projectId, logDate) => ipcRenderer.invoke('dailyLogs:getMetrics', projectId, logDate),
  },
  achievements: {
    save: (projectId, input) => ipcRenderer.invoke('achievements:save', projectId, input),
  },
  kaizenIdeas: {
    save: (projectId, input) => ipcRenderer.invoke('kaizenIdeas:save', projectId, input),
  },
  weeklyReviews: {
    save: (projectId, input) => ipcRenderer.invoke('weeklyReviews:save', projectId, input),
  },
  myKaizen: {
    load: () => ipcRenderer.invoke('myKaizen:load'),
    saveDailyLog: (input) => ipcRenderer.invoke('myKaizen:saveDailyLog', input),
    deleteDailyLog: (id) => ipcRenderer.invoke('myKaizen:deleteDailyLog', id),
    getMetrics: (logDate, projectId) => ipcRenderer.invoke('myKaizen:getMetrics', logDate, projectId),
    saveAchievement: (input) => ipcRenderer.invoke('myKaizen:saveAchievement', input),
    deleteAchievement: (id) => ipcRenderer.invoke('myKaizen:deleteAchievement', id),
    saveKaizenIdea: (input) => ipcRenderer.invoke('myKaizen:saveKaizenIdea', input),
    deleteKaizenIdea: (id) => ipcRenderer.invoke('myKaizen:deleteKaizenIdea', id),
    saveWeeklyReview: (input) => ipcRenderer.invoke('myKaizen:saveWeeklyReview', input),
    pickAndAttachEvidence: (linkedId, description, portfolioSafe, linkedType) =>
      ipcRenderer.invoke('myKaizen:pickAndAttachEvidence', linkedId, description, portfolioSafe, linkedType),
    updateEvidenceMeta: (evidenceId, patch) =>
      ipcRenderer.invoke('myKaizen:updateEvidenceMeta', evidenceId, patch),
    removeEvidence: (evidenceId) => ipcRenderer.invoke('myKaizen:removeEvidence', evidenceId),
    openEvidenceFile: (evidenceId) => ipcRenderer.invoke('myKaizen:openEvidenceFile', evidenceId),
    getEvidencePreview: (evidenceId, variant) =>
      ipcRenderer.invoke('myKaizen:getEvidencePreview', evidenceId, variant),
    previewDailyPdf: (options) => ipcRenderer.invoke('myKaizen:previewDailyPdf', options),
    saveDailyPdf: (options, chooseLocation) =>
      ipcRenderer.invoke('myKaizen:saveDailyPdf', options, chooseLocation),
    previewRangePdf: (options) => ipcRenderer.invoke('myKaizen:previewRangePdf', options),
    saveRangePdf: (options, chooseLocation) =>
      ipcRenderer.invoke('myKaizen:saveRangePdf', options, chooseLocation),
    generateDailyDraftOffline: (logDate, projectId) =>
      ipcRenderer.invoke('myKaizen:generateDailyDraftOffline', logDate, projectId),
    summarizeDailyWithAi: (input) =>
      ipcRenderer.invoke('myKaizen:summarizeDailyWithAi', input),
    syncProjectAchievement: (projectId) =>
      ipcRenderer.invoke('myKaizen:syncProjectAchievement', projectId),
  },
  intake: {
    save: (projectId, input) => ipcRenderer.invoke('intake:save', projectId, input),
    saveDocument: (projectId, input) => ipcRenderer.invoke('intake:saveDocument', projectId, input),
    saveMilestone: (projectId, input) => ipcRenderer.invoke('intake:saveMilestone', projectId, input),
  },
  lessons: {
    save: (projectId, input) => ipcRenderer.invoke('lessons:save', projectId, input),
  },
  exports: {
    previewDaily: (projectId, options) => ipcRenderer.invoke('exports:previewDaily', projectId, options),
    saveDailyPdf: (projectId, options, chooseLocation) =>
      ipcRenderer.invoke('exports:saveDailyPdf', projectId, options, chooseLocation),
    previewProject: (projectId, options) =>
      ipcRenderer.invoke('exports:previewProject', projectId, options),
    saveProjectPdf: (projectId, options, chooseLocation) =>
      ipcRenderer.invoke('exports:saveProjectPdf', projectId, options, chooseLocation),
    openExportFile: (filePath) => ipcRenderer.invoke('exports:openExportFile', filePath),
  },
  ai: {
    saveApiKey: (rawApiKey) => ipcRenderer.invoke('ai:saveApiKey', rawApiKey),
    deleteApiKey: () => ipcRenderer.invoke('ai:deleteApiKey'),
    setModel: (model) => ipcRenderer.invoke('ai:setModel', model),
    setProjectEnabled: (projectId, enabled, consented) =>
      ipcRenderer.invoke('ai:setProjectEnabled', projectId, enabled, consented),
    testConnection: () => ipcRenderer.invoke('ai:testConnection'),
    previewMaskedInput: (inputText, maskSensitive, maskTerms) =>
      ipcRenderer.invoke('ai:previewMaskedInput', inputText, maskSensitive, maskTerms),
    runFeature: (request) => ipcRenderer.invoke('ai:runFeature', request),
  },
  backup: {
    exportProject: (projectId) => ipcRenderer.invoke('backup:exportProject', projectId),
    restoreProject: (recoveryKey) => ipcRenderer.invoke('backup:restoreProject', recoveryKey),
  },
  profile: {
    get: () => ipcRenderer.invoke('profile:get'),
    save: (input) => ipcRenderer.invoke('profile:save', input),
    applyRoleKey: (maintenanceRoleKey) =>
      ipcRenderer.invoke('profile:applyRoleKey', maintenanceRoleKey),
    getDevice: () => ipcRenderer.invoke('profile:getDevice'),
    getRoles: () => ipcRenderer.invoke('profile:getRoles'),
  },
  address: {
    getCountries: () => ipcRenderer.invoke('address:getCountries'),
    getPhRegions: () => ipcRenderer.invoke('address:getPhRegions'),
    getStatesOrProvinces: (countryCode, countryName, regionCode) =>
      ipcRenderer.invoke('address:getStatesOrProvinces', countryCode, countryName, regionCode),
    getCities: (params) => ipcRenderer.invoke('address:getCities', params),
    getPhBarangays: (cityCode) => ipcRenderer.invoke('address:getPhBarangays', cityCode),
    resolvePostalCodes: (input) => ipcRenderer.invoke('address:resolvePostalCodes', input),
  },
  vault: {
    getStatus: () => ipcRenderer.invoke('vault:getStatus'),
    prepareKey: () => ipcRenderer.invoke('vault:prepareKey'),
    downloadRecoveryKeyFile: (recoveryKey, keyFingerprintSha256) =>
      ipcRenderer.invoke('vault:downloadRecoveryKeyFile', recoveryKey, keyFingerprintSha256),
    activateEncryption: (recoveryKey) => ipcRenderer.invoke('vault:activateEncryption', recoveryKey),
    unlockWithRecoveryKey: (recoveryKey) =>
      ipcRenderer.invoke('vault:unlockWithRecoveryKey', recoveryKey),
    verifyRecoveryKey: (recoveryKey) => ipcRenderer.invoke('vault:verifyRecoveryKey', recoveryKey),
    exportCurrentRecoveryKey: () => ipcRenderer.invoke('vault:exportCurrentRecoveryKey'),
    rotateKey: (newRecoveryKey) => ipcRenderer.invoke('vault:rotateKey', newRecoveryKey),
  },
};

contextBridge.exposeInMainWorld('qaizen', api);
