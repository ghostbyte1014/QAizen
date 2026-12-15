/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import type { SqliteDatabase } from './sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const KAIZEN_MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'global_mykaizen_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS daily_logs (
        id TEXT PRIMARY KEY,
        log_date TEXT NOT NULL,
        project_id TEXT,
        project_label TEXT NOT NULL DEFAULT '',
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
        scope TEXT NOT NULL DEFAULT 'daily',
        project_id TEXT,
        project_label TEXT NOT NULL DEFAULT '',
        log_entry_id TEXT,
        achievement_date TEXT NOT NULL,
        title TEXT NOT NULL,
        situation TEXT NOT NULL DEFAULT '',
        task TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL DEFAULT '',
        result TEXT NOT NULL DEFAULT '',
        metrics_note TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'portfolio_safe',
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

      CREATE INDEX IF NOT EXISTS idx_global_logs_date ON daily_logs(log_date);
      CREATE INDEX IF NOT EXISTS idx_global_ach_date ON achievements(achievement_date);
      CREATE INDEX IF NOT EXISTS idx_global_ach_scope ON achievements(scope);
      CREATE INDEX IF NOT EXISTS idx_global_ideas_status ON kaizen_ideas(status);
      CREATE INDEX IF NOT EXISTS idx_global_ev_link ON evidence(linked_type, linked_id);
    `,
  },
  {
    version: 2,
    name: 'kaizen_performance_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_global_logs_project_date ON daily_logs(project_id, log_date);
      CREATE INDEX IF NOT EXISTS idx_global_ach_project ON achievements(project_id);
    `,
  },
];

export function runKaizenMigrations(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.all<{ version: number }>('SELECT version FROM schema_migrations');
  const appliedSet = new Set(appliedRows.map((r) => Number(r.version)));
  const pending = KAIZEN_MIGRATIONS.filter((m) => !appliedSet.has(m.version));
  if (pending.length === 0) return;

  db.transaction(() => {
    for (const m of pending) {
      db.exec(m.sql);
      db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [
        m.version,
        m.name,
        new Date().toISOString(),
      ]);
    }
  });
}
