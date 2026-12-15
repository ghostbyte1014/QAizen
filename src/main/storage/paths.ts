/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import path from 'node:path';

export interface ProjectFolders {
  root: string;
  dbPath: string;
  notesDir: string;
  evidenceDir: string;
  exportsDailyDir: string;
  exportsProjectDir: string;
}

export function ensureDataLayout(dataDir: string): {
  dataDir: string;
  projectsDir: string;
  appStatePath: string;
  registryPath: string;
} {
  const projectsDir = path.join(dataDir, 'projects');
  fs.mkdirSync(projectsDir, { recursive: true });
  return {
    dataDir,
    projectsDir,
    appStatePath: path.join(dataDir, 'app-state.json'),
    registryPath: path.join(dataDir, 'registry.json'),
  };
}

export function ensureProjectFolders(projectsDir: string, slug: string): ProjectFolders {
  const root = path.join(projectsDir, slug);
  const notesDir = path.join(root, 'notes');
  const evidenceDir = path.join(root, 'evidence');
  const exportsDailyDir = path.join(root, 'exports', 'daily');
  const exportsProjectDir = path.join(root, 'exports', 'project');

  fs.mkdirSync(notesDir, { recursive: true });
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.mkdirSync(exportsDailyDir, { recursive: true });
  fs.mkdirSync(exportsProjectDir, { recursive: true });

  return {
    root,
    dbPath: path.join(root, 'project.db'),
    notesDir,
    evidenceDir,
    exportsDailyDir,
    exportsProjectDir,
  };
}

export function slugifyName(input: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'qa-project';
}

export function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, '_');
  return base.slice(0, 96) || 'evidence_file';
}

export function detectMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.pdf': 'application/pdf',
    '.json': 'application/json',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.log': 'text/plain',
    '.har': 'application/json',
  };
  return map[ext] ?? 'application/octet-stream';
}
