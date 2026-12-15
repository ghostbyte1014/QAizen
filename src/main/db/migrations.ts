/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import type { SqliteDatabase } from './sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_phase1_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS project_meta (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        purpose TEXT NOT NULL DEFAULT '',
        environment TEXT NOT NULL DEFAULT 'Deployed',
        url TEXT NOT NULL DEFAULT '',
        build_version TEXT NOT NULL DEFAULT '',
        target_date TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Active',
        groups_in_scope TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS id_counters (
        entity_type TEXT PRIMARY KEY,
        last_seq INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS modules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS roles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        test_account_status TEXT NOT NULL DEFAULT 'Pending',
        notes TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS access_items (
        id TEXT PRIMARY KEY,
        role_id TEXT,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        notes TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS requirements (
        id TEXT PRIMARY KEY,
        module_id TEXT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        acceptance_criteria TEXT NOT NULL DEFAULT '',
        clarity_flag TEXT NOT NULL DEFAULT 'Clear',
        open_questions TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS test_cases (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        requirement_id TEXT,
        module_id TEXT,
        role_id TEXT,
        test_group TEXT NOT NULL,
        preconditions TEXT NOT NULL DEFAULT '',
        steps TEXT NOT NULL DEFAULT '',
        expected_result TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'Medium',
        status TEXT NOT NULL DEFAULT 'Draft',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE SET NULL,
        FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL,
        FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS test_runs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        build_version TEXT NOT NULL DEFAULT '',
        run_date TEXT NOT NULL,
        run_type TEXT NOT NULL DEFAULT 'full',
        notes TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS test_results (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL,
        test_case_id TEXT NOT NULL,
        result TEXT NOT NULL DEFAULT 'not_run',
        actual_note TEXT NOT NULL DEFAULT '',
        executed_at TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE(run_id, test_case_id),
        FOREIGN KEY (run_id) REFERENCES test_runs(id) ON DELETE CASCADE,
        FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS bugs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        test_case_id TEXT,
        test_run_id TEXT,
        requirement_id TEXT,
        module_id TEXT,
        test_group TEXT,
        environment_build TEXT NOT NULL DEFAULT '',
        steps_to_reproduce TEXT NOT NULL DEFAULT '',
        expected_result TEXT NOT NULL DEFAULT '',
        actual_result TEXT NOT NULL DEFAULT '',
        severity TEXT NOT NULL DEFAULT 'Medium',
        priority TEXT NOT NULL DEFAULT 'P2',
        status TEXT NOT NULL DEFAULT 'New',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (test_case_id) REFERENCES test_cases(id) ON DELETE SET NULL,
        FOREIGN KEY (test_run_id) REFERENCES test_runs(id) ON DELETE SET NULL,
        FOREIGN KEY (requirement_id) REFERENCES requirements(id) ON DELETE SET NULL,
        FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS evidence (
        id TEXT PRIMARY KEY,
        linked_type TEXT NOT NULL,
        linked_id TEXT NOT NULL,
        original_name TEXT NOT NULL,
        stored_rel_path TEXT NOT NULL,
        mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        description TEXT NOT NULL DEFAULT '',
        portfolio_safe INTEGER NOT NULL DEFAULT 0,
        deleted_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_test_cases_group ON test_cases(test_group);
      CREATE INDEX IF NOT EXISTS idx_test_cases_module ON test_cases(module_id);
      CREATE INDEX IF NOT EXISTS idx_test_results_run ON test_results(run_id);
      CREATE INDEX IF NOT EXISTS idx_bugs_status ON bugs(status);
      CREATE INDEX IF NOT EXISTS idx_bugs_module ON bugs(module_id);
      CREATE INDEX IF NOT EXISTS idx_evidence_link ON evidence(linked_type, linked_id);
    `,
  },
  {
    version: 2,
    name: 'phase2_daily_logs_achievements_kaizen',
    sql: `
      CREATE TABLE IF NOT EXISTS daily_logs (
        id TEXT PRIMARY KEY,
        log_date TEXT NOT NULL,
        build_version TEXT NOT NULL DEFAULT '',
        hours REAL NOT NULL DEFAULT 8,
        visibility TEXT NOT NULL DEFAULT 'confidential',
        summary TEXT NOT NULL DEFAULT '',
        work_completed_json TEXT NOT NULL DEFAULT '[]',
        learnings TEXT NOT NULL DEFAULT '',
        todays_kaizen_action TEXT NOT NULL DEFAULT '',
        todays_kaizen_why TEXT NOT NULL DEFAULT '',
        questions_gaps TEXT NOT NULL DEFAULT '',
        skills_json TEXT NOT NULL DEFAULT '[]',
        tools_json TEXT NOT NULL DEFAULT '[]',
        plan_tomorrow TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS achievements (
        id TEXT PRIMARY KEY,
        log_entry_id TEXT,
        achievement_date TEXT NOT NULL,
        title TEXT NOT NULL,
        situation TEXT NOT NULL DEFAULT '',
        task TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL DEFAULT '',
        result TEXT NOT NULL DEFAULT '',
        metrics_note TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'confidential',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (log_entry_id) REFERENCES daily_logs(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS kaizen_ideas (
        id TEXT PRIMARY KEY,
        idea_date TEXT NOT NULL,
        idea TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Trying',
        result_note TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS weekly_reviews (
        id TEXT PRIMARY KEY,
        week_start TEXT NOT NULL,
        week_end TEXT NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'confidential',
        highlights TEXT NOT NULL DEFAULT '',
        what_went_wrong TEXT NOT NULL DEFAULT '',
        do_differently TEXT NOT NULL DEFAULT '',
        next_week_change TEXT NOT NULL DEFAULT '',
        feedback_received TEXT NOT NULL DEFAULT '',
        next_week_goals TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_daily_logs_date ON daily_logs(log_date);
      CREATE INDEX IF NOT EXISTS idx_achievements_date ON achievements(achievement_date);
      CREATE INDEX IF NOT EXISTS idx_kaizen_status ON kaizen_ideas(status);
    `,
  },
  {
    version: 3,
    name: 'phase4_intake_documents_milestones_lessons',
    sql: `
      CREATE TABLE IF NOT EXISTS project_intake (
        project_id TEXT PRIMARY KEY,
        system_readiness TEXT NOT NULL DEFAULT '',
        integrations_summary TEXT NOT NULL DEFAULT '',
        reports_dashboards_summary TEXT NOT NULL DEFAULT '',
        deliverables_json TEXT NOT NULL DEFAULT '{}',
        supported_browsers_devices TEXT NOT NULL DEFAULT '',
        non_functional_scope TEXT NOT NULL DEFAULT '',
        known_bugs_or_skipped TEXT NOT NULL DEFAULT '',
        build_delivery_process TEXT NOT NULL DEFAULT '',
        exit_criteria TEXT NOT NULL DEFAULT '',
        developer_contact_sla TEXT NOT NULL DEFAULT '',
        defense_or_submission_date TEXT NOT NULL DEFAULT '',
        scope_agreement_notes TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS document_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Missing',
        notes TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS milestones (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        target_date TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Upcoming',
        notes TEXT NOT NULL DEFAULT '',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS lessons_learned (
        id TEXT PRIMARY KEY,
        lesson_date TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Testing Technique',
        title TEXT NOT NULL,
        what_happened TEXT NOT NULL DEFAULT '',
        takeaway TEXT NOT NULL DEFAULT '',
        action_to_standardize TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'portfolio_safe',
        deleted_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_milestones_date ON milestones(target_date);
      CREATE INDEX IF NOT EXISTS idx_lessons_date ON lessons_learned(lesson_date);
    `,
  },
  {
    version: 4,
    name: 'testing_start_and_end_dates',
    sql: `
      ALTER TABLE project_meta ADD COLUMN start_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE project_meta ADD COLUMN end_date TEXT NOT NULL DEFAULT '';
      ALTER TABLE test_runs ADD COLUMN end_date TEXT NOT NULL DEFAULT '';
      UPDATE project_meta SET end_date = target_date WHERE end_date = '' AND target_date != '';
    `,
  },
  {
    version: 5,
    name: 'performance_date_and_fk_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_requirements_created ON requirements(created_at);
      CREATE INDEX IF NOT EXISTS idx_requirements_updated ON requirements(updated_at);
      CREATE INDEX IF NOT EXISTS idx_test_cases_created ON test_cases(created_at);
      CREATE INDEX IF NOT EXISTS idx_test_runs_date ON test_runs(run_date);
      CREATE INDEX IF NOT EXISTS idx_test_results_case ON test_results(test_case_id);
      CREATE INDEX IF NOT EXISTS idx_test_results_executed ON test_results(executed_at);
      CREATE INDEX IF NOT EXISTS idx_bugs_run ON bugs(test_run_id);
      CREATE INDEX IF NOT EXISTS idx_bugs_created ON bugs(created_at);
      CREATE INDEX IF NOT EXISTS idx_bugs_updated ON bugs(updated_at);
      CREATE INDEX IF NOT EXISTS idx_evidence_created ON evidence(created_at);
    `,
  },
];

export function runMigrations(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.all<{ version: number }>('SELECT version FROM schema_migrations');
  const appliedSet = new Set(appliedRows.map((r) => Number(r.version)));

  const pending = MIGRATIONS.filter((m) => !appliedSet.has(m.version));
  if (pending.length === 0) {
    return;
  }

  db.transaction(() => {
    for (const migration of pending) {
      db.exec(migration.sql);
      db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [
        migration.version,
        migration.name,
        new Date().toISOString(),
      ]);
    }
  });
}
