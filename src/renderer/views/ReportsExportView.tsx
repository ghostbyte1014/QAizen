/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FolderDown,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Paperclip,
  RefreshCw,
  Shield,
  ShieldOff,
  Sparkles,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { PORTFOLIO_SAFE_CHECKLIST } from '@shared/constants';
import { formatProfileFullName } from '@shared/profile';
import type {
  DailyExportOptions,
  DailyReportLayout,
  DateRangeExportOptions,
  EvidenceRecord,
  ExportAudience,
  ExportDetailLevel,
  ExportEvidenceMode,
  ExportPreviewResult,
  MyKaizenWorkspaceData,
  ProjectExportOptions,
  ProjectSummary,
  ProjectWorkspaceData,
  UserProfile,
} from '@shared/types';
import { MediaLightboxModal, type LightboxItem } from '../components/MediaLightboxModal';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

function generateSharePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  const arr = new Uint8Array(16);
  window.crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export type ReportExportMode = 'project' | 'daily' | 'range' | 'achievement';

const EMPTY_SELECTED_IDS: string[] = [];

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getWorkweekRange(weeksAgo: number): { start: string; end: string } {
  const now = new Date();
  const day = now.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday - weeksAgo * 7);
  const fri = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 4);
  return { start: formatIsoDate(mon), end: formatIsoDate(fri) };
}

function getCurrentMonthRange(): { start: string; end: string } {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  return { start: formatIsoDate(first), end: formatIsoDate(now) };
}

interface ReportsExportViewProps {
  workspace: ProjectWorkspaceData | null;
  myKaizen: MyKaizenWorkspaceData;
  projects?: ProjectSummary[];
  profile?: UserProfile;
  initialMode?: ReportExportMode;
  initialDate?: string | null;
  initialDailyProjectId?: string | null;
  initialAchievementId?: string | null;
  onRefreshMyKaizen?: () => Promise<void>;
  onRefreshProject?: () => Promise<void>;
  onOpenProfileSettings?: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ReportsExportView: React.FC<ReportsExportViewProps> = ({
  workspace,
  myKaizen,
  projects = [],
  profile,
  initialMode = 'project',
  initialDate = null,
  initialDailyProjectId = null,
  initialAchievementId = null,
  onRefreshMyKaizen,
  onRefreshProject,
  onOpenProfileSettings,
  onNotify,
}) => {
  const dailyLogs = myKaizen.dailyLogs;
  const achievements = myKaizen.achievements;

  const profileAuthorName = useMemo(
    () => profile?.displayName?.trim() || formatProfileFullName(profile) || 'QA Tester',
    [profile],
  );

  const [mode, setMode] = useState<ReportExportMode>(
    !workspace && initialMode === 'project' ? 'range' : initialMode,
  );
  const [audience, setAudience] = useState<ExportAudience>('internal');
  const [includeMedia, setIncludeMedia] = useState(false);
  const [mediaDisplayMode, setMediaDisplayMode] = useState<'thumbnails' | 'include'>('thumbnails');
  const [selectedMediaIds, setSelectedMediaIds] = useState<string[]>([]);
  const [mediaThumbs, setMediaThumbs] = useState<Record<string, string | null>>({});
  const [attachingMedia, setAttachingMedia] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [protectPdf, setProtectPdf] = useState(false);
  const [pdfPassword, setPdfPassword] = useState('');
  const [showPdfPassword, setShowPdfPassword] = useState(false);
  const [includeFooterCredit, setIncludeFooterCredit] = useState(true);
  const [includeSignOff, setIncludeSignOff] = useState(false);
  const [internName, setInternName] = useState(profileAuthorName);
  const [supervisorName, setSupervisorName] = useState(profile?.defaultSupervisorName || '');
  const [genericProjectLabel, setGenericProjectLabel] = useState('Web Application (QA Portfolio Sample)');
  const [maskTermsText, setMaskTermsText] = useState('');

  // Daily-specific options
  const uniqueDates = useMemo(() => {
    const map = new Map<string, { count: number; hours: number; visibilities: Set<string> }>();
    for (const l of dailyLogs) {
      const prev = map.get(l.logDate) ?? { count: 0, hours: 0, visibilities: new Set<string>() };
      prev.count += 1;
      prev.hours += l.hours;
      prev.visibilities.add(l.visibility);
      map.set(l.logDate, prev);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [dailyLogs]);

  const [selectedDate, setSelectedDate] = useState<string>(
    initialDate || uniqueDates[0]?.[0] || new Date().toISOString().slice(0, 10),
  );
  const [dailyProjectId, setDailyProjectId] = useState<string>(initialDailyProjectId ?? '');
  const [dailyLayout, setDailyLayout] = useState<DailyReportLayout>('compact');
  const [includePlanTomorrow, setIncludePlanTomorrow] = useState(true);

  // Date-Range (e.g. Last Week Mon-Fri) & Single Achievement options
  const defaultThisWeek = useMemo(() => getWorkweekRange(0), []);
  const [rangeStart, setRangeStart] = useState<string>(defaultThisWeek.start);
  const [rangeEnd, setRangeEnd] = useState<string>(defaultThisWeek.end);
  const [includeUnloggedActivity, setIncludeUnloggedActivity] = useState(true);
  const [includeAchievementsInRange, setIncludeAchievementsInRange] = useState(true);
  const [selectedAchievementId, setSelectedAchievementId] = useState<string>(
    initialAchievementId || achievements[0]?.id || '',
  );

  // Project-specific options
  const [detailLevel, setDetailLevel] = useState<ExportDetailLevel>('summary');
  const [buildFilter, setBuildFilter] = useState('');
  const [sections, setSections] = useState<ProjectExportOptions['includeSections']>({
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
  });

  // Preview & checklist state
  const [preview, setPreview] = useState<ExportPreviewResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [checklist, setChecklist] = useState<boolean[]>(() =>
    PORTFOLIO_SAFE_CHECKLIST.map(() => false),
  );
  const [exporting, setExporting] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState<'offline' | 'ai' | null>(null);
  const [lastSaved, setLastSaved] = useState<{ savedPath: string; fileName: string } | null>(null);

  useEffect(() => {
    setMode(!workspace && initialMode === 'project' ? 'range' : initialMode);
  }, [initialMode, workspace]);

  useEffect(() => {
    if (initialDate) {
      setSelectedDate(initialDate);
    }
  }, [initialDate]);

  useEffect(() => {
    setDailyProjectId(initialDailyProjectId ?? '');
  }, [initialDailyProjectId]);

  useEffect(() => {
    if (initialAchievementId) {
      setSelectedAchievementId(initialAchievementId);
    }
  }, [initialAchievementId]);

  // Reset portfolio checklist whenever options change so the user explicitly reviews the updated preview
  useEffect(() => {
    setChecklist(PORTFOLIO_SAFE_CHECKLIST.map(() => false));
  }, [
    mode,
    audience,
    selectedDate,
    rangeStart,
    rangeEnd,
    selectedAchievementId,
    dailyProjectId,
    dailyLayout,
    includeUnloggedActivity,
    includeAchievementsInRange,
    detailLevel,
    buildFilter,
    maskTermsText,
    genericProjectLabel,
  ]);

  useEffect(() => {
    setInternName(profileAuthorName);
  }, [profileAuthorName]);

  useEffect(() => {
    if (profile?.defaultSupervisorName !== undefined) {
      setSupervisorName(profile.defaultSupervisorName);
    }
  }, [profile?.defaultSupervisorName]);

  const debouncedAuthor = profileAuthorName;
  const debouncedIntern = useDebouncedValue(internName, 220);
  const debouncedSupervisor = useDebouncedValue(supervisorName, 220);
  const debouncedGenericLabel = useDebouncedValue(genericProjectLabel, 220);
  const debouncedMaskTermsText = useDebouncedValue(maskTermsText, 220);

  const maskTerms = useMemo(
    () =>
      debouncedMaskTermsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [debouncedMaskTermsText],
  );

  const uniqueBuilds = useMemo(
    () => Array.from(new Set((workspace?.testRuns ?? []).map((r) => r.buildVersion).filter(Boolean))),
    [workspace?.testRuns],
  );

  // Gather eligible attached media for the current mode (strictly Internal reports only)
  const availableMedia = useMemo<
    Array<{ record: EvidenceRecord; source: 'project' | 'mykaizen'; sourceLabel: string }>
  >(() => {
    if (mode === 'project') {
      if (!workspace) return [];
      const resultLabelById = new Map(
        workspace.testResults.map((r) => [r.id, `${r.runId} · ${r.testCaseId}`]),
      );
      return workspace.evidence.map((ev) => ({
        record: ev,
        source: 'project',
        sourceLabel:
          ev.linkedType === 'project'
            ? 'Project'
            : ev.linkedType === 'test_result'
              ? resultLabelById.get(ev.linkedId) ?? 'Test Result'
              : ev.linkedType === 'test_run' ||
                  ev.linkedType === 'bug' ||
                  ev.linkedType === 'test_case' ||
                  ev.linkedType === 'requirement'
                ? ev.linkedId
                : ev.linkedType.replace('_', ' '),
      }));
    }
    if (mode === 'daily') {
      const logIds = new Set(
        dailyLogs
          .filter((l) => l.logDate === selectedDate && (!dailyProjectId || l.projectId === dailyProjectId))
          .map((l) => l.id),
      );
      return myKaizen.evidence
        .filter((ev) => ev.linkedType === 'log_entry' && logIds.has(ev.linkedId))
        .map((ev) => ({ record: ev, source: 'mykaizen', sourceLabel: selectedDate }));
    }
    if (mode === 'range') {
      const logDateById = new Map<string, string>();
      for (const l of dailyLogs) {
        if (l.logDate >= rangeStart && l.logDate <= rangeEnd && (!dailyProjectId || l.projectId === dailyProjectId)) {
          logDateById.set(l.id, l.logDate);
        }
      }
      return myKaizen.evidence
        .filter((ev) => ev.linkedType === 'log_entry' && logDateById.has(ev.linkedId))
        .map((ev) => ({
          record: ev,
          source: 'mykaizen',
          sourceLabel: logDateById.get(ev.linkedId) ?? '',
        }));
    }
    const ach = achievements.find((a) => a.id === selectedAchievementId);
    if (!ach) return [];
    return myKaizen.evidence
      .filter(
        (ev) =>
          (ev.linkedType === 'achievement' && ev.linkedId === ach.id) ||
          (ach.logEntryId && ev.linkedType === 'log_entry' && ev.linkedId === ach.logEntryId),
      )
      .map((ev) => ({
        record: ev,
        source: 'mykaizen',
        sourceLabel: ev.linkedType === 'achievement' ? 'Achievement' : ach.achievementDate,
      }));
  }, [
    mode,
    workspace,
    dailyLogs,
    selectedDate,
    dailyProjectId,
    myKaizen.evidence,
    rangeStart,
    rangeEnd,
    achievements,
    selectedAchievementId,
  ]);

  // Keep selectedMediaIds synced cleanly when available media changes
  const availableMediaKey = availableMedia.map((m) => m.record.id).join(',');
  useEffect(() => {
    setSelectedMediaIds(availableMedia.map((m) => m.record.id));
  }, [availableMediaKey]);

  // Load lightweight cached thumbnails concurrently when Internal Media Checklist is visible
  useEffect(() => {
    if (audience !== 'internal' || !includeMedia || availableMedia.length === 0) return;
    let active = true;
    const imageItems = availableMedia.filter((m) => m.record.mimeType.startsWith('image/'));
    if (imageItems.length === 0) return;
    void Promise.all(
      imageItems.map(async (item) => {
        try {
          const res =
            item.source === 'project' && workspace
              ? await window.qaizen.evidence.getPreview(workspace.project.id, item.record.id, 'thumb')
              : await window.qaizen.myKaizen.getEvidencePreview(item.record.id, 'thumb');
          return [item.record.id, res.dataUrl] as const;
        } catch {
          return [item.record.id, null] as const;
        }
      }),
    ).then((pairs) => {
      if (active) setMediaThumbs(Object.fromEntries(pairs));
    });
    return () => {
      active = false;
    };
  }, [audience, includeMedia, availableMediaKey, workspace?.project.id]);

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      availableMedia.map((item) => ({
        record: item.record,
        sourceLabel: item.sourceLabel,
        loadFullUrl: async () => {
          if (!item.record.mimeType.startsWith('image/')) return null;
          const res =
            item.source === 'project' && workspace
              ? await window.qaizen.evidence.getPreview(workspace.project.id, item.record.id, 'full')
              : await window.qaizen.myKaizen.getEvidencePreview(item.record.id, 'full');
          return res.dataUrl;
        },
        onOpenExternal: () => {
          if (item.source === 'project' && workspace) {
            void window.qaizen.evidence.openFile(workspace.project.id, item.record.id);
          } else {
            void window.qaizen.myKaizen.openEvidenceFile(item.record.id);
          }
        },
      })),
    [availableMedia, workspace],
  );

  const effectiveIncludeMedia = audience === 'internal' && includeMedia;
  const effectiveEvidenceMode: ExportEvidenceMode = effectiveIncludeMedia
    ? mediaDisplayMode
    : 'exclude';
  const effectiveSelectedIds = useMemo(
    () => (effectiveIncludeMedia ? selectedMediaIds : EMPTY_SELECTED_IDS),
    [effectiveIncludeMedia, selectedMediaIds],
  );

  const dailyOptions: DailyExportOptions = useMemo(
    () => ({
      logDate: selectedDate,
      projectId: dailyProjectId || null,
      authorName: debouncedAuthor,
      audience,
      layout: dailyLayout,
      evidenceMode: effectiveEvidenceMode,
      includeMedia: effectiveIncludeMedia,
      selectedEvidenceIds: effectiveSelectedIds,
      includePlanTomorrow,
      includeFooterCredit,
      includeSignOff,
      internName: debouncedIntern,
      supervisorName: debouncedSupervisor,
      maskTerms,
      genericProjectLabel: debouncedGenericLabel,
    }),
    [
      selectedDate,
      dailyProjectId,
      debouncedAuthor,
      audience,
      dailyLayout,
      effectiveEvidenceMode,
      effectiveIncludeMedia,
      effectiveSelectedIds,
      includePlanTomorrow,
      includeFooterCredit,
      includeSignOff,
      debouncedIntern,
      debouncedSupervisor,
      maskTerms,
      debouncedGenericLabel,
    ],
  );

  const projectOptions: ProjectExportOptions = useMemo(
    () => ({
      authorName: debouncedAuthor,
      audience,
      detailLevel,
      evidenceMode: effectiveEvidenceMode,
      includeMedia: effectiveIncludeMedia,
      selectedEvidenceIds: effectiveSelectedIds,
      buildFilter: buildFilter || undefined,
      includeSections: { ...sections, signOff: includeSignOff || sections.signOff },
      includeFooterCredit,
      internName: debouncedIntern,
      supervisorName: debouncedSupervisor,
      maskTerms,
      genericProjectLabel: debouncedGenericLabel,
    }),
    [
      debouncedAuthor,
      audience,
      detailLevel,
      effectiveEvidenceMode,
      effectiveIncludeMedia,
      effectiveSelectedIds,
      buildFilter,
      sections,
      includeFooterCredit,
      includeSignOff,
      debouncedIntern,
      debouncedSupervisor,
      maskTerms,
      debouncedGenericLabel,
    ],
  );

  const rangeOptions: DateRangeExportOptions = useMemo(
    () => ({
      startDate: rangeStart,
      endDate: rangeEnd,
      projectId: dailyProjectId || null,
      includeUnloggedActivity,
      includeAchievements: includeAchievementsInRange,
      achievementId: mode === 'achievement' ? selectedAchievementId || null : null,
      authorName: debouncedAuthor,
      audience,
      evidenceMode: effectiveEvidenceMode,
      includeMedia: effectiveIncludeMedia,
      selectedEvidenceIds: effectiveSelectedIds,
      includeFooterCredit,
      includeSignOff,
      internName: debouncedIntern,
      supervisorName: debouncedSupervisor,
      maskTerms,
      genericProjectLabel: debouncedGenericLabel,
    }),
    [
      rangeStart,
      rangeEnd,
      dailyProjectId,
      includeUnloggedActivity,
      includeAchievementsInRange,
      mode,
      selectedAchievementId,
      debouncedAuthor,
      audience,
      effectiveEvidenceMode,
      effectiveIncludeMedia,
      effectiveSelectedIds,
      includeFooterCredit,
      includeSignOff,
      debouncedIntern,
      debouncedSupervisor,
      maskTerms,
      debouncedGenericLabel,
    ],
  );

  const previewReqRef = useRef(0);

  const loadPreview = React.useCallback(async () => {
    const reqId = ++previewReqRef.current;
    setLoadingPreview(true);
    setPreviewError(null);
    try {
      let res: ExportPreviewResult;
      if (mode === 'daily') {
        res = await window.qaizen.myKaizen.previewDailyPdf(dailyOptions);
      } else if (mode === 'range' || mode === 'achievement') {
        if (mode === 'achievement' && !selectedAchievementId) {
          if (reqId === previewReqRef.current) {
            setPreview(null);
            setPreviewError('No achievement selected yet. Save a Daily STAR or Completed Project Achievement first.');
          }
          return;
        }
        res = await window.qaizen.myKaizen.previewRangePdf(rangeOptions);
      } else {
        if (!workspace) {
          if (reqId === previewReqRef.current) {
            setPreview(null);
            setPreviewError('Open a project first to generate a Project QA Report PDF (Personal Accomplishment PDF is available anytime).');
          }
          return;
        }
        res = await window.qaizen.exports.previewProject(workspace.project.id, projectOptions);
      }
      if (reqId === previewReqRef.current) {
        setPreview(res);
      }
    } catch (err) {
      if (reqId === previewReqRef.current) {
        setPreview(null);
        setPreviewError(err instanceof Error ? err.message : 'Unable to generate preview.');
      }
    } finally {
      if (reqId === previewReqRef.current) {
        setLoadingPreview(false);
      }
    }
  }, [mode, workspace, dailyOptions, rangeOptions, selectedAchievementId, projectOptions]);

  useEffect(() => {
    void loadPreview();
  }, [loadPreview]);

  const allChecklistConfirmed = checklist.every(Boolean);
  const passwordValid = !protectPdf || pdfPassword.trim().length >= 4;
  const canExport =
    Boolean(preview) &&
    !previewError &&
    !exporting &&
    passwordValid &&
    (audience === 'internal' || allChecklistConfirmed);

  const handleAttachMediaHere = async () => {
    setAttachingMedia(true);
    try {
      if (mode === 'project') {
        if (!workspace) return;
        const added = await window.qaizen.evidence.pickAndAttach(
          workspace.project.id,
          'project',
          workspace.project.id,
          '',
          false,
        );
        if (added.length > 0) {
          setIncludeMedia(true);
          if (onRefreshProject) await onRefreshProject();
          onNotify(`Attached ${added.length} Internal media file(s) to project.`);
        }
      } else if (mode === 'achievement') {
        if (!selectedAchievementId) {
          onNotify('Select an achievement first before attaching media.', true);
          return;
        }
        const added = await window.qaizen.myKaizen.pickAndAttachEvidence(
          selectedAchievementId,
          '',
          false,
          'achievement',
        );
        if (added.length > 0) {
          setIncludeMedia(true);
          if (onRefreshMyKaizen) await onRefreshMyKaizen();
          onNotify(`Attached ${added.length} Internal media file(s) to achievement.`);
        }
      } else {
        const targetDate = mode === 'daily' ? selectedDate : rangeEnd || selectedDate;
        const existingLog = dailyLogs.find(
          (l) => l.logDate === targetDate && (!dailyProjectId || l.projectId === dailyProjectId),
        );
        let linkedLogId = existingLog?.id;
        if (!linkedLogId) {
          const draft = await window.qaizen.myKaizen.generateDailyDraftOffline(
            targetDate,
            dailyProjectId || null,
          );
          const created = await window.qaizen.myKaizen.saveDailyLog({
            logDate: targetDate,
            projectId: dailyProjectId || null,
            projectLabel: draft.projectLabel,
            buildVersion: draft.buildVersion,
            hours: 8,
            visibility: 'confidential',
            summary: draft.hasActivity ? draft.summary : `Internal report for ${targetDate}.`,
            workCompleted: draft.hasActivity ? draft.workCompleted : [],
            learnings: draft.learnings,
            skills: draft.skills,
            tools: draft.tools,
            planTomorrow: draft.planTomorrow,
          });
          linkedLogId = created.id;
        }
        const added = await window.qaizen.myKaizen.pickAndAttachEvidence(
          linkedLogId,
          '',
          false,
          'log_entry',
        );
        if (added.length > 0) {
          setIncludeMedia(true);
          if (onRefreshMyKaizen) await onRefreshMyKaizen();
          onNotify(`Attached ${added.length} Internal media file(s) to ${targetDate}.`);
        }
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not attach media.', true);
    } finally {
      setAttachingMedia(false);
    }
  };

  const handleSavePdf = async (chooseLocation: boolean) => {
    if (!canExport) return;
    setExporting(true);
    const exportPwd = protectPdf ? pdfPassword.trim() : undefined;
    try {
      const result =
        mode === 'daily'
          ? await window.qaizen.myKaizen.saveDailyPdf(
              { ...dailyOptions, pdfPassword: exportPwd },
              chooseLocation,
            )
          : mode === 'range' || mode === 'achievement'
            ? await window.qaizen.myKaizen.saveRangePdf(
                { ...rangeOptions, pdfPassword: exportPwd },
                chooseLocation,
              )
            : await window.qaizen.exports.saveProjectPdf(
                workspace!.project.id,
                { ...projectOptions, pdfPassword: exportPwd },
                chooseLocation,
              );
      if (result.canceled) return;
      setLastSaved({ savedPath: result.savedPath, fileName: result.fileName });
      onNotify(
        exportPwd
          ? `Saved password-protected PDF: ${result.fileName}`
          : `Saved PDF: ${result.fileName}`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'PDF export failed.', true);
    } finally {
      setExporting(false);
    }
  };

  const handleAutoGenerateDailyAndPreview = async (genMode: 'offline' | 'ai') => {
    if (!selectedDate) return;
    setAutoGenerating(genMode);
    const scopeProjId = dailyProjectId || null;
    try {
      const draft =
        genMode === 'offline'
          ? await window.qaizen.myKaizen.generateDailyDraftOffline(selectedDate, scopeProjId)
          : await window.qaizen.myKaizen.summarizeDailyWithAi({
              logDate: selectedDate,
              projectId: scopeProjId,
              maskSensitive: true,
              maskTerms,
            });
      if (!draft.hasActivity) {
        onNotify(
          `No QA records were saved or executed on ${selectedDate}. Pick a date with QA activity first.`,
          true,
        );
        return;
      }
      const existingDayLog = dailyLogs.find(
        (l) => l.logDate === selectedDate && (scopeProjId ? l.projectId === scopeProjId : !l.projectId),
      );
      await window.qaizen.myKaizen.saveDailyLog({
        logDate: selectedDate,
        projectId: scopeProjId,
        projectLabel: draft.projectLabel,
        buildVersion: draft.buildVersion,
        hours: existingDayLog ? existingDayLog.hours : 8,
        visibility: audience === 'portfolio_safe' ? 'portfolio_safe' : 'confidential',
        summary: draft.summary,
        workCompleted: draft.workCompleted,
        learnings: draft.learnings,
        todaysKaizenAction: draft.todaysKaizenAction,
        todaysKaizenWhy: draft.todaysKaizenWhy,
        questionsGaps: draft.questionsGaps,
        skills: draft.skills,
        tools: draft.tools,
        planTomorrow: draft.planTomorrow,
      });
      if (onRefreshMyKaizen) {
        await onRefreshMyKaizen();
      }
      await loadPreview();
      onNotify(
        genMode === 'ai'
          ? `AI summarized ${selectedDate} and refreshed the PDF preview.`
          : `Auto-generated ${selectedDate} offline and refreshed the PDF preview.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not generate daily summary.', true);
    } finally {
      setAutoGenerating(null);
    }
  };

  const toggleSection = (key: keyof ProjectExportOptions['includeSections']) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="tabs" style={{ marginBottom: 0 }}>
        {workspace && (
          <button
            type="button"
            className={`tab-btn ${mode === 'project' ? 'active' : ''}`}
            onClick={() => setMode('project')}
          >
            Project QA Report PDF ({workspace.project.title})
          </button>
        )}
        <button
          type="button"
          className={`tab-btn ${mode === 'range' ? 'active' : ''}`}
          onClick={() => setMode('range')}
        >
          Date-Range Summary PDF (Mon–Fri / Custom)
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === 'daily' ? 'active' : ''}`}
          onClick={() => setMode('daily')}
        >
          Single-Day PDF ({uniqueDates.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === 'achievement' ? 'active' : ''}`}
          onClick={() => setMode('achievement')}
        >
          Achievement / STAR PDF ({achievements.length})
        </button>
      </div>

      {lastSaved && (
        <div className="alert alert-success" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} />
            <span>
              Exported <strong>{lastSaved.fileName}</strong> to{' '}
              <span className="mono">{lastSaved.savedPath}</span>
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void window.qaizen.exports.openExportFile(lastSaved.savedPath)}
          >
            <ExternalLink size={13} /> Open PDF
          </button>
        </div>
      )}

      <div className="split-view" style={{ gridTemplateColumns: 'minmax(330px, 38%) minmax(0, 62%)', height: 'calc(100vh - 196px)' }}>
        {/* Left: Options & Portfolio-Safe Checklist */}
        <div className="split-detail" style={{ padding: 16 }}>
          <h3 className="card-title" style={{ marginBottom: 12 }}>
            Export Settings
          </h3>

          {/* Audience Switch */}
          <div className="field">
            <label>Audience &amp; Confidentiality</label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${audience === 'internal' ? 'btn-primary' : ''}`}
                onClick={() => setAudience('internal')}
              >
                <ShieldOff size={13} /> Internal (Full)
              </button>
              <button
                type="button"
                className={`btn btn-sm ${audience === 'portfolio_safe' ? 'btn-success' : ''}`}
                onClick={() => setAudience('portfolio_safe')}
              >
                <Shield size={13} /> Portfolio-safe
              </button>
            </div>
          </div>

          {mode === 'daily' ? (
            <>
              <div className="form-row">
                <div className="field">
                  <label>Pick Any Date</label>
                  <input
                    type="date"
                    className="input"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Or Saved Report Dates</label>
                  <select
                    className="select"
                    value={uniqueDates.some(([dt]) => dt === selectedDate) ? selectedDate : ''}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDate(e.target.value);
                    }}
                  >
                    <option value="">
                      {uniqueDates.length === 0 ? 'No saved reports yet' : 'Jump to saved date...'}
                    </option>
                    {uniqueDates.map(([dt, info]) => (
                      <option key={dt} value={dt}>
                        {dt} ({info.count} {info.count === 1 ? 'entry' : 'entries'} · {info.hours}h)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label>Accomplishment Scope (Combined vs. Single Project)</label>
                <select
                  className="select"
                  value={dailyProjectId}
                  onChange={(e) => setDailyProjectId(e.target.value)}
                >
                  <option value="">All Projects Combined on This Date (Personal Accomplishment)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Only {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  marginBottom: 12,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ flex: 1 }}
                  disabled={autoGenerating !== null}
                  onClick={() => void handleAutoGenerateDailyAndPreview('offline')}
                  title="Auto-generate & save accomplishment report strictly from this date's saved QA data (offline)"
                >
                  <Wand2 size={13} />{' '}
                  {autoGenerating === 'offline' ? 'Generating...' : 'Auto-Fill Day (Offline)'}
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1 }}
                  disabled={autoGenerating !== null}
                  onClick={() => void handleAutoGenerateDailyAndPreview('ai')}
                  title="Summarize this date's saved QA data with Groq AI and load live preview"
                >
                  <Sparkles size={13} />{' '}
                  {autoGenerating === 'ai' ? 'Summarizing...' : 'Summarize Daily (AI)'}
                </button>
              </div>
            </>
          ) : mode === 'range' ? (
            <>
              <div className="field">
                <label>Quick Period Presets</label>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const r = getWorkweekRange(0);
                      setRangeStart(r.start);
                      setRangeEnd(r.end);
                    }}
                  >
                    This Week (Mon–Fri)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const r = getWorkweekRange(1);
                      setRangeStart(r.start);
                      setRangeEnd(r.end);
                    }}
                  >
                    Last Week (Mon–Fri)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const r = getCurrentMonthRange();
                      setRangeStart(r.start);
                      setRangeEnd(r.end);
                    }}
                  >
                    This Month
                  </button>
                </div>
              </div>
              <div className="form-row">
                <div className="field">
                  <label>From Date</label>
                  <input
                    type="date"
                    className="input"
                    value={rangeStart}
                    onChange={(e) => setRangeStart(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>To Date</label>
                  <input
                    type="date"
                    className="input"
                    min={rangeStart || undefined}
                    value={rangeEnd}
                    onChange={(e) => setRangeEnd(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label>Scope (All Projects vs. Single Project)</label>
                <select
                  className="select"
                  value={dailyProjectId}
                  onChange={(e) => setDailyProjectId(e.target.value)}
                >
                  <option value="">All Projects Combined</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      Only {p.title}
                    </option>
                  ))}
                </select>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={includeUnloggedActivity}
                  onChange={(e) => setIncludeUnloggedActivity(e.target.checked)}
                />
                Auto-include QA activity from days without a manually saved report
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={includeAchievementsInRange}
                  onChange={(e) => setIncludeAchievementsInRange(e.target.checked)}
                />
                Include Daily STAR &amp; Project Achievements in this period
              </label>
            </>
          ) : mode === 'achievement' ? (
            <div className="field">
              <label>Select Daily STAR or Completed Project Achievement</label>
              <select
                className="select"
                value={selectedAchievementId}
                onChange={(e) => setSelectedAchievementId(e.target.value)}
              >
                {achievements.length === 0 ? (
                  <option value="">No achievements saved yet</option>
                ) : (
                  achievements.map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.scope === 'project' ? 'Project' : 'Daily STAR'}] {a.achievementDate} — {a.title}
                    </option>
                  ))
                )}
              </select>
            </div>
          ) : (
            <div className="form-row">
              <div className="field">
                <label>Detail Level</label>
                <select
                  className="select"
                  value={detailLevel}
                  onChange={(e) => setDetailLevel(e.target.value as ExportDetailLevel)}
                >
                  <option value="summary">Summary</option>
                  <option value="full">Full Details</option>
                </select>
              </div>
              <div className="field">
                <label>Build Filter</label>
                <select
                  className="select"
                  value={buildFilter}
                  onChange={(e) => setBuildFilter(e.target.value)}
                >
                  <option value="">All Builds</option>
                  {uniqueBuilds.map((b) => (
                    <option key={b} value={b}>
                      Build {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <UserCheck size={12} color="var(--accent)" /> Author Name
              </span>
              <span className="badge badge-accent" style={{ fontSize: 10 }}>
                From Profile
              </span>
            </label>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <div
                className="input"
                style={{
                  background: 'var(--bg-surface-subtle)',
                  color: 'var(--ink-primary)',
                  fontWeight: 600,
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={`Automatically synced from your QAizen Profile: ${profileAuthorName}`}
              >
                {profileAuthorName}
              </div>
              {onOpenProfileSettings && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={onOpenProfileSettings}
                  title="Update your name in Settings → Profile & Device"
                >
                  Edit Profile
                </button>
              )}
            </div>
          </div>

          {/* Internal-Only Attached Media & Screenshots Checklist */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface-subtle)',
              marginBottom: 12,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                <ImageIcon size={14} color="var(--accent)" /> Attached Media &amp; Screenshots
                <span className="badge badge-fail" style={{ fontSize: 10 }}>
                  <Lock size={9} /> Internal Only
                </span>
              </strong>
              {audience === 'internal' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={attachingMedia || (mode === 'project' && !workspace)}
                  onClick={() => void handleAttachMediaHere()}
                  title="Attach screenshots or media directly to this report (Internal only)"
                >
                  <Paperclip size={12} /> {attachingMedia ? 'Attaching...' : '+ Attach Media'}
                </button>
              )}
            </div>

            {audience === 'portfolio_safe' ? (
              <div style={{ fontSize: 11.8, color: 'var(--ink-secondary)', lineHeight: 1.45 }}>
                Attached media and screenshots are <strong>strictly excluded</strong> from Portfolio-safe PDFs to
                protect client screens, contracts, and business confidentiality. Switch Audience to{' '}
                <strong>Internal</strong> to attach or include media.
              </div>
            ) : (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: includeMedia ? 8 : 0 }}>
                  <input
                    type="checkbox"
                    checked={includeMedia}
                    onChange={(e) => setIncludeMedia(e.target.checked)}
                  />
                  Include Attached Media / Screenshots in Internal PDF ({availableMedia.length} available)
                </label>

                {includeMedia && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <select
                        className="select"
                        style={{ padding: '4px 8px', fontSize: 11.8, width: 'auto' }}
                        value={mediaDisplayMode}
                        onChange={(e) => setMediaDisplayMode(e.target.value as 'thumbnails' | 'include')}
                      >
                        <option value="thumbnails">Compact Thumbnails (3–4 per row)</option>
                        <option value="include">Large Viewable Images (2 per row)</option>
                      </select>
                      {availableMedia.length > 0 && (
                        <div style={{ display: 'flex', gap: 6, fontSize: 11.5 }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => setSelectedMediaIds(availableMedia.map((m) => m.record.id))}
                          >
                            Select All
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '2px 6px' }}
                            onClick={() => setSelectedMediaIds([])}
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>

                    {availableMedia.length === 0 ? (
                      <div className="muted" style={{ fontSize: 11.8 }}>
                        No media attached yet for this selection. Click <strong>+ Attach Media</strong> above to add
                        screenshots.
                      </div>
                    ) : (
                      <div
                        style={{
                          maxHeight: 165,
                          overflowY: 'auto',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                          paddingRight: 2,
                        }}
                      >
                        {availableMedia.map((item, idx) => {
                          const checked = selectedMediaIds.includes(item.record.id);
                          const thumb = mediaThumbs[item.record.id];
                          return (
                            <div
                              key={item.record.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                                padding: '4px 6px',
                                borderRadius: 6,
                                background: 'var(--bg-surface)',
                                border: '1px solid var(--border-subtle)',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedMediaIds((prev) => [...prev, item.record.id]);
                                  } else {
                                    setSelectedMediaIds((prev) => prev.filter((id) => id !== item.record.id));
                                  }
                                }}
                              />
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={item.record.originalName}
                                  style={{
                                    width: 34,
                                    height: 26,
                                    objectFit: 'cover',
                                    borderRadius: 4,
                                    cursor: 'pointer',
                                    flexShrink: 0,
                                  }}
                                  onClick={() => setLightboxIndex(idx)}
                                  title="Click to inspect full-size inside QAizen"
                                />
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ padding: '2px 5px', fontSize: 10 }}
                                  onClick={() => setLightboxIndex(idx)}
                                >
                                  View
                                </button>
                              )}
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div
                                  style={{
                                    fontSize: 12,
                                    fontWeight: 600,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                  title={item.record.originalName}
                                >
                                  {item.record.originalName}
                                </div>
                                <div className="muted" style={{ fontSize: 10.5 }}>
                                  {item.sourceLabel}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {mode === 'daily' && dailyLayout === 'compact' && selectedMediaIds.length > 0 && (
                      <div className="muted" style={{ fontSize: 11, marginTop: 5 }}>
                        Note: Attaching multiple images to Compact 1 may extend the report beyond 1 page.
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>

          {audience === 'portfolio_safe' && (
            <>
              <div className="field">
                <label>Generic Project Label (replaces real project name)</label>
                <input
                  className="input"
                  value={genericProjectLabel}
                  onChange={(e) => setGenericProjectLabel(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Extra Words to Mask (comma-separated: client, company, server)</label>
                <input
                  className="input"
                  placeholder="e.g., Acme Corp, internal-portal"
                  value={maskTermsText}
                  onChange={(e) => setMaskTermsText(e.target.value)}
                />
              </div>
            </>
          )}

          {mode === 'daily' ? (
            <>
              <div className="field">
                <label>Daily Report Summary Level</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${dailyLayout === 'compact' ? 'btn-primary' : ''}`}
                    style={{ justifyContent: 'center' }}
                    onClick={() => setDailyLayout('compact')}
                    title="Summary of summary: distilled 1-page executive brief at normal readable font size"
                  >
                    Compact 1 (1 Page)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${dailyLayout === 'compact_2' ? 'btn-primary' : ''}`}
                    style={{ justifyContent: 'center' }}
                    onClick={() => setDailyLayout('compact_2')}
                    title="Summary of expanded: grouped work highlights, condensed STAR results & key learnings across 2 pages at normal font size"
                  >
                    Compact 2 (2 Pages)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${dailyLayout === 'expanded' ? 'btn-primary' : ''}`}
                    style={{ justifyContent: 'center' }}
                    onClick={() => setDailyLayout('expanded')}
                    title="Complete daily report with every work row, full STAR breakdown, full reflections, and all evidence"
                  >
                    Expanded
                  </button>
                </div>
                <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>
                  {dailyLayout === 'compact'
                    ? 'Summary of Compact 2: 1-page condensed report at normal readable text size (top work groups, key result, takeaway & next step).'
                    : dailyLayout === 'compact_2'
                      ? 'Summary of Expanded: grouped work rows, condensed Action/Result achievements, key learnings & up to 3 evidence previews across 2 pages.'
                      : 'Complete daily report: every work row, complete STAR breakdown, full reflections, and all evidence across as many pages as needed.'}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12.5 }}>
                <input
                  type="checkbox"
                  checked={includePlanTomorrow}
                  onChange={(e) => setIncludePlanTomorrow(e.target.checked)}
                />
                Include Plan for Tomorrow
              </label>
            </>
          ) : mode === 'project' ? (
            <div className="field">
              <label>Included Sections</label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, fontSize: 12 }}>
                {(
                  [
                    ['executiveSummary', 'Executive summary'],
                    ['scopeAndAccess', 'Scope & access'],
                    ['requirements', 'Requirements'],
                    ['coverageMatrix', 'Coverage matrix'],
                    ['testCases', 'Test cases'],
                    ['testRuns', 'Test runs'],
                    ['bugs', 'Bug report'],
                    ['retestResults', 'Retest results'],
                    ['lessonsAndKaizen', 'Achievements & Kaizen'],
                    ['signOff', 'Sign-off block'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      checked={sections[key]}
                      onChange={() => toggleSection(key)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          ) : null}

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={includeSignOff}
              onChange={(e) => {
                const checked = e.target.checked;
                setIncludeSignOff(checked);
                setSections((prev) => ({ ...prev, signOff: checked }));
              }}
            />
            Include Sign-Off Block at bottom (Intern &amp; Supervisor names — optional)
          </label>

          {includeSignOff && (
            <div className="form-row" style={{ marginBottom: 10 }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Intern / QA Tester Name</label>
                <input
                  className="input"
                  placeholder={profileAuthorName}
                  value={internName}
                  onChange={(e) => setInternName(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Supervisor Name (Optional)</label>
                <input
                  className="input"
                  placeholder="Leave blank for signature line only"
                  value={supervisorName}
                  onChange={(e) => setSupervisorName(e.target.value)}
                />
              </div>
            </div>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={includeFooterCredit}
              onChange={(e) => setIncludeFooterCredit(e.target.checked)}
            />
            Show &quot;Generated with QAizen&quot; in footer
          </label>

          {/* Optional Offline Password-Protected PDF Sharing */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface-subtle)',
              marginBottom: 12,
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: protectPdf ? 8 : 0 }}>
              <input
                type="checkbox"
                checked={protectPdf}
                onChange={(e) => setProtectPdf(e.target.checked)}
              />
              <KeyRound size={13} color="var(--accent)" /> Password-Protect Exported PDF (for Secure Sharing)
            </label>
            {protectPdf && (
              <>
                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                  <input
                    type={showPdfPassword ? 'text' : 'password'}
                    className="input mono"
                    placeholder="Enter Share Password (min 4 chars)"
                    value={pdfPassword}
                    onChange={(e) => setPdfPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowPdfPassword((s) => !s)}
                    title={showPdfPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPdfPassword ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const next = generateSharePassword();
                      setPdfPassword(next);
                      setShowPdfPassword(true);
                    }}
                    title="Generate strong random Share Password"
                  >
                    <RefreshCw size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!pdfPassword.trim()}
                    onClick={() => {
                      void navigator.clipboard.writeText(pdfPassword.trim());
                      onNotify('Copied PDF Share Password to clipboard.');
                    }}
                    title="Copy Share Password"
                  >
                    <Copy size={13} />
                  </button>
                </div>
                <div className="muted" style={{ fontSize: 11.2 }}>
                  Recipients open the PDF in Edge, Chrome, or Acrobat with this password. Send the password via a
                  separate channel and <strong>never reuse your QAizen Master Recovery Key</strong>.
                </div>
                {!passwordValid && (
                  <div style={{ fontSize: 11.5, color: 'var(--kaizen-red)', marginTop: 4 }}>
                    Enter at least 4 characters to enable export.
                  </div>
                )}
              </>
            )}
          </div>

          {/* Mandatory Portfolio-Safe Confirmation Checklist (Section 12.6 & 12.8) */}
          {audience === 'portfolio_safe' && (
            <div
              style={{
                padding: '11px 13px',
                borderRadius: 8,
                background: 'var(--status-blocked-bg)',
                border: '1px solid var(--border-strong)',
                borderLeft: '4px solid var(--status-blocked)',
                marginBottom: 14,
                color: 'var(--ink-primary)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 700,
                  fontSize: 12.5,
                  color: 'var(--status-blocked)',
                  marginBottom: 6,
                }}
              >
                <AlertTriangle size={14} /> Portfolio-Safe Checklist (Required)
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-secondary)', marginBottom: 8 }}>
                The Portfolio-safe flag and automatic masking are <strong>aids, not guarantees</strong>. Review the preview on the right and confirm every item before saving.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {PORTFOLIO_SAFE_CHECKLIST.map((item, idx) => (
                  <label
                    key={idx}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 7,
                      fontSize: 12,
                      color: 'var(--ink-primary)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checklist[idx]}
                      onChange={(e) =>
                        setChecklist((prev) =>
                          prev.map((val, i) => (i === idx ? e.target.checked : val)),
                        )
                      }
                      style={{ marginTop: 2 }}
                    />
                    <span>{item}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              disabled={!canExport}
              onClick={() => void handleSavePdf(false)}
            >
              <FolderDown size={15} />
              {exporting
                ? 'Generating PDF...'
                : mode === 'project'
                  ? 'Export to Project Folder'
                  : 'Export to MyKaizen Folder'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canExport}
              onClick={() => void handleSavePdf(true)}
            >
              <FileDown size={15} /> Save As...
            </button>
          </div>
          {preview && (
            <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--ink-muted)' }}>
              Filename: <span className="mono">{preview.suggestedFilename}</span>
              {audience === 'portfolio_safe' && (
                <div>
                  Excluded confidential items: <strong>{preview.excludedConfidentialCount}</strong> ·
                  Masked patterns: <strong>{preview.redactionsApplied}</strong>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Sandboxed Live PDF HTML Preview */}
        <div className="split-list">
          <div className="split-list-toolbar" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 13 }}>
              <Eye size={14} color="var(--accent)" /> Export Preview
              {loadingPreview && preview && (
                <span className="muted" style={{ fontSize: 11.5, fontWeight: 500 }}>
                  · Updating...
                </span>
              )}
            </span>
            {preview && (
              <span className={`badge ${audience === 'portfolio_safe' ? 'badge-pass' : 'badge-accent'}`}>
                {preview.suggestedFilename}
              </span>
            )}
          </div>

          <div style={{ flex: 1, background: 'var(--bg-surface-subtle)', padding: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
            {previewError ? (
              <div className="alert alert-warn">{previewError}</div>
            ) : loadingPreview && !preview ? (
              <div className="empty-state">Rendering export preview...</div>
            ) : preview ? (
              <iframe
                title="QAizen PDF Export Preview"
                srcDoc={preview.html}
                sandbox=""
                style={{
                  width: '100%',
                  flex: 1,
                  border: '1px solid var(--border-strong)',
                  borderRadius: 6,
                  background: '#ffffff',
                  boxShadow: 'var(--shadow-md)',
                }}
              />
            ) : null}
          </div>
        </div>
      </div>

      {lightboxIndex !== null && (
        <MediaLightboxModal
          items={lightboxItems}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
