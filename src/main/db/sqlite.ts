/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import { writeFileAtomicSync, type DataVault } from '../security/dataVault';

let sqlJsPromise: Promise<SqlJsStatic> | null = null;

function resolveWasmPath(): string {
  const candidates = [
    path.join(__dirname, 'sql-wasm.wasm'),
    path.join(process.cwd(), 'dist-electron', 'main', 'sql-wasm.wasm'),
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[candidates.length - 1];
}

export async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlJsPromise) {
    const wasmPath = resolveWasmPath();
    sqlJsPromise = initSqlJs({
      locateFile: () => wasmPath,
    });
  }
  return sqlJsPromise;
}

export type SqlParam = string | number | null | Uint8Array;

export class SqliteDatabase {
  private db: Database;
  private filePath: string;
  private readonly vault?: DataVault;
  private inTransaction = false;
  private deferDepth = 0;
  private dirty = false;

  private constructor(db: Database, filePath: string, vault?: DataVault) {
    this.db = db;
    this.filePath = filePath;
    this.vault = vault;
  }

  static async open(
    filePath: string,
    vault?: DataVault,
    overrideKey?: Buffer,
  ): Promise<SqliteDatabase> {
    const SQL = await getSqlJs();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    let db: Database;
    if (fs.existsSync(filePath)) {
      const buffer = vault
        ? vault.readFileDecrypted(filePath, overrideKey)
        : fs.readFileSync(filePath);
      db = new SQL.Database(new Uint8Array(buffer));
    } else {
      db = new SQL.Database();
    }
    const instance = new SqliteDatabase(db, filePath, vault);
    instance.exec('PRAGMA foreign_keys = ON;');
    return instance;
  }

  exec(sql: string): void {
    this.db.exec(sql);
  }

  run(sql: string, params: SqlParam[] = []): void {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
    } finally {
      stmt.free();
    }
    this.dirty = true;
    if (!this.inTransaction && this.deferDepth === 0) {
      this.save();
    }
  }

  get<T extends Record<string, unknown>>(sql: string, params: SqlParam[] = []): T | undefined {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      if (!stmt.step()) {
        return undefined;
      }
      return stmt.getAsObject() as T;
    } finally {
      stmt.free();
    }
  }

  all<T extends Record<string, unknown>>(sql: string, params: SqlParam[] = []): T[] {
    const stmt = this.db.prepare(sql);
    const rows: T[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
    } finally {
      stmt.free();
    }
    return rows;
  }

  transaction<T>(fn: () => T): T {
    if (this.inTransaction) {
      return fn();
    }
    this.inTransaction = true;
    this.db.exec('BEGIN TRANSACTION;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      this.inTransaction = false;
      this.dirty = true;
      if (this.deferDepth === 0) {
        this.save();
      }
      return result;
    } catch (err) {
      this.inTransaction = false;
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback error if transaction already aborted
      }
      throw err;
    }
  }

  /**
   * Coalesces multi-step async write routines (such as sample seeding) into a single disk flush.
   */
  async deferSaves<T>(fn: () => Promise<T>): Promise<T> {
    this.deferDepth++;
    try {
      return await fn();
    } finally {
      this.deferDepth = Math.max(0, this.deferDepth - 1);
      if (this.deferDepth === 0 && this.dirty) {
        this.save();
      }
    }
  }

  save(): void {
    const data = Buffer.from(this.db.export());
    if (this.vault) {
      this.vault.writeFileEncryptedAtomic(this.filePath, data);
    } else {
      writeFileAtomicSync(this.filePath, data);
    }
    this.dirty = false;
  }

  close(): void {
    this.db.close();
  }
}
