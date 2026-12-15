/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

export const APP_NAME = 'QAizen';
export const APP_VERSION = '0.1.0';
export const TERMS_VERSION = '1.0-mit';
export const COPYRIGHT_NOTICE = '© 2026 Ghostbyte · MIT License';
export const RECYCLE_BIN_RETENTION_DAYS = 30;
export const RECYCLE_BIN_WARNING_DAYS = 5;

export type TestGroupId =
  | 'Frontend-UI'
  | 'Functional'
  | 'Backend'
  | 'API'
  | 'Database'
  | 'Negative-Validation'
  | 'Security'
  | 'Compatibility'
  | 'Usability'
  | 'Accessibility'
  | 'Performance'
  | 'Integration'
  | 'Smoke-Regression'
  | 'Documentation-Review';

export interface TestGroupDef {
  id: TestGroupId;
  label: string;
  shortLabel: string;
  description: string;
  exampleChecks: string;
  typicalEvidence: string;
  defaultSelected: boolean;
}

export const TEST_GROUPS: readonly TestGroupDef[] = [
  {
    id: 'Frontend-UI',
    label: 'Frontend / UI',
    shortLabel: 'Frontend',
    description: 'Buttons, links, forms, menus, layout, responsiveness',
    exampleChecks: 'Buttons respond; field errors show; layout holds on small screens',
    typicalEvidence: 'Screenshots, short recordings',
    defaultSelected: true,
  },
  {
    id: 'Functional',
    label: 'Functional',
    shortLabel: 'Functional',
    description: 'Features working end to end against requirements',
    exampleChecks: 'A user can complete the full request flow',
    typicalEvidence: 'Steps and results',
    defaultSelected: true,
  },
  {
    id: 'Backend',
    label: 'Backend / business logic',
    shortLabel: 'Backend',
    description: 'Rules and processing behind the screen',
    exampleChecks: 'Totals are correct; duplicates are blocked',
    typicalEvidence: 'Logs, before and after data',
    defaultSelected: true,
  },
  {
    id: 'API',
    label: 'API',
    shortLabel: 'API',
    description: 'Endpoints, requests, responses, status codes',
    exampleChecks: 'Correct status code and format; authorization required; errors handled',
    typicalEvidence: 'Request and response samples',
    defaultSelected: true,
  },
  {
    id: 'Database',
    label: 'Database / data',
    shortLabel: 'Database',
    description: 'Data saved, updated, and deleted correctly',
    exampleChecks: 'Saved record matches input; relationships intact',
    typicalEvidence: 'Query results',
    defaultSelected: true,
  },
  {
    id: 'Negative-Validation',
    label: 'Negative and validation',
    shortLabel: 'Negative',
    description: 'Bad, empty, or unexpected input',
    exampleChecks: 'Empty fields, wrong formats, very long text, special characters',
    typicalEvidence: 'Inputs used and responses',
    defaultSelected: true,
  },
  {
    id: 'Security',
    label: 'Security (basic)',
    shortLabel: 'Security',
    description: 'Access control and common weaknesses',
    exampleChecks: 'A Staff user cannot reach Admin pages; logout ends the session',
    typicalEvidence: 'Role-by-role access results',
    defaultSelected: true,
  },
  {
    id: 'Compatibility',
    label: 'Compatibility',
    shortLabel: 'Compat',
    description: 'Browsers, devices, screen sizes',
    exampleChecks: 'Behavior across browsers and phone vs. desktop',
    typicalEvidence: 'Browser and device matrix',
    defaultSelected: false,
  },
  {
    id: 'Usability',
    label: 'Usability / UX',
    shortLabel: 'Usability',
    description: 'Ease and clarity of use',
    exampleChecks: 'Confusing labels, unclear errors, too many steps',
    typicalEvidence: 'Notes and screenshots',
    defaultSelected: false,
  },
  {
    id: 'Accessibility',
    label: 'Accessibility (basic)',
    shortLabel: 'A11y',
    description: 'Use by people with different needs',
    exampleChecks: 'Keyboard navigation, contrast, labels',
    typicalEvidence: 'Checker results',
    defaultSelected: false,
  },
  {
    id: 'Performance',
    label: 'Performance (basic)',
    shortLabel: 'Perf',
    description: 'Speed and load behavior',
    exampleChecks: 'Slow pages or reports, large data sets',
    typicalEvidence: 'Timings',
    defaultSelected: false,
  },
  {
    id: 'Integration',
    label: 'Integration',
    shortLabel: 'Integration',
    description: 'Components and external services together',
    exampleChecks: 'Payment gateway, email, third-party APIs',
    typicalEvidence: 'Flow results',
    defaultSelected: false,
  },
  {
    id: 'Smoke-Regression',
    label: 'Smoke / sanity / regression',
    shortLabel: 'Smoke/Reg',
    description: 'Quick health checks and rechecks after changes',
    exampleChecks: 'Does the build basically work; did a fix break something',
    typicalEvidence: 'Run results',
    defaultSelected: true,
  },
  {
    id: 'Documentation-Review',
    label: 'Documentation review',
    shortLabel: 'Doc Review',
    description: 'Reviewing the specification itself',
    exampleChecks: 'Missing requirements, contradictions, unclear acceptance criteria',
    typicalEvidence: 'Gap log',
    defaultSelected: false,
  },
] as const;

export const DEFAULT_GROUPS_IN_SCOPE: TestGroupId[] = TEST_GROUPS.filter(
  (g) => g.defaultSelected,
).map((g) => g.id);

export interface ProjectPresetDef {
  id: string;
  label: string;
  subtitle: string;
  defaultEnvironment: ProjectEnvironment;
  groups: TestGroupId[];
}

export const PROJECT_PRESETS: readonly ProjectPresetDef[] = [
  {
    id: 'web-app',
    label: 'Web Application QA',
    subtitle: 'Full-stack web apps: UI, functional, API, DB, validation & RBAC security',
    defaultEnvironment: 'Staging',
    groups: [
      'Frontend-UI',
      'Functional',
      'Backend',
      'API',
      'Database',
      'Negative-Validation',
      'Security',
      'Smoke-Regression',
    ],
  },
  {
    id: 'api-backend',
    label: 'API & Backend Service',
    subtitle: 'REST/JSON endpoints, business logic, data integrity, security & integrations',
    defaultEnvironment: 'Staging',
    groups: [
      'API',
      'Backend',
      'Database',
      'Negative-Validation',
      'Security',
      'Integration',
      'Performance',
      'Smoke-Regression',
    ],
  },
  {
    id: 'mobile-responsive',
    label: 'Mobile & Responsive Web',
    subtitle: 'Cross-browser, mobile viewport, UX clarity, accessibility & UI polish',
    defaultEnvironment: 'Deployed',
    groups: [
      'Frontend-UI',
      'Functional',
      'Compatibility',
      'Usability',
      'Accessibility',
      'Negative-Validation',
      'Performance',
    ],
  },
  {
    id: 'capstone-thesis',
    label: 'Capstone / Thesis Evaluation',
    subtitle: 'Academic QA evaluation with documentation review, UI, validation & sign-off',
    defaultEnvironment: 'Local',
    groups: [
      'Frontend-UI',
      'Functional',
      'Negative-Validation',
      'Usability',
      'Compatibility',
      'Security',
      'Documentation-Review',
      'Smoke-Regression',
    ],
  },
  {
    id: 'desktop-app',
    label: 'Desktop Application QA',
    subtitle: 'Windows/desktop workflows, local data integrity, installers, UX & recovery',
    defaultEnvironment: 'Local',
    groups: [
      'Frontend-UI',
      'Functional',
      'Database',
      'Negative-Validation',
      'Security',
      'Compatibility',
      'Usability',
      'Performance',
      'Smoke-Regression',
    ],
  },
  {
    id: 'custom',
    label: 'Custom QA Scope',
    subtitle: 'Pick your own combination from all 14 official test type groups',
    defaultEnvironment: 'Staging',
    groups: [...DEFAULT_GROUPS_IN_SCOPE],
  },
] as const;

export const TEST_GROUP_MAP: Record<TestGroupId, TestGroupDef> = Object.fromEntries(
  TEST_GROUPS.map((g) => [g.id, g]),
) as Record<TestGroupId, TestGroupDef>;

export const BUG_STATUSES = [
  'New',
  'Open',
  'In Progress',
  'Fixed',
  'Ready for Retest',
  'Closed',
  'Reopened',
  'Rejected',
  'Deferred',
  'Duplicate',
] as const;

export type BugStatus = (typeof BUG_STATUSES)[number];

export const BUG_STATUS_TRANSITIONS: Record<BugStatus, BugStatus[]> = {
  New: ['Open', 'In Progress', 'Rejected', 'Deferred', 'Duplicate'],
  Open: ['In Progress', 'Fixed', 'Rejected', 'Deferred', 'Duplicate'],
  'In Progress': ['Fixed', 'Ready for Retest', 'Open', 'Deferred'],
  Fixed: ['Ready for Retest', 'Closed', 'Reopened'],
  'Ready for Retest': ['Closed', 'Reopened'],
  Reopened: ['In Progress', 'Fixed', 'Ready for Retest', 'Deferred'],
  Closed: ['Reopened'],
  Rejected: ['Open'],
  Deferred: ['Open', 'In Progress'],
  Duplicate: ['Open'],
};

export const BUG_SEVERITIES = ['Critical', 'High', 'Medium', 'Low'] as const;
export type BugSeverity = (typeof BUG_SEVERITIES)[number];

export const BUG_SEVERITY_INFO: Record<BugSeverity, { meaning: string; example: string }> = {
  Critical: {
    meaning: 'System unusable, data loss, or security breach',
    example: 'App crashes on login; records deleted unexpectedly',
  },
  High: {
    meaning: 'Major feature broken, no reasonable workaround',
    example: 'Certificate cannot be submitted',
  },
  Medium: {
    meaning: 'Feature partly broken, workaround exists',
    example: 'Filter ignores one option',
  },
  Low: {
    meaning: 'Minor or cosmetic',
    example: 'Typo, misaligned button',
  },
};

export const BUG_PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export type BugPriority = (typeof BUG_PRIORITIES)[number];

export const BUG_PRIORITY_INFO: Record<BugPriority, string> = {
  P1: 'Fix immediately',
  P2: 'Fix in the current cycle',
  P3: 'Fix when possible',
  P4: 'Optional or backlog',
};

export const TEST_CASE_PRIORITIES = ['High', 'Medium', 'Low'] as const;
export type TestCasePriority = (typeof TEST_CASE_PRIORITIES)[number];

export const TEST_CASE_STATUSES = ['Draft', 'Ready', 'Reviewed', 'Deprecated'] as const;
export type TestCaseStatus = (typeof TEST_CASE_STATUSES)[number];

export const RUN_TYPES = ['smoke', 'regression', 'retest', 'full'] as const;
export type RunType = (typeof RUN_TYPES)[number];

export const RUN_TYPE_LABELS: Record<RunType, string> = {
  smoke: 'Smoke',
  regression: 'Regression',
  retest: 'Retest',
  full: 'Full Run',
};

export const TEST_RESULTS = ['not_run', 'pass', 'fail', 'blocked'] as const;
export type TestResultStatus = (typeof TEST_RESULTS)[number];

export const PROJECT_ENVIRONMENTS = ['Deployed', 'Local', 'Staging', 'Production-like'] as const;
export type ProjectEnvironment = (typeof PROJECT_ENVIRONMENTS)[number];

export const PROJECT_STATUSES = ['Active', 'In Progress', 'On Hold', 'Completed', 'Archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ACCESS_STATUSES = ['Pending', 'Received', 'Blocked', 'N/A'] as const;
export type AccessStatus = (typeof ACCESS_STATUSES)[number];

export const CLARITY_FLAGS = ['Clear', 'Needs Clarification', 'Ambiguous'] as const;
export type ClarityFlag = (typeof CLARITY_FLAGS)[number];

export const VISIBILITY_OPTIONS = ['confidential', 'portfolio_safe'] as const;
export type VisibilityFlag = (typeof VISIBILITY_OPTIONS)[number];

export const KAIZEN_IDEA_STATUSES = ['Trying', 'Adopted', 'Dropped'] as const;
export type KaizenIdeaStatus = (typeof KAIZEN_IDEA_STATUSES)[number];

export interface SkillCategoryDef {
  category: string;
  skills: readonly string[];
}

export const SKILL_CATEGORIES: readonly SkillCategoryDef[] = [
  {
    category: 'Testing',
    skills: [
      'Test case design',
      'Exploratory testing',
      'Regression testing',
      'Negative testing',
      'Boundary testing',
      'API testing',
      'UI testing',
      'Compatibility testing',
    ],
  },
  {
    category: 'Defect management',
    skills: ['Bug reporting', 'Severity assessment', 'Retesting', 'Defect tracking'],
  },
  {
    category: 'Analysis',
    skills: [
      'Requirement analysis',
      'Gap analysis',
      'Acceptance criteria review',
      'Traceability',
      'Business logic questions',
    ],
  },
  {
    category: 'Communication',
    skills: [
      'Clear writing',
      'Clarifying with developers',
      'Clarifying with business analysts',
      'Status reporting',
    ],
  },
  {
    category: 'Technical',
    skills: [
      'SQL queries for data checks',
      'Reading API responses',
      'Browser developer tools',
      'Basic scripting',
    ],
  },
  {
    category: 'Process',
    skills: ['Test planning', 'Test execution', 'Release support', 'Documentation'],
  },
] as const;

export const COMMON_QA_TOOLS: readonly string[] = [
  'Browser developer tools',
  'API client',
  'Database client',
  'Screenshot tool',
  'Screen recorder',
  'Accessibility checker',
  'Performance profiler',
  'Issue / test tracker',
  'Documentation tool',
] as const;

export const PORTFOLIO_SAFE_CHECKLIST: readonly string[] = [
  'Does not name the client, company, or project (unless permission is given)',
  'Does not include internal URLs, server names, or system identifiers',
  'Does not include real user data, names, emails, or phone numbers',
  'Does not include credentials, tokens, or keys',
  'Does not reveal unreleased features, business rules, or security weaknesses',
  'Uses metrics and skills in place of system-specific details',
  'Has been reviewed in the export preview below',
  'Is allowed under the company\'s or school\'s policy',
] as const;

export const DOCUMENT_STATUSES = ['Received', 'Partial', 'Missing', 'N/A'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const DEFAULT_TECHNICAL_DOCUMENTS: readonly string[] = [
  'Software Requirements Specification (SRS)',
  'Technical Design Document (TDD)',
  'System Architecture / ERD Diagrams',
  'Functional Requirements / User Stories',
  'Acceptance Criteria',
  'API Specification / Endpoints List',
  'UI Mockups / Wireframes',
] as const;

export const MILESTONE_STATUSES = ['Upcoming', 'In Progress', 'Done', 'At Risk'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const LESSON_CATEGORIES = [
  'Testing Technique',
  'Requirements & Scope',
  'Communication',
  'Environment & Setup',
  'Defect Management',
  'Process & Kaizen',
] as const;
export type LessonCategory = (typeof LESSON_CATEGORIES)[number];

export const APP_THEMES = ['paper', 'dark'] as const;
export type AppTheme = (typeof APP_THEMES)[number];

export const GROQ_SUGGESTED_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (Recommended)' },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Fastest)' },
  { id: 'qwen/qwen3-32b', label: 'Qwen 3 32B' },
] as const;

export const AI_FEATURES = [
  'requirement_clarity',
  'generate_test_cases',
  'suggest_more_cases',
  'notes_to_bug',
  'duplicate_bug_check',
  'report_summary',
  'weekly_summary',
  'resume_bullets',
  'intake_readiness',
] as const;
export type AiFeatureId = (typeof AI_FEATURES)[number];

export interface AiFeatureMeta {
  id: AiFeatureId;
  stage: string;
  label: string;
  description: string;
}

export const AI_FEATURE_LIST: readonly AiFeatureMeta[] = [
  {
    id: 'requirement_clarity',
    stage: 'Requirements',
    label: 'Requirement Clarity Check',
    description: 'Identify ambiguities, missing edge cases, and questions to ask stakeholders.',
  },
  {
    id: 'generate_test_cases',
    stage: 'Test Cases',
    label: 'Generate Draft Test Cases',
    description: 'Draft positive, negative, and boundary test cases from a requirement.',
  },
  {
    id: 'suggest_more_cases',
    stage: 'Test Cases',
    label: 'Suggest Missed Scenarios',
    description: 'Review existing cases in a module and suggest uncovered edge cases.',
  },
  {
    id: 'notes_to_bug',
    stage: 'Bugs',
    label: 'Rough Notes → Bug Draft',
    description: 'Turn quick test notes into a structured bug report with suggested severity.',
  },
  {
    id: 'duplicate_bug_check',
    stage: 'Bugs',
    label: 'Duplicate Bug Check',
    description: 'Compare a bug description against existing bugs to spot duplicates.',
  },
  {
    id: 'report_summary',
    stage: 'Reports',
    label: 'Executive Report Summary',
    description: 'Draft a concise summary of run results, defect trends, and key risks.',
  },
  {
    id: 'weekly_summary',
    stage: 'Daily Log',
    label: 'Weekly Learnings Recap',
    description: 'Synthesize daily log entries into a concise weekly summary.',
  },
  {
    id: 'resume_bullets',
    stage: 'Portfolio',
    label: 'Resume Bullet Drafts',
    description: 'Turn portfolio-safe achievements and metrics into crisp resume bullets.',
  },
  {
    id: 'intake_readiness',
    stage: 'Intake',
    label: 'Intake Readiness Analysis',
    description: 'Review intake questionnaire answers, missing docs, and blockers.',
  },
] as const;



