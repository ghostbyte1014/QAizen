/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

export interface RoleCapabilities {
  canAuthorQa: boolean;
  canReviewSignOff: boolean;
  canViewReports: boolean;
  canManageWorkspace: boolean;
}

export interface RolePreset {
  key: string;
  title: string;
  description: string;
  capabilities: RoleCapabilities;
}

export const DEFAULT_USER_ROLE_KEY = 'quality_assurance';
export const DEFAULT_USER_ROLE_TITLE = 'Quality Assurance';

/**
 * Dynamic role catalog shared between offline QAizen profiles and future cloud workspaces (e.g., Supabase).
 * Every installed copy defaults to "Quality Assurance"; changing roles requires a signed Developer /
 * System Maintenance Role Authorization Key (verified via Ed25519 public key in the main process).
 */
export const DEFAULT_ROLE_PRESETS: readonly RolePreset[] = [
  {
    key: 'quality_assurance',
    title: 'Quality Assurance',
    description:
      'Default role: plans tests, executes test runs, reports defects, writes accomplishment reports, and exports PDFs.',
    capabilities: {
      canAuthorQa: true,
      canReviewSignOff: false,
      canViewReports: true,
      canManageWorkspace: true,
    },
  },
  {
    key: 'qa_specialist',
    title: 'QA Specialist',
    description: 'Owns end-to-end test design, execution, regression, and formal QA project reports.',
    capabilities: {
      canAuthorQa: true,
      canReviewSignOff: false,
      canViewReports: true,
      canManageWorkspace: true,
    },
  },
  {
    key: 'qa_lead',
    title: 'QA Lead',
    description: 'Coordinates test coverage, reviews defects, and signs off on release readiness.',
    capabilities: {
      canAuthorQa: true,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: true,
    },
  },
  {
    key: 'qa_manager',
    title: 'QA Manager',
    description: 'Reviews team QA reports, metrics, release gates, and supervisor sign-offs.',
    capabilities: {
      canAuthorQa: true,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: true,
    },
  },
  {
    key: 'developer',
    title: 'Software Developer',
    description: 'Inspects reported bugs, reproduction steps, screenshots, and retest feedback.',
    capabilities: {
      canAuthorQa: false,
      canReviewSignOff: false,
      canViewReports: true,
      canManageWorkspace: false,
    },
  },
  {
    key: 'devops',
    title: 'DevOps Engineer',
    description: 'Monitors staging builds, deployment readiness, smoke runs, and release health.',
    capabilities: {
      canAuthorQa: false,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: false,
    },
  },
  {
    key: 'business_analyst',
    title: 'Business Analyst',
    description: 'Reviews requirements traceability, open clarification questions, and UAT reports.',
    capabilities: {
      canAuthorQa: false,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: false,
    },
  },
  {
    key: 'product_owner',
    title: 'Product Owner',
    description: 'Evaluates feature readiness, open defect impact, and acceptance sign-offs.',
    capabilities: {
      canAuthorQa: false,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: false,
    },
  },
  {
    key: 'reviewer',
    title: 'Supervisor / Reviewer',
    description: 'Read-only stakeholder or supervisor reviewing shared QA reports and accomplishments.',
    capabilities: {
      canAuthorQa: false,
      canReviewSignOff: true,
      canViewReports: true,
      canManageWorkspace: false,
    },
  },
];

export const DEFAULT_ROLE_MAP: Readonly<Record<string, RolePreset>> = Object.fromEntries(
  DEFAULT_ROLE_PRESETS.map((r) => [r.key, r]),
);

export function resolveRoleCapabilities(
  roleKey: string,
  override?: Partial<RoleCapabilities>,
): RoleCapabilities {
  const base = DEFAULT_ROLE_MAP[roleKey]?.capabilities ?? DEFAULT_ROLE_MAP[DEFAULT_USER_ROLE_KEY].capabilities;
  return {
    canAuthorQa: override?.canAuthorQa ?? base.canAuthorQa,
    canReviewSignOff: override?.canReviewSignOff ?? base.canReviewSignOff,
    canViewReports: override?.canViewReports ?? base.canViewReports,
    canManageWorkspace: override?.canManageWorkspace ?? base.canManageWorkspace,
  };
}
