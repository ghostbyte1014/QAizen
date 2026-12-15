/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import type {
  AccessStatus,
  AiFeatureId,
  AppTheme,
  BugPriority,
  BugSeverity,
  BugStatus,
  ClarityFlag,
  DocumentStatus,
  KaizenIdeaStatus,
  LessonCategory,
  MilestoneStatus,
  ProjectEnvironment,
  ProjectStatus,
  RunType,
  TestCasePriority,
  TestCaseStatus,
  TestGroupId,
  TestResultStatus,
  VisibilityFlag,
} from './constants';
import type { RoleCapabilities, RolePreset } from './roles';

export type { RoleCapabilities, RolePreset };

export type MediaPreviewVariant = 'thumb' | 'large' | 'full';

export interface UserProfileAddress {
  countryCode: string;
  country: string;
  regionCode: string;
  region: string;
  provinceCode: string;
  province: string;
  cityCode: string;
  city: string;
  barangayCode: string;
  barangay: string;
  postalCode: string;
  street: string;
}

export interface AddressCountryOption {
  code: string;
  name: string;
  dialCode: string;
  isPhilippines: boolean;
}

export interface AddressOption {
  code: string;
  name: string;
}

export interface AddressCityOption extends AddressOption {
  zipCode?: string;
}

export interface AddressProvinceLookupResult {
  items: AddressOption[];
  autoSelectedSingle: boolean;
}

export interface AddressPostalLookupInput {
  countryCode: string;
  countryName: string;
  regionName?: string;
  provinceCode?: string;
  provinceName: string;
  cityName: string;
  cityZipCode?: string;
  barangayName?: string;
}

export interface AddressPostalResolution {
  postalCodes: string[];
  autoSelected: string;
  source: string;
}

export interface UserProfile {
  profileId: string;
  firstName: string;
  middleName: string;
  lastName: string;
  displayName: string;
  email: string;
  contactCountryCode: string;
  contactDialCode: string;
  contactLocalNumber: string;
  contactNumber: string;
  address: UserProfileAddress;
  formattedAddress: string;
  roleKey: string;
  roleTitle: string;
  capabilities: RoleCapabilities;
  roleAuthorizedAt: string | null;
  roleAuthorizedBy: 'default' | 'system_maintenance' | 'cloud_admin';
  organization: string;
  defaultSupervisorName: string;
  profileCompleted: boolean;
  profileCompletedAt: string | null;
  externalAuthProvider: string | null;
  externalUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveUserProfileInput {
  firstName: string;
  middleName?: string;
  lastName: string;
  email: string;
  contactCountryCode?: string;
  contactDialCode?: string;
  contactLocalNumber?: string;
  contactNumber: string;
  address: {
    countryCode?: string;
    country: string;
    regionCode?: string;
    region?: string;
    provinceCode?: string;
    province: string;
    cityCode?: string;
    city: string;
    barangayCode?: string;
    barangay?: string;
    postalCode: string;
    street?: string;
  };
  organization?: string;
  defaultSupervisorName?: string;
}

export interface RoleAuthorizationResult {
  ok: boolean;
  message: string;
  state: AppState;
}

export interface DeviceIdentity {
  deviceId: string;
  deviceFingerprintHash: string;
  deviceName: string;
  osPlatform: string;
  registeredAt: string;
}

export type VaultStateCode = 'uninitialized' | 'unlocked' | 'locked' | 'recovery_required';

export interface VaultStatus {
  enabled: boolean;
  status: VaultStateCode;
  cipher: 'aes-256-gcm';
  storageMode: 'os_dpapi' | 'aes256_local' | 'none';
  keyFingerprintSha256: string | null;
  createdAt: string | null;
  recoveryKeyDownloadedAt: string | null;
  rotatedAt: string | null;
}

export interface VaultActivationResult {
  recoveryKey: string;
  status: VaultStatus;
  migratedFiles: number;
}

export interface AppCapabilities {
  localEncryption: boolean;
  pdfPasswordProtection: boolean;
  cloudSync: boolean;
  inAppSharing: boolean;
}

export interface AuthStatus {
  supported: boolean;
  windowsHelloAvailable: boolean;
  availabilityLabel: string;
  requireWindowsAuth: boolean;
  autoLockMinutes: number;
  isLocked: boolean;
  lastUnlockedAt: string | null;
}

export interface AuthVerifyResult {
  verified: boolean;
  method: 'windows_hello' | 'windows_password' | 'touch_id' | 'unavailable';
  code:
    | 'verified'
    | 'canceled'
    | 'retries_exhausted'
    | 'invalid_credentials'
    | 'unavailable'
    | 'error';
  message: string;
}

export interface AiKeyInfo {
  hasKey: boolean;
  keyHashSha256: string | null;
  maskedHint: string | null;
  storageMode: 'os_dpapi' | 'aes256_local' | 'none';
  savedAt: string | null;
}

export interface ProjectAiConsentState {
  enabled: boolean;
  consentedAt: string | null;
}

export interface AiSettingsState {
  keyInfo: AiKeyInfo;
  model: string;
  projectConsent: Record<string, ProjectAiConsentState>;
}

export interface AppState {
  appName: string;
  appVersion: string;
  termsVersion: string;
  termsAcceptedVersion: string | null;
  termsAcceptedAt: string | null;
  termsNeedsAcceptance: boolean;
  profileNeedsSetup: boolean;
  activeProjectId: string | null;
  theme: AppTheme;
  dataDir: string;
  projectsDir: string;
  auth: AuthStatus;
  ai: AiSettingsState;
  profile: UserProfile;
  device: DeviceIdentity;
  vault: VaultStatus;
  capabilities: AppCapabilities;
}

export interface ProjectSummary {
  id: string;
  slug: string;
  title: string;
  purpose: string;
  environment: ProjectEnvironment;
  url: string;
  buildVersion: string;
  startDate: string;
  endDate: string;
  targetDate: string;
  status: ProjectStatus;
  groupsInScope: TestGroupId[];
  folderPath: string;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModuleRecord {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RoleRecord {
  id: string;
  name: string;
  testAccountStatus: AccessStatus;
  notes: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccessItemRecord {
  id: string;
  roleId: string | null;
  description: string;
  status: AccessStatus;
  notes: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RequirementRecord {
  id: string; // REQ-001
  moduleId: string | null;
  title: string;
  description: string;
  acceptanceCriteria: string;
  clarityFlag: ClarityFlag;
  openQuestions: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestCaseRecord {
  id: string; // TC-001
  title: string;
  requirementId: string | null;
  moduleId: string | null;
  roleId: string | null;
  testGroup: TestGroupId;
  preconditions: string;
  steps: string;
  expectedResult: string;
  priority: TestCasePriority;
  status: TestCaseStatus;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestRunRecord {
  id: string; // RUN-001
  title: string;
  buildVersion: string;
  runDate: string;
  endDate: string;
  runType: RunType;
  notes: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TestResultRecord {
  id: string;
  runId: string;
  testCaseId: string;
  result: TestResultStatus;
  actualNote: string;
  executedAt: string | null;
  updatedAt: string;
}

export interface BugRecord {
  id: string; // BUG-001
  title: string;
  testCaseId: string | null;
  testRunId: string | null;
  requirementId: string | null;
  moduleId: string | null;
  testGroup: TestGroupId | null;
  environmentBuild: string;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  severity: BugSeverity;
  priority: BugPriority;
  status: BugStatus;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type EvidenceLinkType =
  | 'project'
  | 'test_case'
  | 'test_run'
  | 'test_result'
  | 'bug'
  | 'requirement'
  | 'log_entry'
  | 'achievement';

export interface EvidenceRecord {
  id: string;
  linkedType: EvidenceLinkType;
  linkedId: string;
  originalName: string;
  storedRelPath: string;
  mimeType: string;
  sizeBytes: number;
  description: string;
  portfolioSafe: boolean;
  deletedAt: string | null;
  createdAt: string;
}

export type DeletableEntityType =
  | 'module'
  | 'role'
  | 'access_item'
  | 'requirement'
  | 'test_case'
  | 'test_run'
  | 'bug'
  | 'daily_log'
  | 'achievement'
  | 'kaizen_idea'
  | 'document_item'
  | 'milestone'
  | 'lesson_learned';

export interface IntakeDeliverables {
  functionalTesting: boolean;
  negativeTesting: boolean;
  uiUxTesting: boolean;
  testCasesAndResults: boolean;
  formalBugReports: boolean;
  signedEvaluation: boolean;
  retestingRequired: boolean;
}

export interface IntakeRecord {
  projectId: string;
  systemReadiness: string;
  integrationsSummary: string;
  reportsDashboardsSummary: string;
  deliverables: IntakeDeliverables;
  supportedBrowsersDevices: string;
  nonFunctionalScope: string;
  knownBugsOrSkipped: string;
  buildDeliveryProcess: string;
  exitCriteria: string;
  developerContactSla: string;
  defenseOrSubmissionDate: string;
  scopeAgreementNotes: string;
  updatedAt: string;
}

export interface DocumentItemRecord {
  id: string;
  name: string;
  status: DocumentStatus;
  notes: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MilestoneRecord {
  id: string;
  name: string;
  targetDate: string;
  status: MilestoneStatus;
  notes: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LessonLearnedRecord {
  id: string;
  lessonDate: string;
  category: LessonCategory;
  title: string;
  whatHappened: string;
  takeaway: string;
  actionToStandardize: string;
  visibility: VisibilityFlag;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveIntakeInput {
  systemReadiness?: string;
  integrationsSummary?: string;
  reportsDashboardsSummary?: string;
  deliverables?: Partial<IntakeDeliverables>;
  supportedBrowsersDevices?: string;
  nonFunctionalScope?: string;
  knownBugsOrSkipped?: string;
  buildDeliveryProcess?: string;
  exitCriteria?: string;
  developerContactSla?: string;
  defenseOrSubmissionDate?: string;
  scopeAgreementNotes?: string;
}

export interface SaveDocumentItemInput {
  id?: string;
  name: string;
  status?: DocumentStatus;
  notes?: string;
}

export interface SaveMilestoneInput {
  id?: string;
  name: string;
  targetDate?: string;
  status?: MilestoneStatus;
  notes?: string;
}

export interface SaveLessonLearnedInput {
  id?: string;
  lessonDate?: string;
  category?: LessonCategory;
  title: string;
  whatHappened?: string;
  takeaway?: string;
  actionToStandardize?: string;
  visibility?: VisibilityFlag;
}

export interface WorkCompletedRow {
  testGroup: TestGroupId;
  whatIDid: string;
  output: string;
}

export interface DailyMetricsSummary {
  requirementsReviewed: number;
  testCasesWritten: number;
  testCasesExecuted: number;
  passed: number;
  failed: number;
  blocked: number;
  bugsCritical: number;
  bugsHigh: number;
  bugsMedium: number;
  bugsLow: number;
  retestsCompleted: number;
  evidenceAdded: number;
}

export type AchievementScope = 'daily' | 'project';

export interface DailyLogRecord {
  id: string;
  logDate: string; // YYYY-MM-DD
  projectId: string | null;
  projectLabel: string;
  buildVersion: string;
  hours: number;
  visibility: VisibilityFlag;
  summary: string;
  workCompleted: WorkCompletedRow[];
  learnings: string;
  todaysKaizenAction: string;
  todaysKaizenWhy: string;
  questionsGaps: string;
  skills: string[];
  tools: string[];
  planTomorrow: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AchievementRecord {
  id: string;
  scope: AchievementScope;
  projectId: string | null;
  projectLabel: string;
  logEntryId: string | null;
  achievementDate: string;
  title: string;
  situation: string;
  task: string;
  action: string;
  result: string;
  metricsNote: string;
  visibility: VisibilityFlag;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectStatsSnapshot {
  projectId: string;
  projectTitle: string;
  status: ProjectStatus;
  buildVersion: string;
  modulesCount: number;
  requirementsCount: number;
  testCasesCount: number;
  testRunsCount: number;
  executedCount: number;
  passedCount: number;
  failedCount: number;
  bugsCount: number;
  bugsClosedCount: number;
  groupsTested: TestGroupId[];
}

export interface MyKaizenWorkspaceData {
  dailyLogs: DailyLogRecord[];
  achievements: AchievementRecord[];
  kaizenIdeas: KaizenIdeaRecord[];
  weeklyReviews: WeeklyReviewRecord[];
  evidence: EvidenceRecord[];
  projectStats: ProjectStatsSnapshot[];
  crossProjectTotals: {
    totalProjects: number;
    completedProjects: number;
    totalTestCases: number;
    totalExecuted: number;
    totalBugs: number;
    totalBugsClosed: number;
    totalReqGaps: number;
  };
}

export interface KaizenIdeaRecord {
  id: string;
  ideaDate: string;
  idea: string;
  reason: string;
  status: KaizenIdeaStatus;
  resultNote: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WeeklyReviewRecord {
  id: string;
  weekStart: string;
  weekEnd: string;
  visibility: VisibilityFlag;
  highlights: string;
  whatWentWrong: string;
  doDifferently: string;
  nextWeekChange: string;
  feedbackReceived: string;
  nextWeekGoals: string;
  createdAt: string;
  updatedAt: string;
}

export interface DailyAutoDraftResult {
  logDate: string;
  projectId: string | null;
  projectLabel: string;
  buildVersion: string;
  source: 'offline' | 'ai';
  hasActivity: boolean;
  activityCounts: {
    projectsTouched: number;
    requirementsTouched: number;
    testCasesWritten: number;
    testCasesExecuted: number;
    passed: number;
    failed: number;
    blocked: number;
    bugsReported: number;
    retestsCompleted: number;
    lessonsAdded: number;
  };
  summary: string;
  workCompleted: WorkCompletedRow[];
  learnings: string;
  todaysKaizenAction: string;
  todaysKaizenWhy: string;
  questionsGaps: string;
  skills: string[];
  tools: string[];
  planTomorrow: string;
  suggestedAchievement: {
    title: string;
    situation: string;
    task: string;
    action: string;
    result: string;
    metricsNote: string;
  } | null;
  redactionsApplied?: number;
  model?: string;
}

export interface SaveDailyLogInput {
  id?: string;
  logDate: string;
  projectId?: string | null;
  projectLabel?: string;
  buildVersion?: string;
  hours?: number;
  visibility?: VisibilityFlag;
  summary?: string;
  workCompleted?: WorkCompletedRow[];
  learnings?: string;
  todaysKaizenAction?: string;
  todaysKaizenWhy?: string;
  questionsGaps?: string;
  skills?: string[];
  tools?: string[];
  planTomorrow?: string;
}

export interface SaveAchievementInput {
  id?: string;
  scope?: AchievementScope;
  projectId?: string | null;
  projectLabel?: string;
  logEntryId?: string | null;
  achievementDate: string;
  title: string;
  situation?: string;
  task?: string;
  action?: string;
  result?: string;
  metricsNote?: string;
  visibility?: VisibilityFlag;
}

export interface SaveKaizenIdeaInput {
  id?: string;
  ideaDate?: string;
  idea: string;
  reason?: string;
  status?: KaizenIdeaStatus;
  resultNote?: string;
}

export interface SaveWeeklyReviewInput {
  id?: string;
  weekStart: string;
  weekEnd: string;
  visibility?: VisibilityFlag;
  highlights?: string;
  whatWentWrong?: string;
  doDifferently?: string;
  nextWeekChange?: string;
  feedbackReceived?: string;
  nextWeekGoals?: string;
}

export type ExportAudience = 'internal' | 'portfolio_safe';
export type ExportDetailLevel = 'summary' | 'full';
export type ExportEvidenceMode = 'include' | 'thumbnails' | 'exclude';
export type DailyReportLayout = 'compact' | 'compact_2' | 'expanded';

export interface DailyExportOptions {
  logDate: string;
  projectId?: string | null;
  authorName: string;
  audience: ExportAudience;
  layout?: DailyReportLayout;
  evidenceMode: ExportEvidenceMode;
  includeMedia?: boolean;
  selectedEvidenceIds?: string[];
  pdfPassword?: string;
  includePlanTomorrow: boolean;
  includeFooterCredit: boolean;
  includeSignOff?: boolean;
  internName?: string;
  supervisorName?: string;
  maskTerms: string[];
  genericProjectLabel?: string;
}

export interface DateRangeExportOptions {
  startDate: string;
  endDate: string;
  projectId?: string | null;
  includeUnloggedActivity: boolean;
  includeAchievements: boolean;
  achievementId?: string | null;
  authorName: string;
  audience: ExportAudience;
  evidenceMode?: ExportEvidenceMode;
  includeMedia?: boolean;
  selectedEvidenceIds?: string[];
  pdfPassword?: string;
  includeFooterCredit: boolean;
  includeSignOff?: boolean;
  internName?: string;
  supervisorName?: string;
  maskTerms: string[];
  genericProjectLabel?: string;
}

export interface RangeDayBreakdown {
  logDate: string;
  savedLogs: DailyLogRecord[];
  autoDraft: DailyAutoDraftResult | null;
  metrics: DailyMetricsSummary;
}

export interface ProjectExportOptions {
  authorName: string;
  audience: ExportAudience;
  detailLevel: ExportDetailLevel;
  evidenceMode: ExportEvidenceMode;
  includeMedia?: boolean;
  selectedEvidenceIds?: string[];
  pdfPassword?: string;
  buildFilter?: string;
  includeSections: {
    executiveSummary: boolean;
    scopeAndAccess: boolean;
    requirements: boolean;
    coverageMatrix: boolean;
    testCases: boolean;
    testRuns: boolean;
    bugs: boolean;
    retestResults: boolean;
    lessonsAndKaizen: boolean;
    signOff: boolean;
  };
  includeFooterCredit: boolean;
  internName?: string;
  supervisorName?: string;
  maskTerms: string[];
  genericProjectLabel?: string;
}

export interface ExportPreviewResult {
  suggestedFilename: string;
  html: string;
  excludedConfidentialCount: number;
  redactionsApplied: number;
}

export interface ExportSaveResult {
  savedPath: string;
  fileName: string;
  canceled?: boolean;
}

// Phase 6: AI Drafting & Masking Types
export interface AiDraftTestCase {
  title: string;
  testGroup: TestGroupId;
  preconditions: string;
  steps: string;
  expectedResult: string;
  priority: TestCasePriority;
}

export interface AiDraftBug {
  title: string;
  stepsToReproduce: string;
  expectedResult: string;
  actualResult: string;
  severity: BugSeverity;
  priority: BugPriority;
}

export interface AiPreviewPayload {
  feature: AiFeatureId;
  rawText: string;
  maskedText: string;
  redactionsApplied: number;
}

export interface AiRunRequest {
  projectId: string;
  feature: AiFeatureId;
  inputText: string;
  maskSensitive: boolean;
  maskTerms: string[];
  contextLabel?: string;
}

export interface AiRunResponse {
  feature: AiFeatureId;
  model: string;
  summary: string;
  bullets: string[];
  questions?: string[];
  draftTestCases?: AiDraftTestCase[];
  draftBug?: AiDraftBug;
  similarBugs?: { id: string; title: string; reason: string }[];
  redactionsApplied: number;
}

export interface AiConnectionTestResult {
  ok: boolean;
  message: string;
  model?: string;
}

// Phase 7: Backup & Restore
export interface BackupResult {
  backupPath: string;
  fileCount: number;
  canceled?: boolean;
}

export interface RestoreResult {
  project?: ProjectSummary;
  canceled?: boolean;
}

export interface TrashItem {
  entityType: DeletableEntityType;
  id: string;
  title: string;
  subtitle: string;
  deletedAt: string;
  expiresAt: string;
  daysRemaining: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export type RecycleBinScope = 'project' | 'mykaizen' | 'project_record';
export type MyKaizenDeletableType = 'daily_log' | 'achievement' | 'kaizen_idea';

export interface RecycleBinItem {
  scope: RecycleBinScope;
  id: string;
  entityType: DeletableEntityType | 'project';
  projectId: string | null;
  projectTitle: string | null;
  title: string;
  subtitle: string;
  deletedAt: string;
  expiresAt: string;
  daysRemaining: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export interface RecycleBinOverview {
  retentionDays: number;
  warningDays: number;
  items: RecycleBinItem[];
  totalCount: number;
  expiredCount: number;
  expiringSoonCount: number;
}

export interface DeleteImpact {
  entityType: DeletableEntityType;
  id: string;
  title: string;
  warnings: string[];
}

export interface ProjectWorkspaceData {
  project: ProjectSummary;
  modules: ModuleRecord[];
  roles: RoleRecord[];
  accessItems: AccessItemRecord[];
  requirements: RequirementRecord[];
  testCases: TestCaseRecord[];
  testRuns: TestRunRecord[];
  testResults: TestResultRecord[];
  bugs: BugRecord[];
  evidence: EvidenceRecord[];
  dailyLogs: DailyLogRecord[];
  achievements: AchievementRecord[];
  kaizenIdeas: KaizenIdeaRecord[];
  weeklyReviews: WeeklyReviewRecord[];
  intake: IntakeRecord;
  documents: DocumentItemRecord[];
  milestones: MilestoneRecord[];
  lessonsLearned: LessonLearnedRecord[];
  trash: TrashItem[];
}

// Create / Update Inputs
export interface CreateProjectInput {
  title: string;
  purpose?: string;
  environment?: ProjectEnvironment;
  url?: string;
  buildVersion?: string;
  startDate?: string;
  endDate?: string;
  targetDate?: string;
  status?: ProjectStatus;
  groupsInScope?: TestGroupId[];
}

export interface UpdateProjectInput {
  id: string;
  title?: string;
  purpose?: string;
  environment?: ProjectEnvironment;
  url?: string;
  buildVersion?: string;
  startDate?: string;
  endDate?: string;
  targetDate?: string;
  status?: ProjectStatus;
  groupsInScope?: TestGroupId[];
}

export type CloneProjectMode = 'failed_blocked_only' | 'all_active';

export interface CloneProjectForNewVersionInput {
  sourceProjectId: string;
  title: string;
  buildVersion?: string;
  environment?: ProjectEnvironment;
  url?: string;
  startDate?: string;
  endDate?: string;
  mode: CloneProjectMode;
  carryOverUnclosedBugs: boolean;
  archiveSourceProject: boolean;
}

export interface CloneProjectResult {
  project: ProjectSummary;
  summary: {
    modulesCloned: number;
    rolesCloned: number;
    requirementsCloned: number;
    testCasesCloned: number;
    passedSummarizedCount: number;
    bugsCarriedOver: number;
    sourceArchived: boolean;
  };
}

export interface CreateModuleInput {
  name: string;
  description?: string;
}

export interface UpdateModuleInput {
  id: string;
  name?: string;
  description?: string;
}

export interface CreateRoleInput {
  name: string;
  testAccountStatus?: AccessStatus;
  notes?: string;
}

export interface UpdateRoleInput {
  id: string;
  name?: string;
  testAccountStatus?: AccessStatus;
  notes?: string;
}

export interface UpdateAccessItemInput {
  id: string;
  description?: string;
  status?: AccessStatus;
  notes?: string;
}

export interface CreateAccessItemInput {
  roleId?: string | null;
  description: string;
  status?: AccessStatus;
  notes?: string;
}

export interface CreateRequirementInput {
  title: string;
  moduleId?: string | null;
  description?: string;
  acceptanceCriteria?: string;
  clarityFlag?: ClarityFlag;
  openQuestions?: string;
}

export interface UpdateRequirementInput {
  id: string;
  title?: string;
  moduleId?: string | null;
  description?: string;
  acceptanceCriteria?: string;
  clarityFlag?: ClarityFlag;
  openQuestions?: string;
}

export interface CreateTestCaseInput {
  title: string;
  requirementId?: string | null;
  moduleId?: string | null;
  roleId?: string | null;
  testGroup: TestGroupId;
  preconditions?: string;
  steps?: string;
  expectedResult?: string;
  priority?: TestCasePriority;
  status?: TestCaseStatus;
}

export interface UpdateTestCaseInput {
  id: string;
  title?: string;
  requirementId?: string | null;
  moduleId?: string | null;
  roleId?: string | null;
  testGroup?: TestGroupId;
  preconditions?: string;
  steps?: string;
  expectedResult?: string;
  priority?: TestCasePriority;
  status?: TestCaseStatus;
}

export interface CreateTestRunInput {
  title?: string;
  buildVersion: string;
  runDate: string;
  endDate?: string;
  runType: RunType;
  notes?: string;
  testCaseIds: string[];
}

export interface UpdateTestRunInput {
  id: string;
  title?: string;
  buildVersion?: string;
  runDate?: string;
  endDate?: string;
  runType?: RunType;
  notes?: string;
}

export interface SetTestResultInput {
  runId: string;
  testCaseId: string;
  result: TestResultStatus;
  actualNote?: string;
}

export interface CreateBugInput {
  title: string;
  testCaseId?: string | null;
  testRunId?: string | null;
  requirementId?: string | null;
  moduleId?: string | null;
  testGroup?: TestGroupId | null;
  environmentBuild?: string;
  stepsToReproduce?: string;
  expectedResult?: string;
  actualResult?: string;
  severity?: BugSeverity;
  priority?: BugPriority;
  status?: BugStatus;
}

export interface UpdateBugInput {
  id: string;
  title?: string;
  testCaseId?: string | null;
  testRunId?: string | null;
  requirementId?: string | null;
  moduleId?: string | null;
  testGroup?: TestGroupId | null;
  environmentBuild?: string;
  stepsToReproduce?: string;
  expectedResult?: string;
  actualResult?: string;
  severity?: BugSeverity;
  priority?: BugPriority;
  status?: BugStatus;
}

export interface EvidencePreviewResult {
  mimeType: string;
  dataUrl: string | null;
  fileName: string;
  sizeBytes: number;
}

export type MenuActionId =
  | 'new-project'
  | 'seed-sample'
  | 'go-home'
  | 'backup-project'
  | 'restore-project'
  | 'open-projects-folder'
  | 'export-daily-pdf'
  | 'export-project-pdf'
  | 'quick-jump'
  | 'new-item'
  | 'nav:dashboard'
  | 'nav:intake'
  | 'nav:setup'
  | 'nav:requirements'
  | 'nav:test-cases'
  | 'nav:test-runs'
  | 'nav:bugs'
  | 'nav:reports'
  | 'nav:retest'
  | 'nav:lessons'
  | 'nav:daily-log'
  | 'nav:achievements'
  | 'nav:kaizen'
  | 'nav:trash'
  | 'nav:tutorial'
  | 'sidebar:pdca'
  | 'sidebar:type'
  | 'sidebar:module'
  | 'toggle-theme'
  | 'open-ai'
  | 'settings:security'
  | 'settings:profile'
  | 'settings:ai'
  | 'settings:backup'
  | 'settings:about'
  | 'settings:terms'
  | 'settings:privacy'
  | 'settings:notices'
  | 'show-shortcuts';

export interface QaizenAPI {
  app: {
    getState: () => Promise<AppState>;
    acceptTerms: () => Promise<AppState>;
    setActiveProject: (projectId: string | null) => Promise<AppState>;
    setTheme: (theme: AppTheme) => Promise<AppState>;
    openProjectsFolder: () => Promise<void>;
    openProjectFolder: (projectId: string) => Promise<void>;
    openExternalUrl: (url: string) => Promise<void>;
    onMenuAction: (listener: (action: MenuActionId) => void) => () => void;
    quit: () => Promise<void>;
  };
  auth: {
    getStatus: () => Promise<AuthStatus>;
    unlock: () => Promise<{ result: AuthVerifyResult; state: AppState }>;
    lock: () => Promise<AppState>;
    setConfig: (patch: {
      requireWindowsAuth?: boolean;
      autoLockMinutes?: number;
    }) => Promise<{ updated: boolean; result?: AuthVerifyResult; state: AppState }>;
    onLocked: (listener: (state: AppState) => void) => () => void;
  };
  projects: {
    list: () => Promise<ProjectSummary[]>;
    create: (input: CreateProjectInput) => Promise<ProjectSummary>;
    update: (input: UpdateProjectInput) => Promise<ProjectSummary>;
    archive: (projectId: string) => Promise<ProjectSummary>;
    unarchive: (projectId: string) => Promise<ProjectSummary>;
    delete: (projectId: string) => Promise<void>;
    restore: (projectId: string) => Promise<ProjectSummary>;
    purge: (projectId: string) => Promise<void>;
    cloneForNewVersion: (input: CloneProjectForNewVersionInput) => Promise<CloneProjectResult>;
    seedSample: () => Promise<ProjectSummary>;
    loadWorkspace: (projectId: string) => Promise<ProjectWorkspaceData>;
  };
  modules: {
    create: (projectId: string, input: CreateModuleInput) => Promise<ModuleRecord>;
    update: (projectId: string, input: UpdateModuleInput) => Promise<ModuleRecord>;
  };
  roles: {
    create: (projectId: string, input: CreateRoleInput) => Promise<{ role: RoleRecord; accessItem: AccessItemRecord }>;
    update: (projectId: string, input: UpdateRoleInput) => Promise<RoleRecord>;
  };
  accessItems: {
    create: (projectId: string, input: CreateAccessItemInput) => Promise<AccessItemRecord>;
    update: (projectId: string, input: UpdateAccessItemInput) => Promise<AccessItemRecord>;
  };
  requirements: {
    create: (projectId: string, input: CreateRequirementInput) => Promise<RequirementRecord>;
    update: (projectId: string, input: UpdateRequirementInput) => Promise<RequirementRecord>;
  };
  testCases: {
    create: (projectId: string, input: CreateTestCaseInput) => Promise<TestCaseRecord>;
    update: (projectId: string, input: UpdateTestCaseInput) => Promise<TestCaseRecord>;
    duplicate: (projectId: string, testCaseId: string) => Promise<TestCaseRecord>;
  };
  testRuns: {
    create: (projectId: string, input: CreateTestRunInput) => Promise<TestRunRecord>;
    update: (projectId: string, input: UpdateTestRunInput) => Promise<TestRunRecord>;
    addCases: (projectId: string, runId: string, testCaseIds: string[]) => Promise<void>;
    setResult: (projectId: string, input: SetTestResultInput) => Promise<TestResultRecord>;
  };
  bugs: {
    create: (projectId: string, input: CreateBugInput) => Promise<BugRecord>;
    update: (projectId: string, input: UpdateBugInput) => Promise<BugRecord>;
    duplicate: (projectId: string, bugId: string) => Promise<BugRecord>;
  };
  evidence: {
    pickAndAttach: (
      projectId: string,
      linkedType: EvidenceLinkType,
      linkedId: string,
      description?: string,
      portfolioSafe?: boolean,
    ) => Promise<EvidenceRecord[]>;
    updateMeta: (
      projectId: string,
      evidenceId: string,
      patch: { description?: string; portfolioSafe?: boolean },
    ) => Promise<EvidenceRecord>;
    remove: (projectId: string, evidenceId: string) => Promise<void>;
    openFile: (projectId: string, evidenceId: string) => Promise<void>;
    getPreview: (
      projectId: string,
      evidenceId: string,
      variant?: MediaPreviewVariant,
    ) => Promise<EvidencePreviewResult>;
  };
  trash: {
    getDeleteImpact: (
      projectId: string,
      entityType: DeletableEntityType,
      id: string,
    ) => Promise<DeleteImpact>;
    softDelete: (projectId: string, entityType: DeletableEntityType, id: string) => Promise<void>;
    restore: (projectId: string, entityType: DeletableEntityType, id: string) => Promise<void>;
    purge: (projectId: string, entityType: DeletableEntityType, id: string) => Promise<void>;
    getOverview: () => Promise<RecycleBinOverview>;
    restoreMyKaizen: (entityType: MyKaizenDeletableType, id: string) => Promise<void>;
    purgeMyKaizen: (entityType: MyKaizenDeletableType, id: string) => Promise<void>;
    purgeExpired: () => Promise<{ purgedCount: number }>;
  };
  dailyLogs: {
    save: (projectId: string, input: SaveDailyLogInput) => Promise<DailyLogRecord>;
    getMetrics: (projectId: string, logDate: string) => Promise<DailyMetricsSummary>;
  };
  achievements: {
    save: (projectId: string, input: SaveAchievementInput) => Promise<AchievementRecord>;
  };
  kaizenIdeas: {
    save: (projectId: string, input: SaveKaizenIdeaInput) => Promise<KaizenIdeaRecord>;
  };
  weeklyReviews: {
    save: (projectId: string, input: SaveWeeklyReviewInput) => Promise<WeeklyReviewRecord>;
  };
  myKaizen: {
    load: () => Promise<MyKaizenWorkspaceData>;
    saveDailyLog: (input: SaveDailyLogInput) => Promise<DailyLogRecord>;
    deleteDailyLog: (id: string) => Promise<void>;
    getMetrics: (logDate: string, projectId?: string | null) => Promise<DailyMetricsSummary>;
    saveAchievement: (input: SaveAchievementInput) => Promise<AchievementRecord>;
    deleteAchievement: (id: string) => Promise<void>;
    saveKaizenIdea: (input: SaveKaizenIdeaInput) => Promise<KaizenIdeaRecord>;
    deleteKaizenIdea: (id: string) => Promise<void>;
    saveWeeklyReview: (input: SaveWeeklyReviewInput) => Promise<WeeklyReviewRecord>;
    pickAndAttachEvidence: (
      linkedId: string,
      description?: string,
      portfolioSafe?: boolean,
      linkedType?: 'log_entry' | 'achievement',
    ) => Promise<EvidenceRecord[]>;
    updateEvidenceMeta: (
      evidenceId: string,
      patch: { description?: string; portfolioSafe?: boolean },
    ) => Promise<EvidenceRecord>;
    removeEvidence: (evidenceId: string) => Promise<void>;
    openEvidenceFile: (evidenceId: string) => Promise<void>;
    getEvidencePreview: (
      evidenceId: string,
      variant?: MediaPreviewVariant,
    ) => Promise<EvidencePreviewResult>;
    previewDailyPdf: (options: DailyExportOptions) => Promise<ExportPreviewResult>;
    saveDailyPdf: (
      options: DailyExportOptions,
      chooseLocation?: boolean,
    ) => Promise<ExportSaveResult>;
    previewRangePdf: (options: DateRangeExportOptions) => Promise<ExportPreviewResult>;
    saveRangePdf: (
      options: DateRangeExportOptions,
      chooseLocation?: boolean,
    ) => Promise<ExportSaveResult>;
    generateDailyDraftOffline: (
      logDate: string,
      projectId?: string | null,
    ) => Promise<DailyAutoDraftResult>;
    summarizeDailyWithAi: (input: {
      logDate: string;
      projectId?: string | null;
      maskSensitive?: boolean;
      maskTerms?: string[];
    }) => Promise<DailyAutoDraftResult>;
    syncProjectAchievement: (projectId: string) => Promise<AchievementRecord>;
  };
  intake: {
    save: (projectId: string, input: SaveIntakeInput) => Promise<IntakeRecord>;
    saveDocument: (projectId: string, input: SaveDocumentItemInput) => Promise<DocumentItemRecord>;
    saveMilestone: (projectId: string, input: SaveMilestoneInput) => Promise<MilestoneRecord>;
  };
  lessons: {
    save: (projectId: string, input: SaveLessonLearnedInput) => Promise<LessonLearnedRecord>;
  };
  exports: {
    previewDaily: (projectId: string, options: DailyExportOptions) => Promise<ExportPreviewResult>;
    saveDailyPdf: (
      projectId: string,
      options: DailyExportOptions,
      chooseLocation?: boolean,
    ) => Promise<ExportSaveResult>;
    previewProject: (projectId: string, options: ProjectExportOptions) => Promise<ExportPreviewResult>;
    saveProjectPdf: (
      projectId: string,
      options: ProjectExportOptions,
      chooseLocation?: boolean,
    ) => Promise<ExportSaveResult>;
    openExportFile: (filePath: string) => Promise<void>;
  };
  ai: {
    saveApiKey: (rawApiKey: string) => Promise<AppState>;
    deleteApiKey: () => Promise<AppState>;
    setModel: (model: string) => Promise<AppState>;
    setProjectEnabled: (projectId: string, enabled: boolean, consented: boolean) => Promise<AppState>;
    testConnection: () => Promise<AiConnectionTestResult>;
    previewMaskedInput: (inputText: string, maskSensitive: boolean, maskTerms: string[]) => Promise<AiPreviewPayload>;
    runFeature: (request: AiRunRequest) => Promise<AiRunResponse>;
  };
  backup: {
    exportProject: (projectId: string) => Promise<BackupResult>;
    restoreProject: (recoveryKey?: string) => Promise<RestoreResult>;
  };
  profile: {
    get: () => Promise<UserProfile>;
    save: (input: SaveUserProfileInput) => Promise<AppState>;
    applyRoleKey: (maintenanceRoleKey: string) => Promise<RoleAuthorizationResult>;
    getDevice: () => Promise<DeviceIdentity>;
    getRoles: () => Promise<RolePreset[]>;
  };
  address: {
    getCountries: () => Promise<AddressCountryOption[]>;
    getPhRegions: () => Promise<AddressOption[]>;
    getStatesOrProvinces: (
      countryCode: string,
      countryName: string,
      regionCode?: string,
    ) => Promise<AddressProvinceLookupResult>;
    getCities: (params: {
      countryCode: string;
      countryName: string;
      regionCode?: string;
      provinceCode?: string;
      provinceName: string;
    }) => Promise<AddressCityOption[]>;
    getPhBarangays: (cityCode: string) => Promise<AddressOption[]>;
    resolvePostalCodes: (input: AddressPostalLookupInput) => Promise<AddressPostalResolution>;
  };
  vault: {
    getStatus: () => Promise<VaultStatus>;
    prepareKey: () => Promise<{ recoveryKey: string; keyFingerprintSha256: string }>;
    downloadRecoveryKeyFile: (recoveryKey: string, keyFingerprintSha256: string) => Promise<{ savedPath: string; canceled?: boolean }>;
    activateEncryption: (recoveryKey: string) => Promise<{ state: AppState; migratedFiles: number }>;
    unlockWithRecoveryKey: (recoveryKey: string) => Promise<{ ok: boolean; message: string; state: AppState }>;
    verifyRecoveryKey: (recoveryKey: string) => Promise<{ matches: boolean; message: string }>;
    exportCurrentRecoveryKey: () => Promise<{ savedPath: string; canceled?: boolean; message?: string }>;
    rotateKey: (newRecoveryKey: string) => Promise<{ state: AppState; rotatedFiles: number }>;
  };
}
