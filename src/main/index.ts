/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import { app, BrowserWindow, Menu, powerMonitor, safeStorage, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME } from '@shared/constants';
import type { MenuActionId } from '@shared/types';
import { registerIpcHandlers } from './ipc/handlers';
import { QaizenService } from './services/qaizenService';

let mainWindow: BrowserWindow | null = null;
let service: QaizenService | null = null;

function sendMenuAction(action: MenuActionId): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
  mainWindow.webContents.send('menu:action', action);
}

function createMenu(): void {
  const isDev = Boolean(process.env.QAIZEN_DEV_SERVER_URL);
  const template: Electron.MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New QA Project...',
          accelerator: 'CmdOrCtrl+Shift+N',
          click: () => sendMenuAction('new-project'),
        },
        {
          label: 'Load Sample Project (Fictional)',
          click: () => sendMenuAction('seed-sample'),
        },
        { type: 'separator' },
        {
          label: 'All Projects & OJT Hub',
          accelerator: 'CmdOrCtrl+H',
          click: () => sendMenuAction('go-home'),
        },
        {
          label: 'Back Up Current Project...',
          click: () => sendMenuAction('backup-project'),
        },
        {
          label: 'Restore Project from Backup...',
          click: () => sendMenuAction('restore-project'),
        },
        {
          label: 'Open Projects Folder',
          click: () => sendMenuAction('open-projects-folder'),
        },
        { type: 'separator' },
        {
          label: 'Export Personal Accomplishment PDF...',
          click: () => sendMenuAction('export-daily-pdf'),
        },
        {
          label: 'Export Project QA Report PDF...',
          click: () => sendMenuAction('export-project-pdf'),
        },
        { type: 'separator' },
        {
          label: 'Lock QAizen (Windows Security)',
          accelerator: 'CmdOrCtrl+L',
          click: () => {
            if (!service) return;
            const status = service.getAuthStatus();
            if (status.supported && status.requireWindowsAuth && !status.isLocked) {
              const state = service.lock();
              mainWindow?.webContents.send('auth:locked', state);
            }
          },
        },
        { role: 'quit', label: 'Exit QAizen' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        {
          label: 'Quick Jump / Search...',
          accelerator: 'CmdOrCtrl+K',
          click: () => sendMenuAction('quick-jump'),
        },
        {
          label: 'New Record in Current Section',
          accelerator: 'CmdOrCtrl+N',
          click: () => sendMenuAction('new-item'),
        },
      ],
    },
    {
      label: 'QA Workflow',
      submenu: [
        {
          label: 'Project Overview & Guided Flow',
          accelerator: 'Alt+1',
          click: () => sendMenuAction('nav:dashboard'),
        },
        { type: 'separator' },
        {
          label: '1. Plan · Setup & Intake Assessment',
          accelerator: 'Alt+2',
          click: () => sendMenuAction('nav:setup'),
        },
        {
          label: '1. Plan · Docs & Go/No-Go Readiness',
          accelerator: 'Alt+3',
          click: () => sendMenuAction('nav:intake'),
        },
        {
          label: '1. Plan · Requirements & Traceability',
          accelerator: 'Alt+4',
          click: () => sendMenuAction('nav:requirements'),
        },
        {
          label: '1. Plan · Test Cases',
          accelerator: 'Alt+5',
          click: () => sendMenuAction('nav:test-cases'),
        },
        { type: 'separator' },
        {
          label: '2. Do · Test Runs',
          accelerator: 'Alt+6',
          click: () => sendMenuAction('nav:test-runs'),
        },
        {
          label: '3. Check · Bugs',
          accelerator: 'Alt+7',
          click: () => sendMenuAction('nav:bugs'),
        },
        {
          label: '3. Check · Reports & PDF Export',
          accelerator: 'Alt+8',
          click: () => sendMenuAction('nav:reports'),
        },
        {
          label: '4. Act · Retest and Regression',
          accelerator: 'Alt+9',
          click: () => sendMenuAction('nav:retest'),
        },
        {
          label: '4. Act · Lessons Learned',
          click: () => sendMenuAction('nav:lessons'),
        },
        { type: 'separator' },
        {
          label: 'MyKaizen · Accomplishment Reports',
          click: () => sendMenuAction('nav:daily-log'),
        },
        {
          label: 'MyKaizen · Achievements (All & Completed)',
          click: () => sendMenuAction('nav:achievements'),
        },
        {
          label: 'MyKaizen · Portfolio Growth & Ideas',
          click: () => sendMenuAction('nav:kaizen'),
        },
        { type: 'separator' },
        {
          label: 'Trash',
          click: () => sendMenuAction('nav:trash'),
        },
      ],
    },
    {
      label: 'Tools',
      submenu: [
        {
          label: 'AI Assistance (Groq Drafts)...',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => sendMenuAction('open-ai'),
        },
        {
          label: 'AI Settings & API Key...',
          click: () => sendMenuAction('settings:ai'),
        },
        { type: 'separator' },
        {
          label: 'Profile & Device Identity...',
          click: () => sendMenuAction('settings:profile'),
        },
        {
          label: 'Windows Security Settings...',
          click: () => sendMenuAction('settings:security'),
        },
        {
          label: 'Theme, Backup & Restore...',
          click: () => sendMenuAction('settings:backup'),
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        {
          label: 'Sidebar: Step-by-Step Workflow (Plan → Do → Check → Act)',
          click: () => sendMenuAction('sidebar:pdca'),
        },
        {
          label: 'Sidebar: Group by Test Type',
          click: () => sendMenuAction('sidebar:type'),
        },
        {
          label: 'Sidebar: Group by Module',
          click: () => sendMenuAction('sidebar:module'),
        },
        { type: 'separator' },
        {
          label: 'Toggle Light / Dark Theme',
          accelerator: 'CmdOrCtrl+Shift+T',
          click: () => sendMenuAction('toggle-theme'),
        },
        { type: 'separator' },
        ...(isDev
          ? [
              { role: 'reload' as const },
              { role: 'toggleDevTools' as const },
              { type: 'separator' as const },
            ]
          : []),
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Interactive Tutorial & QA Workflow Guide',
          accelerator: 'F1',
          click: () => sendMenuAction('nav:tutorial'),
        },
        {
          label: 'Keyboard Shortcuts',
          accelerator: 'CmdOrCtrl+/',
          click: () => sendMenuAction('show-shortcuts'),
        },
        { type: 'separator' },
        {
          label: 'Terms and Conditions',
          click: () => sendMenuAction('settings:terms'),
        },
        {
          label: 'Privacy Summary',
          click: () => sendMenuAction('settings:privacy'),
        },
        {
          label: 'Third-Party Software Notices',
          click: () => sendMenuAction('settings:notices'),
        },
        { type: 'separator' },
        {
          label: 'About QAizen',
          click: () => sendMenuAction('settings:about'),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function resolveAppIconPath(): string | undefined {
  const iconFile = process.platform === 'win32' ? 'icon.ico' : 'qaizen-logo-256.png';
  const candidates = [
    path.join(__dirname, '..', '..', 'assets', 'brand', iconFile),
    path.join(app.getAppPath(), 'assets', 'brand', iconFile),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

async function createMainWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    title: APP_NAME,
    icon: resolveAppIconPath(),
    backgroundColor: '#F6F5F0',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.QAIZEN_DEV_SERVER_URL;
  const csp = devUrl
    ? "default-src 'self' http://localhost:5173 ws://localhost:5173; script-src 'self' 'unsafe-inline' 'unsafe-eval' http://localhost:5173; style-src 'self' 'unsafe-inline' http://localhost:5173; img-src 'self' data: blob: http://localhost:5173; font-src 'self' data:;"
    : "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:;";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    const indexHtml = path.join(__dirname, '..', '..', 'dist', 'index.html');
    await mainWindow.loadFile(indexHtml);
  }
}

if (process.platform === 'win32') {
  app.setAppUserModelId('com.ghostbyte.qaizen');
}

const gotSingleInstance = app.requestSingleInstanceLock();
if (!gotSingleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const dataDir = process.env.QAIZEN_DATA_DIR || path.join(app.getPath('userData'), 'QAizenData');
    service = new QaizenService(dataDir, undefined, {
      osCrypto: {
        isAvailable: () => safeStorage.isEncryptionAvailable(),
        encrypt: (plain: string) => safeStorage.encryptString(plain),
        decrypt: (encrypted: Buffer) => safeStorage.decryptString(encrypted),
      },
    });
    await service.init();

    registerIpcHandlers(service, () => mainWindow);
    createMenu();

    // Auto-lock QAizen when Windows itself locks or suspends
    const lockOnOsEvent = () => {
      if (!service) return;
      const status = service.getAuthStatus();
      if (status.supported && status.requireWindowsAuth && !status.isLocked) {
        const nextState = service.lock();
        mainWindow?.webContents.send('auth:locked', nextState);
      }
    };
    powerMonitor.on('lock-screen', lockOnOsEvent);
    powerMonitor.on('suspend', lockOnOsEvent);

    // Auto-lock QAizen after configured system idle duration
    const idleCheckTimer = setInterval(() => {
      if (!service) return;
      const status = service.getAuthStatus();
      if (
        status.supported &&
        status.requireWindowsAuth &&
        !status.isLocked &&
        status.autoLockMinutes > 0
      ) {
        const idleSeconds = powerMonitor.getSystemIdleTime();
        if (idleSeconds >= status.autoLockMinutes * 60) {
          const nextState = service.lock();
          mainWindow?.webContents.send('auth:locked', nextState);
        }
      }
    }, 30_000);

    app.on('before-quit', () => {
      clearInterval(idleCheckTimer);
    });

    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('before-quit', () => {
    service?.closeAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
