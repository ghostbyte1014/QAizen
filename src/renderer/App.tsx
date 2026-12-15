/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Award,
  BookMarked,
  BookOpen,
  Bug,
  ChevronRight,
  ClipboardList,
  FileDown,
  FileText,
  FolderPlus,
  GraduationCap,
  Home,
  Keyboard,
  Layers,
  LayoutDashboard,
  Lock,
  Moon,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  TEST_GROUP_MAP,
  type AiFeatureId,
  type TestGroupId,
  type VisibilityFlag,
} from '@shared/constants';
import type {
  AppState,
  BugRecord,
  CreateBugInput,
  CreateProjectInput,
  DailyLogRecord,
  DeletableEntityType,
  DeleteImpact,
  MenuActionId,
  MyKaizenDeletableType,
  MyKaizenWorkspaceData,
  ProjectSummary,
  ProjectWorkspaceData,
  RecycleBinItem,
  RecycleBinOverview,
  RequirementRecord,
} from '@shared/types';
import { AiAssistantModal } from './components/AiAssistantModal';
import { AiConsentModal } from './components/AiConsentModal';
import { BugEditorModal } from './components/BugEditorModal';
import { CloneProjectModal } from './components/CloneProjectModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { LockScreen } from './components/LockScreen';
import { ProfileSetupGate } from './components/ProfileSetupGate';
import { ProjectModal } from './components/ProjectModal';
import { QaizenLogo } from './components/QaizenLogo';
import { QuickPaletteModal } from './components/QuickPaletteModal';
import { RecycleBinExpiryModal } from './components/RecycleBinExpiryModal';
import { TermsGate } from './components/TermsGate';
import { VaultRecoveryModal } from './components/VaultRecoveryModal';
import {
  getProjectAccentColor,
  HomeHubView,
  type HomeProjectsTab,
} from './views/HomeHubView';
import type { SetupIntakeTab } from './views/ProjectSetupIntakeView';
import type { ReportExportMode } from './views/ReportsExportView';

const AchievementsView = lazy(() =>
  import('./views/AchievementsView').then((m) => ({ default: m.AchievementsView })),
);
const BugsView = lazy(() => import('./views/BugsView').then((m) => ({ default: m.BugsView })));
const DailyLogView = lazy(() =>
  import('./views/DailyLogView').then((m) => ({ default: m.DailyLogView })),
);
const DashboardView = lazy(() =>
  import('./views/DashboardView').then((m) => ({ default: m.DashboardView })),
);
const KaizenGrowthView = lazy(() =>
  import('./views/KaizenGrowthView').then((m) => ({ default: m.KaizenGrowthView })),
);
const LessonsLearnedView = lazy(() =>
  import('./views/LessonsLearnedView').then((m) => ({ default: m.LessonsLearnedView })),
);
const ProjectSetupIntakeView = lazy(() =>
  import('./views/ProjectSetupIntakeView').then((m) => ({ default: m.ProjectSetupIntakeView })),
);
const ReportsExportView = lazy(() =>
  import('./views/ReportsExportView').then((m) => ({ default: m.ReportsExportView })),
);
const RequirementsView = lazy(() =>
  import('./views/RequirementsView').then((m) => ({ default: m.RequirementsView })),
);
const SettingsAboutView = lazy(() =>
  import('./views/SettingsAboutView').then((m) => ({ default: m.SettingsAboutView })),
);
const TestCasesView = lazy(() =>
  import('./views/TestCasesView').then((m) => ({ default: m.TestCasesView })),
);
const TestRunsView = lazy(() =>
  import('./views/TestRunsView').then((m) => ({ default: m.TestRunsView })),
);
const TrashView = lazy(() => import('./views/TrashView').then((m) => ({ default: m.TrashView })));
const TutorialView = lazy(() =>
  import('./views/TutorialView').then((m) => ({ default: m.TutorialView })),
);

type NavSection =
  | 'home'
  | 'tutorial'
  | 'dashboard'
  | 'intake'
  | 'setup'
  | 'requirements'
  | 'test-cases'
  | 'test-runs'
  | 'bugs'
  | 'retest'
  | 'lessons'
  | 'reports'
  | 'daily-log'
  | 'achievements'
  | 'kaizen'
  | 'trash'
  | 'settings';

type SidebarMode = 'pdca' | 'type' | 'module';

interface ToastMessage {
  id: number;
  text: string;
  isError?: boolean;
}

export const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [workspace, setWorkspace] = useState<ProjectWorkspaceData | null>(null);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [myKaizen, setMyKaizen] = useState<MyKaizenWorkspaceData>({
    dailyLogs: [],
    achievements: [],
    kaizenIdeas: [],
    weeklyReviews: [],
    evidence: [],
    projectStats: [],
    crossProjectTotals: {
      totalProjects: 0,
      completedProjects: 0,
      totalTestCases: 0,
      totalExecuted: 0,
      totalBugs: 0,
      totalBugsClosed: 0,
      totalReqGaps: 0,
    },
  });
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [recycleBin, setRecycleBin] = useState<RecycleBinOverview>({
    retentionDays: 30,
    warningDays: 5,
    items: [],
    totalCount: 0,
    expiredCount: 0,
    expiringSoonCount: 0,
  });
  const [homeTab, setHomeTab] = useState<HomeProjectsTab>('active');
  const [expiryModalOpen, setExpiryModalOpen] = useState(false);
  const [purgingExpired, setPurgingExpired] = useState(false);
  const hasShownRetentionCheckRef = React.useRef(false);

  const [section, setSection] = useState<NavSection>('home');
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('pdca');
  const [setupInitialTab, setSetupInitialTab] = useState<SetupIntakeTab>('scope');

  // Filter / deep-link states
  const [tcGroupFilter, setTcGroupFilter] = useState<TestGroupId | ''>('');
  const [tcModuleFilter, setTcModuleFilter] = useState('');
  const [tcPrefillReqId, setTcPrefillReqId] = useState<string | null>(null);
  const [focusBugId, setFocusBugId] = useState<string | null>(null);

  // Create trigger signals for Ctrl+N and topbar + Add button
  const [createReqSignal, setCreateReqSignal] = useState(0);
  const [createTcSignal, setCreateTcSignal] = useState(0);
  const [createRunSignal, setCreateRunSignal] = useState(0);
  const [createDailyLogSignal, setCreateDailyLogSignal] = useState(0);
  const [createAchSignal, setCreateAchSignal] = useState(0);
  const [createLessonSignal, setCreateLessonSignal] = useState(0);
  const [achPrefillLog, setAchPrefillLog] = useState<{
    id: string;
    logDate: string;
    visibility: VisibilityFlag;
    projectId: string | null;
    projectLabel: string;
  } | null>(null);
  const [exportInitialMode, setExportInitialMode] = useState<ReportExportMode>('project');
  const [exportInitialDate, setExportInitialDate] = useState<string | null>(null);
  const [exportInitialDailyProjectId, setExportInitialDailyProjectId] = useState<string | null>(
    null,
  );
  const [exportInitialAchievementId, setExportInitialAchievementId] = useState<string | null>(null);

  // Modals
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [projectPresetId, setProjectPresetId] = useState<string | null>(null);
  const [editingProject, setEditingProject] = useState<ProjectSummary | null>(null);
  const [cloneSourceProject, setCloneSourceProject] = useState<ProjectSummary | null>(null);
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [editingBug, setEditingBug] = useState<BugRecord | null>(null);
  const [bugPrefill, setBugPrefill] = useState<Partial<CreateBugInput> | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<DeleteImpact | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [projectPendingBin, setProjectPendingBin] = useState<ProjectSummary | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiInitialFeature, setAiInitialFeature] = useState<AiFeatureId>('generate_test_cases');
  const [aiConsentOpen, setAiConsentOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<'palette' | 'shortcuts' | null>(null);
  const [settingsTab, setSettingsTab] = useState<
    'security' | 'profile' | 'ai' | 'backup' | 'about' | 'terms' | 'privacy' | 'notices'
  >('security');

  const inProjectWorkspace = workspaceOpen && workspace !== null;

  // Toasts (cleaned up safely on unmount)
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    return () => {
      for (const timerId of toastTimersRef.current) {
        window.clearTimeout(timerId);
      }
      toastTimersRef.current.clear();
    };
  }, []);
  const notify = useCallback((text: string, isError = false) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, text, isError }]);
    const timerId = window.setTimeout(() => {
      toastTimersRef.current.delete(timerId);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
    toastTimersRef.current.add(timerId);
  }, []);

  const refreshMyKaizen = useCallback(async () => {
    try {
      const [data, binData] = await Promise.all([
        window.qaizen.myKaizen.load(),
        window.qaizen.trash.getOverview(),
      ]);
      setMyKaizen(data);
      setRecycleBin(binData);
    } catch {
      // Ignore while locked
    }
  }, []);

  const loadGlobalHubData = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const [list, kaizenData, binData] = await Promise.all([
        window.qaizen.projects.list(),
        window.qaizen.myKaizen.load(),
        window.qaizen.trash.getOverview(),
      ]);
      setProjects(list);
      setMyKaizen(kaizenData);
      setRecycleBin(binData);

      // Proactive 30-day Recycle Bin check on first load after unlock
      if (!hasShownRetentionCheckRef.current) {
        hasShownRetentionCheckRef.current = true;
        if (binData.expiredCount > 0) {
          setExpiryModalOpen(true);
        } else if (binData.expiringSoonCount > 0) {
          notify(
            `Heads up: ${binData.expiringSoonCount} item(s) in your Recycle Bin will reach 30 days soon.`,
          );
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load QAizen projects.', true);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [notify]);

  const enterProjectWorkspace = useCallback(
    async (projectId: string, initialTarget: NavSection = 'dashboard') => {
      setLoadingWorkspace(true);
      try {
        const nextState = await window.qaizen.app.setActiveProject(projectId);
        setAppState(nextState);
        const [list, data, kaizenData, binData] = await Promise.all([
          window.qaizen.projects.list(),
          window.qaizen.projects.loadWorkspace(projectId),
          window.qaizen.myKaizen.load(),
          window.qaizen.trash.getOverview(),
        ]);
        setProjects(list);
        setWorkspace(data);
        setMyKaizen(kaizenData);
        setRecycleBin(binData);
        setWorkspaceOpen(true);
        setTcGroupFilter('');
        setTcModuleFilter('');
        setSidebarMode('pdca');
        setSection(initialTarget);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not open project workspace.', true);
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [notify],
  );

  const exitToAllProjects = useCallback(
    (targetGlobalSection: NavSection = 'home') => {
      setWorkspaceOpen(false);
      setWorkspace(null);
      setTcGroupFilter('');
      setTcModuleFilter('');
      setSection(targetGlobalSection);
      void loadGlobalHubData();
    },
    [loadGlobalHubData],
  );

  // Apply active theme to <html> element immediately
  useEffect(() => {
    document.documentElement.dataset.theme = appState?.theme ?? 'paper';
  }, [appState?.theme]);

  // Initial app state & lock event listener
  useEffect(() => {
    void window.qaizen.app.getState().then((st) => {
      setAppState(st);
    });

    const unsub = window.qaizen.auth.onLocked((nextState) => {
      hasShownRetentionCheckRef.current = false;
      setAppState(nextState);
      setWorkspaceOpen(false);
      setWorkspace(null);
      setProjects([]);
    });
    return unsub;
  }, []);

  // Load Global Projects Hub whenever unlocked + vault unlocked + terms accepted + profile completed
  useEffect(() => {
    if (
      appState &&
      !appState.auth.isLocked &&
      appState.vault.status !== 'recovery_required' &&
      !appState.termsNeedsAcceptance &&
      !appState.profileNeedsSetup
    ) {
      void loadGlobalHubData();
    }
  }, [
    appState?.auth.isLocked,
    appState?.vault.status,
    appState?.termsNeedsAcceptance,
    appState?.profileNeedsSetup,
    loadGlobalHubData,
  ]);

  // Fast single-project reload for high-frequency edits (Pass/Fail clicks, test cases, bugs, setup, evidence)
  const refreshProjectOnly = useCallback(async () => {
    if (!workspace) {
      await loadGlobalHubData();
      return;
    }
    const data = await window.qaizen.projects.loadWorkspace(workspace.project.id);
    setWorkspace(data);
  }, [workspace, loadGlobalHubData]);

  // Full refresh when cross-project state changes (project status/metadata, archive, delete/restore, MyKaizen)
  const refreshActiveWorkspace = useCallback(async () => {
    if (!workspace) {
      await loadGlobalHubData();
      return;
    }
    const [list, data, kaizenData, binData] = await Promise.all([
      window.qaizen.projects.list(),
      window.qaizen.projects.loadWorkspace(workspace.project.id),
      window.qaizen.myKaizen.load(),
      window.qaizen.trash.getOverview(),
    ]);
    setProjects(list);
    setWorkspace(data);
    setMyKaizen(kaizenData);
    setRecycleBin(binData);
  }, [workspace, loadGlobalHubData]);

  const handleSaveProject = async (input: CreateProjectInput) => {
    if (editingProject) {
      await window.qaizen.projects.update({ id: editingProject.id, ...input });
      await refreshActiveWorkspace();
      notify(`Updated project "${input.title}".`);
    } else {
      const created = await window.qaizen.projects.create(input);
      setSetupInitialTab('scope');
      await enterProjectWorkspace(created.id, 'setup');
      notify(`Created project "${created.title}" — opened its dedicated workspace.`);
    }
  };

  const handleSeedSample = async () => {
    try {
      const created = await window.qaizen.projects.seedSample();
      await enterProjectWorkspace(created.id, 'dashboard');
      notify('Loaded fictional Sample Records System project.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not seed sample project.', true);
    }
  };

  const handleArchiveProject = async (target: ProjectSummary) => {
    try {
      await window.qaizen.projects.archive(target.id);
      if (inProjectWorkspace && workspace?.project.id === target.id) {
        await refreshActiveWorkspace();
      } else {
        await loadGlobalHubData();
      }
      notify(`Archived "${target.title}". You can revert it back to Active anytime.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not archive project.', true);
    }
  };

  const handleUnarchiveProject = async (target: ProjectSummary) => {
    try {
      const restored = await window.qaizen.projects.unarchive(target.id);
      if (inProjectWorkspace && workspace?.project.id === target.id) {
        await refreshActiveWorkspace();
      } else {
        await loadGlobalHubData();
      }
      notify(`Reverted "${restored.title}" back to ${restored.status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revert archived project.', true);
    }
  };

  const handleConfirmMoveProjectToBin = async () => {
    if (!projectPendingBin) return;
    const target = projectPendingBin;
    try {
      await window.qaizen.projects.delete(target.id);
      const nextState = await window.qaizen.app.getState();
      setAppState(nextState);
      setProjectPendingBin(null);
      if (workspace?.project.id === target.id) {
        setWorkspaceOpen(false);
        setWorkspace(null);
        setSection('home');
      }
      await loadGlobalHubData();
      notify(`Moved "${target.title}" to the Recycle Bin (recoverable for 30 days).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not move project to Recycle Bin.', true);
    }
  };

  const handleRestoreBinItem = async (item: RecycleBinItem) => {
    try {
      if (item.scope === 'project') {
        await window.qaizen.projects.restore(item.id);
      } else if (item.scope === 'mykaizen') {
        await window.qaizen.trash.restoreMyKaizen(
          item.entityType as MyKaizenDeletableType,
          item.id,
        );
      } else if (item.scope === 'project_record' && item.projectId) {
        await window.qaizen.trash.restore(
          item.projectId,
          item.entityType as DeletableEntityType,
          item.id,
        );
      }
      await refreshActiveWorkspace();
      notify(`Reverted "${item.title}" from the Recycle Bin.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not restore item.', true);
    }
  };

  const handlePurgeBinItem = async (item: RecycleBinItem) => {
    try {
      if (item.scope === 'project') {
        await window.qaizen.projects.purge(item.id);
      } else if (item.scope === 'mykaizen') {
        await window.qaizen.trash.purgeMyKaizen(
          item.entityType as MyKaizenDeletableType,
          item.id,
        );
      } else if (item.scope === 'project_record' && item.projectId) {
        await window.qaizen.trash.purge(
          item.projectId,
          item.entityType as DeletableEntityType,
          item.id,
        );
      }
      await refreshActiveWorkspace();
      notify(`Permanently deleted "${item.title}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete item permanently.', true);
    }
  };

  const handleConfirmPurgeExpired = async () => {
    setPurgingExpired(true);
    try {
      const { purgedCount } = await window.qaizen.trash.purgeExpired();
      setExpiryModalOpen(false);
      await refreshActiveWorkspace();
      notify(
        purgedCount > 0
          ? `Permanently deleted ${purgedCount} item(s) that exceeded 30 days in the Recycle Bin.`
          : 'No expired items remained in the Recycle Bin.',
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not purge expired items.', true);
    } finally {
      setPurgingExpired(false);
    }
  };

  const handleRequestDelete = async (entityType: DeletableEntityType, id: string) => {
    if (!workspace) return;
    try {
      const impact = await window.qaizen.trash.getDeleteImpact(workspace.project.id, entityType, id);
      setDeleteImpact(impact);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not check record links.', true);
    }
  };

  const handleConfirmSoftDelete = async () => {
    if (!workspace || !deleteImpact) return;
    setDeleteBusy(true);
    try {
      await window.qaizen.trash.softDelete(
        workspace.project.id,
        deleteImpact.entityType,
        deleteImpact.id,
      );
      const title = deleteImpact.title;
      setDeleteImpact(null);
      await refreshActiveWorkspace();
      notify(`Moved "${title}" to Recycle Bin (recoverable for 30 days).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not move item to Trash.', true);
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleSaveBug = async (data: CreateBugInput, editingId?: string) => {
    if (!workspace) return;
    if (editingId) {
      await window.qaizen.bugs.update(workspace.project.id, { id: editingId, ...data });
      await refreshProjectOnly();
      notify(`Updated ${editingId}.`);
    } else {
      const created = await window.qaizen.bugs.create(workspace.project.id, data);
      await refreshProjectOnly();
      setFocusBugId(created.id);
      notify(`Logged bug ${created.id}.`);
    }
  };

  const primaryAddLabel: string | null = (() => {
    if (section === 'home') return 'New Project';
    if (section === 'daily-log') return 'New Report';
    if (section === 'achievements') return 'Achievement';
    if (!inProjectWorkspace) return null;
    if (section === 'requirements') return 'Requirement';
    if (section === 'test-cases') return 'Test Case';
    if (section === 'test-runs') return 'Test Run';
    if (section === 'bugs' || section === 'retest') return 'Bug';
    if (section === 'lessons') return 'Lesson';
    return null;
  })();

  const triggerPrimaryAdd = useCallback(() => {
    if (section === 'daily-log') {
      setCreateDailyLogSignal((s) => s + 1);
      return;
    }
    if (section === 'achievements') {
      setAchPrefillLog(null);
      setCreateAchSignal((s) => s + 1);
      return;
    }
    if (!inProjectWorkspace || section === 'home') {
      setEditingProject(null);
      setProjectPresetId('web-app');
      setProjectModalOpen(true);
      return;
    }
    if (section === 'requirements') {
      setCreateReqSignal((s) => s + 1);
    } else if (section === 'test-cases') {
      setTcPrefillReqId(null);
      setCreateTcSignal((s) => s + 1);
    } else if (section === 'test-runs') {
      setCreateRunSignal((s) => s + 1);
    } else if (section === 'bugs' || section === 'retest') {
      setEditingBug(null);
      setBugPrefill(null);
      setBugModalOpen(true);
    } else if (section === 'lessons') {
      setCreateLessonSignal((s) => s + 1);
    } else {
      setSection('test-cases');
      setTcPrefillReqId(null);
      setCreateTcSignal((s) => s + 1);
    }
  }, [inProjectWorkspace, section]);

  // Global keyboard shortcuts: Ctrl+N, Ctrl+K, Ctrl+Shift+A, Ctrl+/, Ctrl+L, Ctrl+H, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        !appState ||
        appState.auth.isLocked ||
        appState.vault.status === 'recovery_required' ||
        appState.termsNeedsAcceptance ||
        appState.profileNeedsSetup
      ) {
        return;
      }
      if (e.key === 'Escape') {
        setPaletteMode(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        if (inProjectWorkspace) setAiModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setEditingProject(null);
        setProjectPresetId('web-app');
        setProjectModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 't') {
        e.preventDefault();
        void window.qaizen.app
          .setTheme(appState.theme === 'dark' ? 'paper' : 'dark')
          .then(setAppState);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        exitToAllProjects('home');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteMode((prev) => (prev === 'palette' ? null : 'palette'));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setPaletteMode((prev) => (prev === 'shortcuts' ? null : 'shortcuts'));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        triggerPrimaryAdd();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'l' &&
        appState.auth.supported &&
        appState.auth.requireWindowsAuth
      ) {
        e.preventDefault();
        void window.qaizen.auth.lock().then((next) => {
          setAppState(next);
          setWorkspaceOpen(false);
          setWorkspace(null);
          setProjects([]);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appState, inProjectWorkspace, exitToAllProjects, triggerPrimaryAdd]);

  const handleRestoreFromMenu = useCallback(async () => {
    try {
      const res = await window.qaizen.backup.restoreProject();
      if (!res.canceled && res.project) {
        await enterProjectWorkspace(res.project.id, 'dashboard');
        notify(`Restored project "${res.project.title}".`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed.', true);
    }
  }, [enterProjectWorkspace, notify]);

  const handleBackupFromMenu = useCallback(async () => {
    if (!inProjectWorkspace || !workspace) {
      notify('Open a project workspace first before creating a project backup.', true);
      return;
    }
    try {
      const res = await window.qaizen.backup.exportProject(workspace.project.id);
      if (!res.canceled) {
        notify(`Backed up ${res.fileCount} files to ${res.backupPath}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Backup failed.', true);
    }
  }, [inProjectWorkspace, workspace, notify]);

  const handleNavigate = useCallback(
    (
      target: string,
      opts?: { moduleId?: string; testGroup?: TestGroupId; bugId?: string },
    ) => {
      if (target === 'home') {
        exitToAllProjects('home');
        return;
      }
      if (target === 'intake') {
        setSetupInitialTab('docs-intake');
        setSection('setup');
        return;
      }
      if (target === 'setup') {
        setSetupInitialTab('scope');
        setSection('setup');
        return;
      }
      if (target === 'test-cases') {
        setTcModuleFilter(opts?.moduleId ?? '');
        setTcGroupFilter(opts?.testGroup ?? '');
      }
      if (opts?.bugId) {
        setFocusBugId(opts.bugId);
      }
      setSection(target as NavSection);
    },
    [exitToAllProjects],
  );

  // Wire native Electron top menu bar actions
  const menuHandlerRef = React.useRef<(action: MenuActionId) => void>(() => {});
  menuHandlerRef.current = (action: MenuActionId) => {
    if (
      !appState ||
      appState.auth.isLocked ||
      appState.vault.status === 'recovery_required' ||
      appState.termsNeedsAcceptance ||
      appState.profileNeedsSetup
    ) {
      return;
    }

    if (action === 'new-project') {
      setEditingProject(null);
      setProjectPresetId('web-app');
      setProjectModalOpen(true);
    } else if (action === 'seed-sample') {
      void handleSeedSample();
    } else if (action === 'go-home') {
      exitToAllProjects('home');
    } else if (action === 'backup-project') {
      void handleBackupFromMenu();
    } else if (action === 'restore-project') {
      void handleRestoreFromMenu();
    } else if (action === 'open-projects-folder') {
      void window.qaizen.app.openProjectsFolder();
    } else if (action === 'export-daily-pdf') {
      setExportInitialMode('daily');
      setExportInitialDailyProjectId(inProjectWorkspace ? workspace.project.id : null);
      setSection('reports');
    } else if (action === 'export-project-pdf') {
      if (!inProjectWorkspace) {
        notify('Open a project from All Projects first to export a Project QA Report PDF.', true);
        return;
      }
      setExportInitialMode('project');
      setSection('reports');
    } else if (action === 'quick-jump') {
      setPaletteMode('palette');
    } else if (action === 'new-item') {
      triggerPrimaryAdd();
    } else if (action.startsWith('nav:')) {
      const target = action.slice(4) as NavSection;
      if (target === 'home') {
        exitToAllProjects('home');
        return;
      }
      const globalSections: NavSection[] = [
        'tutorial',
        'daily-log',
        'achievements',
        'kaizen',
        'reports',
      ];
      if (!inProjectWorkspace && !globalSections.includes(target)) {
        notify('Click a project card on All Projects first to open its QA workspace.', true);
        setSection('home');
        return;
      }
      handleNavigate(target);
    } else if (action === 'sidebar:pdca') {
      setSidebarMode('pdca');
    } else if (action === 'sidebar:type') {
      setSidebarMode('type');
    } else if (action === 'sidebar:module') {
      setSidebarMode('module');
    } else if (action === 'toggle-theme') {
      void window.qaizen.app
        .setTheme(appState.theme === 'dark' ? 'paper' : 'dark')
        .then(setAppState);
    } else if (action === 'open-ai') {
      if (!inProjectWorkspace) {
        setSettingsTab('ai');
        setSection('settings');
      } else {
        setAiModalOpen(true);
      }
    } else if (action.startsWith('settings:')) {
      const tabName = action.slice(9) as
        | 'security'
        | 'profile'
        | 'ai'
        | 'backup'
        | 'about'
        | 'terms'
        | 'privacy'
        | 'notices';
      setSettingsTab(tabName);
      setSection('settings');
    } else if (action === 'show-shortcuts') {
      setPaletteMode('shortcuts');
    }
  };

  useEffect(() => {
    return window.qaizen.app.onMenuAction((action) => {
      menuHandlerRef.current(action);
    });
  }, []);

  if (!appState) {
    return (
      <div className="gate-backdrop">
        <div style={{ color: 'var(--ink-secondary)', fontWeight: 600 }}>Loading QAizen...</div>
      </div>
    );
  }

  // Gate 1: Windows Security Lock Screen
  if (appState.auth.isLocked) {
    return (
      <LockScreen
        appState={appState}
        onUnlocked={(nextState) => {
          setAppState(nextState);
        }}
      />
    );
  }

  // Gate 1.5: Recovery Key Unlock (New PC or Reinstalled Windows when AES-256-GCM Vault is active)
  if (appState.vault.status === 'recovery_required') {
    return (
      <VaultRecoveryModal
        mode="recovery"
        onCompleted={(nextState, msg) => {
          setAppState(nextState);
          notify(msg);
        }}
      />
    );
  }

  // Gate 2: First-Run Terms & Conditions Acceptance
  if (appState.termsNeedsAcceptance) {
    return (
      <TermsGate
        onAccepted={(nextState) => {
          setAppState(nextState);
        }}
      />
    );
  }

  // Gate 3: Required User Profile Setup (Separated Name, Contact & Separated Address)
  if (appState.profileNeedsSetup) {
    return (
      <ProfileSetupGate
        profile={appState.profile}
        onCompleted={(nextState) => {
          setAppState(nextState);
          notify(`Welcome, ${nextState.profile.displayName}! Profile saved and linked to report Author Name.`);
        }}
      />
    );
  }

  const activeWorkspace = inProjectWorkspace ? workspace : null;
  const projectAccent = activeWorkspace
    ? getProjectAccentColor(activeWorkspace.project.title)
    : 'var(--accent)';

  const retestCount = activeWorkspace
    ? activeWorkspace.bugs.filter((b) => b.status === 'Fixed' || b.status === 'Ready for Retest')
        .length
    : 0;
  const openBugCount = activeWorkspace
    ? activeWorkspace.bugs.filter((b) => !['Closed', 'Rejected', 'Duplicate'].includes(b.status))
        .length
    : 0;
  const projectDailyLogsCount = activeWorkspace
    ? myKaizen.dailyLogs.filter((l) => l.projectId === activeWorkspace.project.id).length
    : 0;
  const projectAchievementsCount = activeWorkspace
    ? myKaizen.achievements.filter((a) => a.projectId === activeWorkspace.project.id).length
    : 0;

  const sectionLabelMap: Record<NavSection, string> = {
    home: 'All Projects · QA Workspace Hub',
    tutorial: 'Tutorial & QA Workflow Guide (Plan · Do · Check · Act)',
    dashboard: 'Project Overview & Guided Flow',
    intake: 'Project Setup & Intake Assessment',
    setup: 'Project Setup & Intake Assessment',
    requirements: 'Requirements & Traceability',
    'test-cases': 'Test Cases',
    'test-runs': 'Test Runs',
    bugs: 'Bugs & Defect Tracking',
    retest: 'Retest and Regression',
    lessons: 'Lessons Learned & Standardize',
    reports: activeWorkspace ? 'Reports & PDF Export' : 'MyKaizen · Personal Accomplishment PDF Export',
    'daily-log': activeWorkspace
      ? 'Project MyKaizen · Accomplishment Reports'
      : 'Whole-App MyKaizen · Personal Accomplishment Reports (All Projects)',
    achievements: activeWorkspace
      ? 'Project MyKaizen · Achievements'
      : 'Whole-App MyKaizen · Achievements (All & Completed Projects)',
    kaizen: 'Whole-App MyKaizen · Portfolio Growth & Kaizen Ideas',
    trash: 'Project Recycle Bin · 30 Days',
    settings: 'Settings, Windows Security & About',
  };

  const openAiForCurrentSection = () => {
    if (!activeWorkspace) return;
    const featureBySection: Partial<Record<NavSection, AiFeatureId>> = {
      intake: 'intake_readiness',
      setup: 'intake_readiness',
      requirements: 'requirement_clarity',
      'test-cases': 'generate_test_cases',
      bugs: 'notes_to_bug',
      retest: 'duplicate_bug_check',
      reports: 'report_summary',
      'daily-log': 'weekly_summary',
      achievements: 'resume_bullets',
    };
    setAiInitialFeature(featureBySection[section] ?? 'generate_test_cases');
    setAiModalOpen(true);
  };

  const handleLogoClick = () => {
    if (!activeWorkspace) {
      setSection('home');
    } else if (section === 'dashboard') {
      exitToAllProjects('home');
    } else {
      setSection('dashboard');
    }
  };

  return (
    <div className="app-shell">
      {/* Left Sidebar: Strictly Global Mode OR Single-Project Isolated Workspace Mode */}
      <aside className="sidebar">
        <div className="sidebar-top">
          <div className="sidebar-brand-row">
            <button
              type="button"
              className="brand-btn"
              onClick={handleLogoClick}
              title={
                !activeWorkspace
                  ? 'Go to All Projects Hub'
                  : section === 'dashboard'
                    ? 'Return to All Projects Hub'
                    : 'Go to Project Overview'
              }
            >
              <QaizenLogo size={34} />
              <span className="brand-name">QAizen</span>
            </button>
            <div style={{ display: 'flex', gap: 2 }}>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: 5 }}
                title={`Switch to ${appState.theme === 'dark' ? 'Light (Paper)' : 'Dark'} Theme`}
                onClick={() =>
                  void window.qaizen.app
                    .setTheme(appState.theme === 'dark' ? 'paper' : 'dark')
                    .then(setAppState)
                }
              >
                {appState.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: 5 }}
                title="Keyboard Shortcuts (Ctrl+/)"
                onClick={() => setPaletteMode('shortcuts')}
              >
                <Keyboard size={14} />
              </button>
              {appState.auth.supported && appState.auth.requireWindowsAuth && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: 5 }}
                  title="Lock QAizen (Ctrl+L)"
                  onClick={() =>
                    void window.qaizen.auth.lock().then((next) => {
                      setAppState(next);
                      setWorkspaceOpen(false);
                      setWorkspace(null);
                      setProjects([]);
                    })
                  }
                >
                  <Lock size={14} />
                </button>
              )}
            </div>
          </div>

          {activeWorkspace ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start', fontWeight: 600 }}
                onClick={() => exitToAllProjects('home')}
                title="Exit this project workspace and return to All Projects (Ctrl+H)"
              >
                <ArrowLeft size={14} /> All Projects &amp; OJT Hub
              </button>

              {/* Isolated Active Project Identity Card */}
              <div
                style={{
                  padding: '9px 10px',
                  borderRadius: 8,
                  background: 'var(--bg-surface)',
                  border: '1px solid var(--border-subtle)',
                  borderLeft: `4px solid ${projectAccent}`,
                }}
              >
                <div
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--ink-muted)',
                  }}
                >
                  Isolated Project Workspace
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13.5,
                    color: 'var(--ink-primary)',
                    marginTop: 2,
                    wordBreak: 'break-word',
                  }}
                >
                  {activeWorkspace.project.title}
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 4,
                    marginTop: 5,
                    fontSize: 11,
                    color: 'var(--ink-secondary)',
                  }}
                >
                  <span className="badge" style={{ fontSize: 10.5 }}>
                    {activeWorkspace.project.environment}
                  </span>
                  {activeWorkspace.project.buildVersion && (
                    <span className="badge badge-accent" style={{ fontSize: 10.5 }}>
                      Build {activeWorkspace.project.buildVersion}
                    </span>
                  )}
                  <span className="badge" style={{ fontSize: 10.5 }}>
                    {activeWorkspace.project.status}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => {
                setEditingProject(null);
                setProjectPresetId('web-app');
                setProjectModalOpen(true);
              }}
            >
              <FolderPlus size={14} /> New QA Project
            </button>
          )}
        </div>

        {/* Sidebar View Toggle inside Project Workspace (No unexplained "PDCA" acronym) */}
        {activeWorkspace && (
          <div className="sidebar-mode-tabs">
            <button
              type="button"
              className={`sidebar-mode-btn ${sidebarMode === 'pdca' ? 'active' : ''}`}
              onClick={() => setSidebarMode('pdca')}
              title="Step-by-step QA workflow: Plan → Do → Check → Act"
            >
              Workflow
            </button>
            <button
              type="button"
              className={`sidebar-mode-btn ${sidebarMode === 'type' ? 'active' : ''}`}
              onClick={() => setSidebarMode('type')}
              title="Browse test cases grouped by QA test type"
            >
              By Type
            </button>
            <button
              type="button"
              className={`sidebar-mode-btn ${sidebarMode === 'module' ? 'active' : ''}`}
              onClick={() => setSidebarMode('module')}
              title="Browse test cases grouped by application module"
            >
              By Module
            </button>
          </div>
        )}

        {/* Navigation Tree */}
        <nav className="sidebar-nav">
          {!activeWorkspace ? (
            <>
              {/* GLOBAL HOME MODE: Projects Hub + Whole-App OJT MyKaizen + Tutorial */}
              <div className="nav-group-label">Workspace Hub</div>
              <button
                type="button"
                className={`nav-item ${section === 'home' && homeTab === 'active' ? 'active' : ''}`}
                onClick={() => {
                  setHomeTab('active');
                  setSection('home');
                }}
              >
                <span className="nav-item-left">
                  <Home size={15} />
                  <span className="nav-item-label">Active Projects</span>
                </span>
                <span className="nav-count">
                  {projects.filter((p) => p.status !== 'Archived').length}
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'home' && homeTab === 'archived' ? 'active' : ''}`}
                onClick={() => {
                  setHomeTab('archived');
                  setSection('home');
                }}
              >
                <span className="nav-item-left">
                  <Archive size={15} />
                  <span className="nav-item-label">Archived Projects</span>
                </span>
                <span className="nav-count">
                  {projects.filter((p) => p.status === 'Archived').length}
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'home' && homeTab === 'bin' ? 'active' : ''}`}
                onClick={() => {
                  setHomeTab('bin');
                  setSection('home');
                }}
              >
                <span className="nav-item-left">
                  <Trash2 size={15} />
                  <span className="nav-item-label">Recycle Bin (30d)</span>
                </span>
                <span
                  className="nav-count"
                  style={
                    recycleBin.expiredCount > 0
                      ? { background: 'var(--status-fail-bg)', color: 'var(--kaizen-red)', fontWeight: 700 }
                      : undefined
                  }
                >
                  {recycleBin.totalCount}
                </span>
              </button>

              <div className="nav-group-label">MyKaizen · Personal Portfolio</div>
              <button
                type="button"
                className={`nav-item ${section === 'daily-log' ? 'active' : ''}`}
                onClick={() => setSection('daily-log')}
              >
                <span className="nav-item-left">
                  <BookOpen size={15} />
                  <span className="nav-item-label">Accomplishment Reports</span>
                </span>
                <span className="nav-count">{myKaizen.dailyLogs.length}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'achievements' ? 'active' : ''}`}
                onClick={() => setSection('achievements')}
              >
                <span className="nav-item-left">
                  <Award size={15} />
                  <span className="nav-item-label">Achievements (All &amp; Completed)</span>
                </span>
                <span className="nav-count">{myKaizen.achievements.length}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'kaizen' ? 'active' : ''}`}
                onClick={() => setSection('kaizen')}
              >
                <span className="nav-item-left">
                  <TrendingUp size={15} />
                  <span className="nav-item-label">Portfolio Growth &amp; Ideas</span>
                </span>
                <span className="nav-count">{myKaizen.kaizenIdeas.length}</span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'reports' ? 'active' : ''}`}
                onClick={() => {
                  setExportInitialMode('range');
                  setExportInitialDailyProjectId(null);
                  setExportInitialAchievementId(null);
                  setSection('reports');
                }}
              >
                <span className="nav-item-left">
                  <FileDown size={15} />
                  <span className="nav-item-label">Accomplishment PDF Export</span>
                </span>
              </button>

              <div className="nav-group-label">Learn &amp; Reference</div>
              <button
                type="button"
                className={`nav-item ${section === 'tutorial' ? 'active' : ''}`}
                onClick={() => setSection('tutorial')}
              >
                <span className="nav-item-left">
                  <GraduationCap size={15} />
                  <span className="nav-item-label">Tutorial &amp; QA Guide</span>
                </span>
              </button>
            </>
          ) : (
            <>
              {/* ISOLATED SINGLE-PROJECT WORKSPACE MODE */}
              <button
                type="button"
                className={`nav-item ${section === 'dashboard' ? 'active' : ''}`}
                onClick={() => setSection('dashboard')}
              >
                <span className="nav-item-left">
                  <LayoutDashboard size={15} />
                  <span className="nav-item-label">Overview &amp; Guided Flow</span>
                </span>
              </button>

              {sidebarMode === 'pdca' && (
                <>
                  <div
                    className="nav-group-label"
                    title="Plan Stage: Set up scope, modules, user roles, readiness docs, requirements, and test cases"
                  >
                    1. Plan · Prepare &amp; Design
                  </div>
                  <button
                    type="button"
                    className={`nav-item ${section === 'setup' || section === 'intake' ? 'active' : ''}`}
                    onClick={() => {
                      setSetupInitialTab('scope');
                      setSection('setup');
                    }}
                  >
                    <span className="nav-item-left">
                      <Sliders size={15} />
                      <span className="nav-item-label">Setup &amp; Intake</span>
                    </span>
                    <span className="nav-count">{activeWorkspace.modules.length} mod</span>
                  </button>
                  <button
                    type="button"
                    className={`nav-item ${section === 'requirements' ? 'active' : ''}`}
                    onClick={() => setSection('requirements')}
                  >
                    <span className="nav-item-left">
                      <FileText size={15} />
                      <span className="nav-item-label">Requirements</span>
                    </span>
                    <span className="nav-count">{activeWorkspace.requirements.length}</span>
                  </button>
                  <button
                    type="button"
                    className={`nav-item ${section === 'test-cases' ? 'active' : ''}`}
                    onClick={() => {
                      setTcGroupFilter('');
                      setTcModuleFilter('');
                      setSection('test-cases');
                    }}
                  >
                    <span className="nav-item-left">
                      <ClipboardList size={15} />
                      <span className="nav-item-label">Test Cases</span>
                    </span>
                    <span className="nav-count">{activeWorkspace.testCases.length}</span>
                  </button>

                  <div
                    className="nav-group-label"
                    title="Do Stage: Execute test cases on a specific build and record Pass, Fail, or Blocked results"
                  >
                    2. Do · Run Tests
                  </div>
                  <button
                    type="button"
                    className={`nav-item ${section === 'test-runs' ? 'active' : ''}`}
                    onClick={() => setSection('test-runs')}
                  >
                    <span className="nav-item-left">
                      <PlayCircle size={15} />
                      <span className="nav-item-label">Test Runs</span>
                    </span>
                    <span className="nav-count">{activeWorkspace.testRuns.length}</span>
                  </button>

                  <div
                    className="nav-group-label"
                    title="Check Stage: Log bugs with evidence and generate formal Project QA Report PDFs"
                  >
                    3. Check · Bugs &amp; Reports
                  </div>
                  <button
                    type="button"
                    className={`nav-item ${section === 'bugs' ? 'active' : ''}`}
                    onClick={() => setSection('bugs')}
                  >
                    <span className="nav-item-left">
                      <Bug size={15} />
                      <span className="nav-item-label">Bugs</span>
                    </span>
                    <span className="nav-count">{openBugCount}</span>
                  </button>
                  <button
                    type="button"
                    className={`nav-item ${section === 'reports' ? 'active' : ''}`}
                    onClick={() => {
                      setExportInitialMode('project');
                      setExportInitialDailyProjectId(activeWorkspace.project.id);
                      setSection('reports');
                    }}
                  >
                    <span className="nav-item-left">
                      <FileDown size={15} />
                      <span className="nav-item-label">Project PDF Report</span>
                    </span>
                  </button>

                  <div
                    className="nav-group-label"
                    title="Act Stage: Verify developer fixes in retest/regression and capture lessons learned"
                  >
                    4. Act · Retest &amp; Improve
                  </div>
                  <button
                    type="button"
                    className={`nav-item ${section === 'retest' ? 'active' : ''}`}
                    onClick={() => setSection('retest')}
                  >
                    <span className="nav-item-left">
                      <RefreshCw size={15} />
                      <span className="nav-item-label">Retest and Regression</span>
                    </span>
                    <span className="nav-count">{retestCount}</span>
                  </button>
                  <button
                    type="button"
                    className={`nav-item ${section === 'lessons' ? 'active' : ''}`}
                    onClick={() => setSection('lessons')}
                  >
                    <span className="nav-item-left">
                      <BookMarked size={15} />
                      <span className="nav-item-label">Lessons Learned</span>
                    </span>
                    <span className="nav-count">{activeWorkspace.lessonsLearned.length}</span>
                  </button>

                  {/* Per-Project Scoped MyKaizen */}
                  <div
                    className="nav-group-label"
                    title="Daily reports and achievements for this project (automatically combined into Whole-App MyKaizen on Home)"
                  >
                    Project MyKaizen
                  </div>
                  <button
                    type="button"
                    className={`nav-item ${section === 'daily-log' ? 'active' : ''}`}
                    onClick={() => setSection('daily-log')}
                  >
                    <span className="nav-item-left">
                      <BookOpen size={15} />
                      <span className="nav-item-label">Project Daily Reports</span>
                    </span>
                    <span className="nav-count">{projectDailyLogsCount}</span>
                  </button>
                  <button
                    type="button"
                    className={`nav-item ${section === 'achievements' ? 'active' : ''}`}
                    onClick={() => setSection('achievements')}
                  >
                    <span className="nav-item-left">
                      <Award size={15} />
                      <span className="nav-item-label">Project Achievements</span>
                    </span>
                    <span className="nav-count">{projectAchievementsCount}</span>
                  </button>
                </>
              )}

              {sidebarMode === 'type' && (
                <>
                  <div className="nav-group-label">Test Cases by Type</div>
                  {activeWorkspace.project.groupsInScope.map((gId) => {
                    const count = activeWorkspace.testCases.filter((tc) => tc.testGroup === gId)
                      .length;
                    const active = section === 'test-cases' && tcGroupFilter === gId;
                    return (
                      <button
                        key={gId}
                        type="button"
                        className={`nav-item ${active ? 'active' : ''}`}
                        onClick={() => {
                          setTcGroupFilter(gId);
                          setTcModuleFilter('');
                          setSection('test-cases');
                        }}
                      >
                        <span className="nav-item-left">
                          <ClipboardList size={14} />
                          <span className="nav-item-label">
                            {TEST_GROUP_MAP[gId]?.label ?? gId}
                          </span>
                        </span>
                        <span className="nav-count">{count}</span>
                      </button>
                    );
                  })}
                </>
              )}

              {sidebarMode === 'module' && (
                <>
                  <div className="nav-group-label">Test Cases by Module</div>
                  {activeWorkspace.modules.length === 0 ? (
                    <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--ink-muted)' }}>
                      No modules yet. Add them in Setup &amp; Intake.
                    </div>
                  ) : (
                    activeWorkspace.modules.map((m) => {
                      const count = activeWorkspace.testCases.filter((tc) => tc.moduleId === m.id)
                        .length;
                      const active = section === 'test-cases' && tcModuleFilter === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className={`nav-item ${active ? 'active' : ''}`}
                          onClick={() => {
                            setTcModuleFilter(m.id);
                            setTcGroupFilter('');
                            setSection('test-cases');
                          }}
                        >
                          <span className="nav-item-left">
                            <Layers size={14} />
                            <span className="nav-item-label">{m.name}</span>
                          </span>
                          <span className="nav-count">{count}</span>
                        </button>
                      );
                    })
                  )}
                </>
              )}
            </>
          )}
        </nav>

        {/* Sidebar Footer */}
        <div className="sidebar-footer">
          {activeWorkspace && (
            <>
              <button
                type="button"
                className={`nav-item ${section === 'tutorial' ? 'active' : ''}`}
                onClick={() => setSection('tutorial')}
              >
                <span className="nav-item-left">
                  <GraduationCap size={15} />
                  <span className="nav-item-label">QA Workflow Guide</span>
                </span>
              </button>
              <button
                type="button"
                className={`nav-item ${section === 'trash' ? 'active' : ''}`}
                onClick={() => setSection('trash')}
              >
                <span className="nav-item-left">
                  <Trash2 size={15} />
                  <span className="nav-item-label">Recycle Bin (30d)</span>
                </span>
                {activeWorkspace.trash.length > 0 && (
                  <span className="nav-count">{activeWorkspace.trash.length}</span>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            className={`nav-item ${section === 'settings' && settingsTab === 'profile' ? 'active' : ''}`}
            onClick={() => {
              setSettingsTab('profile');
              setSection('settings');
            }}
            title={`Signed-in profile: ${appState.profile.displayName} (${appState.profile.roleTitle})`}
          >
            <span className="nav-item-left">
              <UserCheck size={15} />
              <span className="nav-item-label">{appState.profile.displayName || 'Your Profile'}</span>
            </span>
            <span className="nav-count" style={{ fontSize: 10 }}>
              {appState.profile.roleKey === 'quality_assurance' ? 'QA' : appState.profile.roleTitle}
            </span>
          </button>

          <button
            type="button"
            className={`nav-item ${section === 'settings' && settingsTab !== 'profile' ? 'active' : ''}`}
            onClick={() => {
              if (settingsTab === 'profile') setSettingsTab('security');
              setSection('settings');
            }}
          >
            <span className="nav-item-left">
              <Settings size={15} />
              <span className="nav-item-label">Settings &amp; About</span>
            </span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            {/* Persistent Project Context Breadcrumb Banner on EVERY Project Workspace Screen */}
            {activeWorkspace && section !== 'settings' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  marginBottom: 3,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  onClick={() => exitToAllProjects('home')}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: 'var(--ink-muted)',
                    fontWeight: 600,
                    fontSize: 12,
                  }}
                  title="Exit project workspace and return to All Projects"
                >
                  All Projects
                </button>
                <ChevronRight size={12} color="var(--ink-muted)" />
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 700,
                    color: 'var(--ink-primary)',
                  }}
                >
                  <span
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      background: projectAccent,
                      display: 'inline-block',
                    }}
                  />
                  {activeWorkspace.project.title}
                </span>
                <span className="badge" style={{ fontSize: 10.5 }}>
                  {activeWorkspace.project.environment}
                </span>
                {activeWorkspace.project.buildVersion && (
                  <span className="badge badge-accent" style={{ fontSize: 10.5 }}>
                    Build {activeWorkspace.project.buildVersion}
                  </span>
                )}
              </div>
            )}

            <div className="topbar-title-row">
              {section === 'settings' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setSection(activeWorkspace ? 'dashboard' : 'home')}
                >
                  <ArrowLeft size={13} />{' '}
                  {activeWorkspace ? 'Back to Project Overview' : 'Back to All Projects'}
                </button>
              )}
              <h1 className="topbar-title">{sectionLabelMap[section]}</h1>
            </div>

            {activeWorkspace &&
              !['settings', 'tutorial'].includes(section) && (
                <div className="topbar-meta">
                  <span>{activeWorkspace.modules.length} modules</span>
                  <span>· {activeWorkspace.requirements.length} requirements</span>
                  <span>· {activeWorkspace.testCases.length} test cases</span>
                  <span>· {openBugCount} open bugs</span>
                  <span>· {retestCount} waiting retest</span>
                </div>
              )}
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPaletteMode('palette')}
              title="Quick Jump (Ctrl+K)"
            >
              <Search size={13} /> Jump <span className="mono" style={{ opacity: 0.7 }}>Ctrl+K</span>
            </button>
            {activeWorkspace && section !== 'settings' && section !== 'tutorial' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={openAiForCurrentSection}
                title="Opt-in Groq AI Drafts (Ctrl+Shift+A)"
              >
                <Sparkles size={13} color="var(--accent)" /> AI Drafts
              </button>
            )}
            {primaryAddLabel && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={triggerPrimaryAdd}
                title="Shortcut: Ctrl+N"
              >
                <Plus size={14} /> {primaryAddLabel}
              </button>
            )}
          </div>
        </header>

        <div className="workspace-body">
          <Suspense fallback={<div className="empty-state">Loading view...</div>}>
          {section === 'settings' ? (
            <SettingsAboutView
              appState={appState}
              activeProject={activeWorkspace?.project ?? null}
              initialTab={settingsTab}
              onStateUpdated={(next) => setAppState(next)}
              onProjectRestored={async (restoredId) => {
                await enterProjectWorkspace(restoredId, 'dashboard');
              }}
              onRequestAiConsentForActiveProject={() => setAiConsentOpen(true)}
              onNotify={notify}
            />
          ) : section === 'tutorial' ? (
            <TutorialView
              hasActiveProject={Boolean(activeWorkspace)}
              onNavigate={handleNavigate}
              onCreateProjectWithPreset={(presetId) => {
                setEditingProject(null);
                setProjectPresetId(presetId);
                setProjectModalOpen(true);
              }}
              onSeedSample={() => void handleSeedSample()}
            />
          ) : section === 'daily-log' ? (
            <DailyLogView
              myKaizen={myKaizen}
              projects={projects}
              scopedProject={activeWorkspace?.project ?? null}
              openCreateSignal={createDailyLogSignal}
              onRefreshMyKaizen={refreshMyKaizen}
              onExportDailyPdf={(date, projId) => {
                setExportInitialMode('daily');
                setExportInitialDate(date);
                setExportInitialDailyProjectId(projId ?? null);
                setSection('reports');
              }}
              onCreateAchievementForLog={(log: DailyLogRecord) => {
                setAchPrefillLog({
                  id: log.id,
                  logDate: log.logDate,
                  visibility: log.visibility,
                  projectId: log.projectId,
                  projectLabel: log.projectLabel,
                });
                setSection('achievements');
                setCreateAchSignal((s) => s + 1);
              }}
              onNotify={notify}
            />
          ) : section === 'achievements' ? (
            <AchievementsView
              myKaizen={myKaizen}
              projects={projects}
              scopedProject={activeWorkspace?.project ?? null}
              openCreateSignal={createAchSignal}
              prefillLog={achPrefillLog}
              onRefreshMyKaizen={refreshMyKaizen}
              onExportAchievementPdf={(ach) => {
                setExportInitialMode('achievement');
                setExportInitialAchievementId(ach.id);
                setExportInitialDailyProjectId(ach.projectId);
                setSection('reports');
              }}
              onNotify={notify}
            />
          ) : section === 'kaizen' ? (
            <KaizenGrowthView
              myKaizen={myKaizen}
              onRefreshMyKaizen={refreshMyKaizen}
              onNotify={notify}
            />
          ) : section === 'reports' ? (
            <ReportsExportView
              workspace={activeWorkspace}
              myKaizen={myKaizen}
              projects={projects}
              profile={appState.profile}
              initialMode={
                !activeWorkspace && exportInitialMode === 'project' ? 'range' : exportInitialMode
              }
              initialDate={exportInitialDate}
              initialDailyProjectId={exportInitialDailyProjectId}
              initialAchievementId={exportInitialAchievementId}
              onRefreshMyKaizen={refreshMyKaizen}
              onRefreshProject={refreshProjectOnly}
              onOpenProfileSettings={() => {
                setSettingsTab('profile');
                setSection('settings');
              }}
              onNotify={notify}
            />
          ) : loadingWorkspace ? (
            <div className="empty-state">Loading workspace...</div>
          ) : !activeWorkspace || section === 'home' ? (
            <HomeHubView
              projects={projects}
              recycleBin={recycleBin}
              initialTab={homeTab}
              onOpenProject={(id) => void enterProjectWorkspace(id, 'dashboard')}
              onCloneProject={(proj) => setCloneSourceProject(proj)}
              onArchiveProject={(proj) => void handleArchiveProject(proj)}
              onUnarchiveProject={(proj) => void handleUnarchiveProject(proj)}
              onMoveProjectToBin={(proj) => setProjectPendingBin(proj)}
              onRestoreBinItem={(item) => void handleRestoreBinItem(item)}
              onPurgeBinItem={(item) => void handlePurgeBinItem(item)}
              onConfirmPurgeExpired={() => {
                if (recycleBin.expiredCount > 0) {
                  setExpiryModalOpen(true);
                }
              }}
              onCreateWithPreset={(presetId) => {
                setEditingProject(null);
                setProjectPresetId(presetId);
                setProjectModalOpen(true);
              }}
              onSeedSample={() => void handleSeedSample()}
              onRestoreBackup={() => void handleRestoreFromMenu()}
            />
          ) : section === 'dashboard' ? (
            <DashboardView
              workspace={activeWorkspace}
              myKaizen={myKaizen}
              onNavigate={handleNavigate}
              onCreateRun={() => {
                setSection('test-runs');
                setCreateRunSignal((s) => s + 1);
              }}
              onCreateTestCase={() => {
                setSection('test-cases');
                setTcPrefillReqId(null);
                setCreateTcSignal((s) => s + 1);
              }}
            />
          ) : section === 'setup' || section === 'intake' ? (
            <ProjectSetupIntakeView
              workspace={activeWorkspace}
              initialTab={setupInitialTab}
              onRefresh={refreshProjectOnly}
              onEditProject={() => {
                setEditingProject(activeWorkspace.project);
                setProjectModalOpen(true);
              }}
              onCloneProject={() => setCloneSourceProject(activeWorkspace.project)}
              onToggleArchiveProject={() => {
                if (activeWorkspace.project.status === 'Archived') {
                  void handleUnarchiveProject(activeWorkspace.project);
                } else {
                  void handleArchiveProject(activeWorkspace.project);
                }
              }}
              onDeleteProject={() => setProjectPendingBin(activeWorkspace.project)}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onNavigate={handleNavigate}
              onNotify={notify}
            />
          ) : section === 'requirements' ? (
            <RequirementsView
              workspace={activeWorkspace}
              openCreateSignal={createReqSignal}
              onRefresh={refreshProjectOnly}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onCreateTestCaseForReq={(req: RequirementRecord) => {
                setTcPrefillReqId(req.id);
                setSection('test-cases');
                setCreateTcSignal((s) => s + 1);
              }}
              onNotify={notify}
            />
          ) : section === 'test-cases' ? (
            <TestCasesView
              workspace={activeWorkspace}
              initialGroupFilter={tcGroupFilter}
              initialModuleFilter={tcModuleFilter}
              prefillRequirementId={tcPrefillReqId}
              openCreateSignal={createTcSignal}
              onRefresh={refreshProjectOnly}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onNotify={notify}
            />
          ) : section === 'test-runs' ? (
            <TestRunsView
              workspace={activeWorkspace}
              openCreateSignal={createRunSignal}
              onRefresh={refreshProjectOnly}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onCreateBugFromFailure={(prefill) => {
                setEditingBug(null);
                setBugPrefill(prefill);
                setBugModalOpen(true);
              }}
              onNotify={notify}
            />
          ) : section === 'bugs' || section === 'retest' ? (
            <BugsView
              workspace={activeWorkspace}
              retestOnly={section === 'retest'}
              initialBugId={focusBugId}
              onRefresh={refreshProjectOnly}
              onOpenNewBug={() => {
                setEditingBug(null);
                setBugPrefill(null);
                setBugModalOpen(true);
              }}
              onEditBug={(bug) => {
                setEditingBug(bug);
                setBugPrefill(null);
                setBugModalOpen(true);
              }}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onNotify={notify}
            />
          ) : section === 'lessons' ? (
            <LessonsLearnedView
              workspace={activeWorkspace}
              openCreateSignal={createLessonSignal}
              onRefresh={refreshProjectOnly}
              onRequestDelete={(type, id) => void handleRequestDelete(type, id)}
              onNotify={notify}
            />
          ) : (
            <TrashView
              workspace={activeWorkspace}
              onRefresh={refreshActiveWorkspace}
              onConfirmPurgeExpired={() => {
                if (recycleBin.expiredCount > 0) {
                  setExpiryModalOpen(true);
                }
              }}
              onNotify={notify}
            />
          )}
          </Suspense>
        </div>
      </main>

      {/* Modals */}
      <ProjectModal
        key={editingProject?.id ?? (projectModalOpen ? `new-${projectPresetId ?? 'default'}` : 'closed')}
        open={projectModalOpen}
        initial={editingProject}
        initialPresetId={projectPresetId}
        onClose={() => setProjectModalOpen(false)}
        onSubmit={handleSaveProject}
      />

      {activeWorkspace && (
        <BugEditorModal
          open={bugModalOpen}
          workspace={activeWorkspace}
          editingBug={editingBug}
          prefill={bugPrefill}
          onClose={() => setBugModalOpen(false)}
          onSave={handleSaveBug}
        />
      )}

      <ConfirmDeleteModal
        impact={deleteImpact}
        busy={deleteBusy}
        onCancel={() => setDeleteImpact(null)}
        onConfirm={() => void handleConfirmSoftDelete()}
      />

      <CloneProjectModal
        open={Boolean(cloneSourceProject)}
        sourceProject={cloneSourceProject}
        onClose={() => setCloneSourceProject(null)}
        onCloned={async (result) => {
          await enterProjectWorkspace(result.project.id, 'dashboard');
          const s = result.summary;
          const parts = [
            `${s.testCasesCloned} test case(s)`,
            s.passedSummarizedCount > 0
              ? `${s.passedSummarizedCount} passed noted as baseline`
              : null,
            s.bugsCarriedOver > 0 ? `${s.bugsCarriedOver} unclosed bug(s)` : null,
            s.sourceArchived ? 'previous version archived' : null,
          ].filter(Boolean);
          notify(`Cloned "${result.project.title}" (${parts.join(' · ')}).`);
        }}
      />

      {projectPendingBin && (
        <div className="modal-overlay" onClick={() => setProjectPendingBin(null)}>
          <div className="modal" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Move Project to Recycle Bin (30 Days)?</h3>
            </div>
            <div className="modal-body">
              <p style={{ marginTop: 0 }}>
                <strong>{projectPendingBin.title}</strong> and all of its local test cases, runs, bugs, and evidence will be moved to the{' '}
                <strong>Recycle Bin</strong> for <strong>30 days</strong>.
              </p>
              <div className="alert alert-warn" style={{ marginBottom: 0 }}>
                You can revert it anytime within 30 days (or use <strong>Archive</strong> instead if you want to keep it indefinitely). After 30 days, QAizen will notify you and ask for confirmation before permanently deleting it.
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setProjectPendingBin(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => void handleConfirmMoveProjectToBin()}
              >
                Move to Recycle Bin
              </button>
            </div>
          </div>
        </div>
      )}

      <RecycleBinExpiryModal
        open={expiryModalOpen}
        recycleBin={recycleBin}
        busy={purgingExpired}
        onRestoreItem={(item) => void handleRestoreBinItem(item)}
        onReviewBin={() => {
          setExpiryModalOpen(false);
          setHomeTab('bin');
          exitToAllProjects('home');
        }}
        onConfirmPurgeExpired={() => void handleConfirmPurgeExpired()}
        onDismiss={() => setExpiryModalOpen(false)}
      />

      {activeWorkspace && (
        <>
          <AiAssistantModal
            open={aiModalOpen}
            appState={appState}
            workspace={activeWorkspace}
            initialFeature={aiInitialFeature}
            onClose={() => setAiModalOpen(false)}
            onOpenSettingsAi={() => {
              setSettingsTab('ai');
              setSection('settings');
            }}
            onRequireConsent={() => setAiConsentOpen(true)}
            onRefresh={refreshActiveWorkspace}
            onAcceptBugDraft={(prefill) => {
              setEditingBug(null);
              setBugPrefill(prefill);
              setBugModalOpen(true);
            }}
            onNotify={notify}
          />
          <AiConsentModal
            open={aiConsentOpen}
            projectTitle={activeWorkspace.project.title}
            onCancel={() => setAiConsentOpen(false)}
            onAccept={async () => {
              const next = await window.qaizen.ai.setProjectEnabled(
                activeWorkspace.project.id,
                true,
                true,
              );
              setAppState(next);
              setAiConsentOpen(false);
              notify(`Enabled Groq AI drafts for "${activeWorkspace.project.title}".`);
            }}
          />
        </>
      )}

      <QuickPaletteModal
        mode={paletteMode}
        workspace={activeWorkspace}
        onClose={() => setPaletteMode(null)}
        onNavigate={handleNavigate}
        onOpenAi={openAiForCurrentSection}
      />

      {/* Toasts */}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.isError ? 'toast-error' : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
};
