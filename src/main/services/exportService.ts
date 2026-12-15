/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import fs from 'node:fs';
import path from 'node:path';
import { APP_NAME, RUN_TYPE_LABELS, TEST_GROUP_MAP } from '@shared/constants';
import type {
  DailyExportOptions,
  DailyMetricsSummary,
  DateRangeExportOptions,
  EvidenceRecord,
  ExportEvidenceMode,
  ExportPreviewResult,
  MediaPreviewVariant,
  MyKaizenWorkspaceData,
  ProjectExportOptions,
  ProjectWorkspaceData,
  RangeDayBreakdown,
  WorkCompletedRow,
} from '@shared/types';
import type { DataVault } from '../security/dataVault';
import { loadCachedImageDataUrl } from '../storage/mediaCache';
import { sanitizeFilename } from '../storage/paths';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function nl2br(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, '<br/>');
}

function condenseText(text: string, maxSentences: number, maxChars: number): string {
  const normalized = text
    .replace(/\r?\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return '';

  // Split cleanly on sentence endings while preserving abbreviations/numbers reasonably
  const sentences = normalized
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let selected = sentences.slice(0, maxSentences).join(' ');
  if (!selected) selected = normalized;

  if (selected.length <= maxChars) {
    return selected;
  }

  const sliced = selected.slice(0, Math.max(20, maxChars - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced).replace(
    /[,;:\-\s]+$/,
    '',
  );
  return `${trimmed}…`;
}

function summarizeWorkRowsByGroup(
  rows: WorkCompletedRow[],
  clean: (s: string) => string,
  opts: { maxRows: number; maxDescChars: number; maxOutChars: number },
): Array<{ groupLabel: string; whatIDid: string; output: string }> {
  const byGroup = new Map<string, { groupLabel: string; actions: string[]; outputs: string[] }>();

  for (const row of rows) {
    const groupLabel = TEST_GROUP_MAP[row.testGroup]?.label ?? row.testGroup;
    const entry = byGroup.get(row.testGroup) ?? { groupLabel, actions: [], outputs: [] };
    const desc = clean(row.whatIDid).trim();
    const out = clean(row.output).trim();
    if (desc) entry.actions.push(desc);
    if (out) entry.outputs.push(out);
    byGroup.set(row.testGroup, entry);
  }

  const grouped = Array.from(byGroup.values()).map((g) => ({
    groupLabel: g.groupLabel,
    whatIDid: condenseText(g.actions.join('; '), 2, opts.maxDescChars),
    output: condenseText(g.outputs.join('; '), 2, opts.maxOutChars),
  }));

  if (grouped.length <= opts.maxRows) {
    return grouped;
  }

  const kept = grouped.slice(0, opts.maxRows);
  const overflow = grouped.slice(opts.maxRows);
  kept.push({
    groupLabel: `Other Areas (${overflow.length})`,
    whatIDid: condenseText(
      `Additional QA work across ${overflow.map((o) => o.groupLabel).join(', ')}.`,
      1,
      opts.maxDescChars,
    ),
    output: `${overflow.length} group(s) summarized`,
  });
  return kept;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface Sanitizer {
  clean(input: string): string;
  getRedactionCount(): number;
}

export function createSanitizer(enabled: boolean, maskTerms: string[]): Sanitizer {
  let redactions = 0;
  const terms = maskTerms
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .sort((a, b) => b.length - a.length);

  return {
    clean(input: string): string {
      if (!enabled || !input) return input;
      let out = input;

      const replaceCounted = (regex: RegExp, token: string) => {
        out = out.replace(regex, () => {
          redactions++;
          return token;
        });
      };

      // Credentials / tokens
      replaceCounted(/\b(Bearer\s+[A-Za-z0-9._~+/-]+=*|(?:sk|gsk|ghp|pk|api)[_-][A-Za-z0-9]{12,})\b/gi, '[credential removed]');
      // Emails
      replaceCounted(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email removed]');
      // URLs
      replaceCounted(/\bhttps?:\/\/[^\s<>")]+/gi, '[url removed]');
      // IPv4 addresses
      replaceCounted(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '[host removed]');
      // Custom terms (client / company / project identifiers)
      for (const term of terms) {
        replaceCounted(new RegExp(escapeRegex(term), 'gi'), '[redacted]');
      }

      return out;
    },
    getRedactionCount(): number {
      return redactions;
    },
  };
}

function loadEvidenceThumbDataUrl(
  folderPath: string,
  item: EvidenceRecord,
  variant: MediaPreviewVariant = 'thumb',
  vault?: DataVault,
): string | null {
  if (!item.mimeType.startsWith('image/') || item.sizeBytes > 12 * 1024 * 1024) {
    return null;
  }
  const absPath = path.resolve(folderPath, item.storedRelPath);
  if (!absPath.startsWith(path.resolve(folderPath)) || !fs.existsSync(absPath)) {
    return null;
  }
  return loadCachedImageDataUrl(absPath, item.mimeType, variant, vault);
}

/**
 * Enforces the hard confidentiality rule:
 * - Portfolio-safe exports ALWAYS exclude 100% of attached media/screenshots (business & contract safety).
 * - Internal exports include media only when opted-in (includeMedia !== false && evidenceMode !== 'exclude'),
 *   filtered to selectedEvidenceIds when specified.
 */
function selectInternalMedia(
  allItems: EvidenceRecord[],
  opts: {
    isPortfolio: boolean;
    includeMedia?: boolean;
    evidenceMode?: ExportEvidenceMode;
    selectedEvidenceIds?: string[];
  },
): { items: EvidenceRecord[]; excludedCount: number } {
  if (opts.isPortfolio) {
    return { items: [], excludedCount: allItems.length };
  }
  const enabled =
    opts.includeMedia !== undefined
      ? opts.includeMedia && opts.evidenceMode !== 'exclude'
      : opts.evidenceMode !== 'exclude';
  if (!enabled) {
    return { items: [], excludedCount: 0 };
  }
  if (Array.isArray(opts.selectedEvidenceIds)) {
    const allowed = new Set(opts.selectedEvidenceIds);
    return { items: allItems.filter((ev) => allowed.has(ev.id)), excludedCount: 0 };
  }
  return { items: allItems, excludedCount: 0 };
}

function renderInternalMediaSection(params: {
  items: EvidenceRecord[];
  folderPath: string;
  evidenceMode: ExportEvidenceMode;
  clean: (s: string) => string;
  vault?: DataVault;
  heading?: string;
  compactStrip?: boolean;
  labelByItem?: (ev: EvidenceRecord) => string;
}): string {
  if (params.items.length === 0 || params.evidenceMode === 'exclude') return '';
  const isLarge = !params.compactStrip && params.evidenceMode === 'include';
  const variant: MediaPreviewVariant = isLarge ? 'large' : 'thumb';
  const gridClass = params.compactStrip
    ? 'evidence-row evidence-row-compact'
    : isLarge
      ? 'evidence-row evidence-row-large'
      : 'evidence-row';

  return `
      <div class="section-block">
        <h2>${escapeHtml(params.heading ?? `Attached Media & Screenshots (${params.items.length})`)}</h2>
        <div class="${gridClass}">
          ${params.items
            .map((ev) => {
              const thumb = loadEvidenceThumbDataUrl(params.folderPath, ev, variant, params.vault);
              const badge = params.labelByItem ? params.labelByItem(ev) : '';
              return `
                <div class="evidence-item">
                  ${thumb ? `<img src="${thumb}" alt="${escapeHtml(ev.originalName)}" />` : `<div class="evidence-file-box">${escapeHtml(ev.mimeType.split('/')[1]?.toUpperCase() || 'FILE')}</div>`}
                  ${badge ? `<div style="margin-bottom:2px;"><span class="pill pill-accent">${escapeHtml(badge)}</span></div>` : ''}
                  <div style="font-weight:600; word-break:break-word;">${escapeHtml(params.clean(ev.originalName))}</div>
                  ${ev.description ? `<div style="color:#57534a;">${escapeHtml(params.clean(ev.description))}</div>` : ''}
                </div>`;
            })
            .join('')}
        </div>
      </div>`;
}

const QAIZEN_INLINE_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="38" height="38" style="flex-shrink:0;">
  <defs>
    <linearGradient id="qpdf-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1E2547"/><stop offset="1" stop-color="#0E1127"/></linearGradient>
    <linearGradient id="qpdf-amber" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFC25A"/><stop offset="1" stop-color="#F08A24"/></linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#qpdf-bg)"/>
  <g transform="rotate(59.6 256 256)" fill="none" stroke-linecap="round">
    <circle cx="256" cy="256" r="136" stroke="#F4E9D3" stroke-width="34" stroke-dasharray="140 689.4"/>
    <circle cx="256" cy="256" r="136" stroke="#F4E9D3" stroke-width="34" stroke-dasharray="140 689.4" stroke-dashoffset="-207.4" opacity=".92"/>
    <circle cx="256" cy="256" r="136" stroke="#F4E9D3" stroke-width="34" stroke-dasharray="140 689.4" stroke-dashoffset="-414.7" opacity=".92"/>
    <circle cx="256" cy="256" r="136" stroke="url(#qpdf-amber)" stroke-width="34" stroke-dasharray="140 689.4" stroke-dashoffset="-622.1"/>
  </g>
  <polyline points="196,262 238,304 318,212" fill="none" stroke="#F4E9D3" stroke-width="36" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function renderOptionalSignOffHtml(opts: {
  enabled?: boolean;
  internName?: string;
  supervisorName?: string;
  fallbackAuthor?: string;
  compact?: boolean;
}): string {
  if (!opts.enabled) return '';
  const intern = (opts.internName ?? '').trim() || (opts.fallbackAuthor ?? '').trim();
  const supervisor = (opts.supervisorName ?? '').trim();
  const topGap = opts.compact ? '20px' : '26px';
  return `
      <div class="section-block signoff-section">
        <h2 style="text-align:center;">Sign-Off &amp; Acknowledgment</h2>
        <div class="signoff-grid" style="margin-top:${topGap};">
          <div class="signoff-col">
            <div style="font-size:10pt;font-weight:700;color:#1a1916;line-height:1.25;min-height:16px;margin-bottom:3px;text-align:center;">${intern ? escapeHtml(intern) : '&nbsp;'}</div>
            <div class="sig-line" style="margin-top:0;padding-top:4px;font-size:9pt;text-align:center;">Intern / QA Tester · Signature &amp; Date</div>
          </div>
          <div class="signoff-col">
            <div style="font-size:10pt;font-weight:700;color:#1a1916;line-height:1.25;min-height:16px;margin-bottom:3px;text-align:center;">${supervisor ? escapeHtml(supervisor) : '&nbsp;'}</div>
            <div class="sig-line" style="margin-top:0;padding-top:4px;font-size:9pt;text-align:center;">Supervisor / Reviewer · Signature &amp; Date</div>
          </div>
        </div>
      </div>`;
}

const SHARED_PDF_STYLES = `
  @page {
    size: A4;
    margin: 16mm 15mm 18mm 15mm;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: 'Segoe UI Variable', 'Segoe UI', Arial, sans-serif;
    font-size: 10.5pt;
    line-height: 1.48;
    color: #1c1b18;
    background: #ffffff;
  }
  .doc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    padding-bottom: 12px;
    border-bottom: 2.5px solid #243f8f;
    margin-bottom: 16px;
  }
  .doc-kicker {
    font-size: 8.5pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #bf3b2b;
    margin-bottom: 3px;
  }
  h1 {
    margin: 0 0 4px;
    font-size: 18pt;
    color: #1a1916;
    letter-spacing: -0.02em;
  }
  h2 {
    margin: 18px 0 8px;
    font-size: 12.5pt;
    color: #243f8f;
    border-bottom: 1px solid #e3e0d6;
    padding-bottom: 4px;
    page-break-after: avoid;
  }
  h3 {
    margin: 12px 0 5px;
    font-size: 11pt;
    color: #1a1916;
    page-break-after: avoid;
  }
  p { margin: 0 0 8px; }
  .meta-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    background: #f8f7f3;
    border: 1px solid #e3e0d6;
    border-radius: 6px;
    padding: 9px 12px;
    margin-bottom: 14px;
    font-size: 9.2pt;
  }
  .meta-label {
    font-size: 7.8pt;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #6d685e;
    font-weight: 700;
  }
  .meta-val { font-weight: 600; color: #1a1916; }
  .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 99px;
    font-size: 8.2pt;
    font-weight: 700;
    background: #eeece6;
    color: #4f4c45;
  }
  .pill-safe { background: #e5f5ed; color: #19744d; }
  .pill-conf { background: #fdebea; color: #b92c27; }
  .pill-accent { background: #e8edf9; color: #243f8f; }
  .pill-critical { background: #fce4e4; color: #9e1c1c; }
  .pill-high { background: #feede5; color: #b84214; }
  .pill-medium { background: #fef5e0; color: #9c6509; }
  .pill-low { background: #eaf1f8; color: #3a5d7c; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 6px 0 14px;
    font-size: 9.4pt;
    break-inside: auto;
  }
  tr { break-inside: avoid; }
  th {
    text-align: left;
    background: #f3f1ea;
    color: #454139;
    font-size: 8.3pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 6px 8px;
    border: 1px solid #dcd8cc;
  }
  td {
    padding: 6px 8px;
    border: 1px solid #e3e0d6;
    vertical-align: top;
  }
  .two-col {
    display: grid;
    grid-template-columns: 1.35fr 1fr;
    gap: 12px;
    margin: 12px 0;
    break-inside: avoid;
  }
  .highlight-box {
    border: 1px solid #cdd8f5;
    border-left: 4px solid #243f8f;
    background: #f6f8fe;
    border-radius: 6px;
    padding: 11px 13px;
  }
  .kaizen-box {
    border: 1px solid #f0d0cb;
    border-left: 4px solid #bf3b2b;
    background: #fdf6f5;
    border-radius: 6px;
    padding: 11px 13px;
  }
  .section-block {
    break-inside: avoid;
    margin-bottom: 12px;
  }
  .tag-row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 4px;
  }
  .evidence-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    margin-top: 8px;
  }
  .evidence-row-large {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .evidence-row-compact {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 7px;
  }
  .evidence-item {
    border: 1px solid #e3e0d6;
    border-radius: 6px;
    padding: 6px;
    font-size: 8.5pt;
    break-inside: avoid;
  }
  .evidence-item img {
    width: 100%;
    height: 115px;
    object-fit: cover;
    border-radius: 4px;
    display: block;
    margin-bottom: 4px;
  }
  .evidence-row-large .evidence-item img {
    height: 215px;
    object-fit: contain;
    background: #f8f7f3;
  }
  .evidence-row-compact .evidence-item img {
    height: 76px;
  }
  .evidence-file-box {
    height: 72px;
    border-radius: 4px;
    background: #f3f1ea;
    color: #57534a;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 9pt;
    margin-bottom: 4px;
  }
  .kpi-strip {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin: 10px 0 14px;
    break-inside: avoid;
  }
  .kpi-tile {
    border: 1px solid #e3e0d6;
    border-radius: 6px;
    padding: 9px 11px;
    background: #faf9f5;
  }
  .kpi-num { font-size: 16pt; font-weight: 700; color: #1a1916; }
  .mono { font-family: 'Cascadia Code', Consolas, monospace; font-size: 8.8pt; }
  .signoff-section {
    text-align: center;
  }
  .signoff-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 36px;
    max-width: 560px;
    margin: 18px auto 0;
    break-inside: avoid;
    text-align: center;
  }
  .signoff-col {
    text-align: center;
  }
  .sig-line {
    border-top: 1px solid #57534a;
    margin-top: 34px;
    padding-top: 5px;
    font-size: 9pt;
    color: #57534a;
    text-align: center;
  }
  .doc-footer {
    margin-top: 22px;
    padding-top: 8px;
    border-top: 1px solid #e3e0d6;
    display: flex;
    justify-content: space-between;
    font-size: 8.2pt;
    color: #777268;
  }
  .notice-bar {
    background: #fef4e2;
    border: 1px solid #f0d7a8;
    color: #7c4a08;
    border-radius: 5px;
    padding: 7px 10px;
    font-size: 8.8pt;
    margin-bottom: 12px;
  }
`;

const COMPACT_DAILY_PDF_STYLES = `
  @page {
    size: A4;
    margin: 13mm 14mm 14mm 14mm;
  }
  body.compact-daily {
    font-size: 9.8pt;
    line-height: 1.4;
  }
  body.compact-daily .doc-header {
    padding-bottom: 9px;
    margin-bottom: 11px;
  }
  body.compact-daily h1 {
    font-size: 16.5pt;
  }
  body.compact-daily h2 {
    margin: 11px 0 6px;
    font-size: 11.2pt;
    padding-bottom: 3px;
  }
  body.compact-daily .meta-grid {
    padding: 7px 10px;
    margin-bottom: 10px;
  }
  body.compact-daily table {
    margin: 4px 0 10px;
    font-size: 9.2pt;
  }
  body.compact-daily th,
  body.compact-daily td {
    padding: 5px 7px;
  }
  body.compact-daily .two-col {
    gap: 10px;
    margin: 9px 0;
  }
  body.compact-daily .highlight-box,
  body.compact-daily .kaizen-box {
    padding: 9px 11px;
  }
  body.compact-daily .digest-box {
    border: 1px solid #e3e0d6;
    background: #faf9f5;
    border-radius: 6px;
    padding: 9px 12px;
    margin: 9px 0;
    break-inside: avoid;
  }
  body.compact-daily .digest-box p {
    margin: 0 0 5px;
  }
  body.compact-daily .digest-box p:last-child {
    margin-bottom: 0;
  }
  body.compact-daily .section-block {
    margin-bottom: 9px;
  }
  body.compact-daily .doc-footer {
    margin-top: 12px;
    padding-top: 6px;
  }
`;

const COMPACT_2_DAILY_PDF_STYLES = `
  @page {
    size: A4;
    margin: 14mm 14mm 15mm 14mm;
  }
  body.compact-2-daily {
    font-size: 10pt;
    line-height: 1.44;
  }
  body.compact-2-daily h1 {
    font-size: 17pt;
  }
  body.compact-2-daily h2 {
    margin: 14px 0 7px;
    font-size: 11.8pt;
  }
  body.compact-2-daily .page-2-start {
    break-before: page;
    page-break-before: always;
  }
  body.compact-2-daily .digest-box {
    border: 1px solid #e3e0d6;
    background: #faf9f5;
    border-radius: 6px;
    padding: 10px 12px;
    margin: 10px 0;
    break-inside: avoid;
  }
  body.compact-2-daily .digest-box p {
    margin: 0 0 6px;
  }
  body.compact-2-daily .digest-box p:last-child {
    margin-bottom: 0;
  }
  body.compact-2-daily .evidence-item img {
    height: 92px;
  }
`;

export function buildDailyExportHtml(
  workspace: ProjectWorkspaceData,
  metrics: DailyMetricsSummary,
  options: DailyExportOptions,
  vault?: DataVault,
): ExportPreviewResult {
  const isPortfolio = options.audience === 'portfolio_safe';
  const sanitizer = createSanitizer(isPortfolio, options.maskTerms);
  const clean = (s: string) => sanitizer.clean(s);

  const log = workspace.dailyLogs.find((l) => l.logDate === options.logDate) ?? null;
  let excludedConfidentialCount = 0;

  if (!log) {
    throw new Error(`No daily report entry found for ${options.logDate}.`);
  }

  if (isPortfolio && log.visibility !== 'portfolio_safe') {
    excludedConfidentialCount++;
    throw new Error(
      `The daily report for ${options.logDate} is marked Confidential. Change its visibility to Portfolio-safe (after removing confidential details) or choose Internal audience.`,
    );
  }

  const allDayAchievements = workspace.achievements.filter(
    (a) => a.logEntryId === log.id || a.achievementDate === options.logDate,
  );
  const achievements = isPortfolio
    ? allDayAchievements.filter((a) => {
        if (a.visibility !== 'portfolio_safe') {
          excludedConfidentialCount++;
          return false;
        }
        return true;
      })
    : allDayAchievements;

  const allLogEvidence = workspace.evidence.filter(
    (ev) => ev.linkedType === 'log_entry' && ev.linkedId === log.id,
  );
  const mediaPick = selectInternalMedia(allLogEvidence, {
    isPortfolio,
    includeMedia: options.includeMedia,
    evidenceMode: options.evidenceMode,
    selectedEvidenceIds: options.selectedEvidenceIds,
  });
  excludedConfidentialCount += mediaPick.excludedCount;
  const evidence = mediaPick.items;

  const projectDisplay = isPortfolio
    ? options.genericProjectLabel?.trim() || 'Web Application (Portfolio-Safe)'
    : workspace.project.title;

  const layout = options.layout ?? 'expanded';
  const isCompact1 = layout === 'compact';
  const isCompact2 = layout === 'compact_2';

  const generatedDate = new Date().toISOString().slice(0, 10);
  const suffix = isPortfolio ? '_portfolio' : '';
  const layoutSuffix = isCompact1 ? '_compact1' : isCompact2 ? '_compact2' : '';
  const suggestedFilename = `Daily_${options.logDate}${layoutSuffix}${suffix}.pdf`;

  const extraStyles = isCompact1
    ? COMPACT_DAILY_PDF_STYLES
    : isCompact2
      ? COMPACT_2_DAILY_PDF_STYLES
      : '';
  const bodyClassAttr = isCompact1
    ? ' class="compact-daily"'
    : isCompact2
      ? ' class="compact-2-daily"'
      : '';

  // 1. Summary text (Expanded = full, Compact 2 = summary of expanded, Compact 1 = summary of summary)
  const summaryText = log.summary
    ? isCompact1
      ? condenseText(clean(log.summary), 2, 200)
      : isCompact2
        ? condenseText(clean(log.summary), 3, 340)
        : clean(log.summary)
    : '';
  const summarySectionHtml = summaryText
    ? `<div class="section-block"><h2>Summary</h2><p>${isCompact1 || isCompact2 ? escapeHtml(summaryText) : nl2br(summaryText)}</p></div>`
    : '';

  // 2. Work Completed (Expanded = all verbatim rows, Compact 2 = grouped per Test Group, Compact 1 = top 4 distilled groups)
  let workRowsHtml: string;
  if (log.workCompleted.length === 0) {
    workRowsHtml = `<tr><td colspan="3" style="color:#777;">No work rows logged for this date.</td></tr>`;
  } else if (isCompact1) {
    const summarized = summarizeWorkRowsByGroup(log.workCompleted, clean, {
      maxRows: 4,
      maxDescChars: 95,
      maxOutChars: 65,
    });
    workRowsHtml = summarized
      .map(
        (row) => `
          <tr>
            <td><strong>${escapeHtml(row.groupLabel)}</strong></td>
            <td>${escapeHtml(row.whatIDid)}</td>
            <td>${escapeHtml(row.output)}</td>
          </tr>`,
      )
      .join('');
  } else if (isCompact2) {
    const summarized = summarizeWorkRowsByGroup(log.workCompleted, clean, {
      maxRows: 14,
      maxDescChars: 170,
      maxOutChars: 110,
    });
    workRowsHtml = summarized
      .map(
        (row) => `
          <tr>
            <td><strong>${escapeHtml(row.groupLabel)}</strong></td>
            <td>${escapeHtml(row.whatIDid)}</td>
            <td>${escapeHtml(row.output)}</td>
          </tr>`,
      )
      .join('');
  } else {
    workRowsHtml = log.workCompleted
      .map(
        (row) => `
          <tr>
            <td><strong>${escapeHtml(TEST_GROUP_MAP[row.testGroup]?.label ?? row.testGroup)}</strong></td>
            <td>${nl2br(clean(row.whatIDid))}</td>
            <td>${nl2br(clean(row.output))}</td>
          </tr>`,
      )
      .join('');
  }

  // 3. Achievements (Expanded = full STAR, Compact 2 = Title + Action & Result, Compact 1 = Top #1 Title + 1-line Result)
  let achievementsHtml: string;
  if (achievements.length === 0) {
    achievementsHtml = `<p style="color:#6d685e;">No ${isPortfolio ? 'portfolio-safe ' : ''}achievement recorded for this date.</p>`;
  } else if (isCompact1) {
    const primary = achievements[0];
    const headlineResult = condenseText(
      clean(primary.result || primary.action || primary.task || primary.situation),
      1,
      140,
    );
    const extraCount = achievements.length - 1;
    achievementsHtml = `
      <div>
        <div style="font-weight:700; margin-bottom:3px;">${escapeHtml(clean(primary.title))}</div>
        ${headlineResult ? `<p style="margin-bottom:2px;"><strong>Result:</strong> ${escapeHtml(headlineResult)}</p>` : ''}
        ${extraCount > 0 ? `<p style="color:#57534a; font-size:8.6pt; margin-bottom:0;">+${extraCount} additional achievement(s) recorded today.</p>` : ''}
      </div>`;
  } else if (isCompact2) {
    achievementsHtml = achievements
      .map((ach) => {
        const actionBrief = ach.action ? condenseText(clean(ach.action), 2, 160) : '';
        const resultBrief = ach.result ? condenseText(clean(ach.result), 2, 160) : '';
        const fallbackBrief =
          !actionBrief && !resultBrief
            ? condenseText(clean(ach.task || ach.situation), 2, 160)
            : '';
        return `
          <div style="margin-bottom:8px;">
            <div style="font-weight:700; margin-bottom:3px;">${escapeHtml(clean(ach.title))}</div>
            ${actionBrief ? `<p><strong>Action:</strong> ${escapeHtml(actionBrief)}</p>` : ''}
            ${resultBrief ? `<p><strong>Result:</strong> ${escapeHtml(resultBrief)}</p>` : ''}
            ${fallbackBrief ? `<p>${escapeHtml(fallbackBrief)}</p>` : ''}
          </div>`;
      })
      .join('');
  } else {
    achievementsHtml = achievements
      .map(
        (ach) => `
          <div style="margin-bottom:10px;">
            <div style="font-weight:700; margin-bottom:4px;">${escapeHtml(clean(ach.title))}</div>
            ${ach.situation ? `<p><strong>Situation:</strong> ${nl2br(clean(ach.situation))}</p>` : ''}
            ${ach.task ? `<p><strong>Task:</strong> ${nl2br(clean(ach.task))}</p>` : ''}
            ${ach.action ? `<p><strong>Action:</strong> ${nl2br(clean(ach.action))}</p>` : ''}
            ${ach.result ? `<p><strong>Result:</strong> ${nl2br(clean(ach.result))}</p>` : ''}
          </div>`,
      )
      .join('');
  }

  // 4. Today's Kaizen (Expanded = full, Compact 2 = concise action + why, Compact 1 = 1-line improvement takeaway)
  let kaizenHtml: string;
  if (!log.todaysKaizenAction && !log.todaysKaizenWhy) {
    kaizenHtml = `<p style="color:#6d685e;">No Kaizen note entered today.</p>`;
  } else if (isCompact1) {
    const kaizenOneLiner = condenseText(
      clean(log.todaysKaizenAction || log.todaysKaizenWhy),
      1,
      140,
    );
    kaizenHtml = `<p style="margin-bottom:0;">${escapeHtml(kaizenOneLiner)}</p>`;
  } else if (isCompact2) {
    const actionBrief = log.todaysKaizenAction
      ? condenseText(clean(log.todaysKaizenAction), 2, 150)
      : '';
    const whyBrief = log.todaysKaizenWhy ? condenseText(clean(log.todaysKaizenWhy), 1, 130) : '';
    kaizenHtml = `
      ${actionBrief ? `<p><strong>Improvement:</strong> ${escapeHtml(actionBrief)}</p>` : ''}
      ${whyBrief ? `<p style="margin-bottom:0;"><strong>Impact:</strong> ${escapeHtml(whyBrief)}</p>` : ''}
    `;
  } else {
    kaizenHtml = `
      ${log.todaysKaizenAction ? `<p><strong>Improvement:</strong> ${nl2br(clean(log.todaysKaizenAction))}</p>` : ''}
      ${log.todaysKaizenWhy ? `<p><strong>Why it matters:</strong> ${nl2br(clean(log.todaysKaizenWhy))}</p>` : ''}
    `;
  }

  // 5. Lower sections (Reflections, Skills/Tools, Internal Media, Plan for Tomorrow)
  const renderEvidenceGallery = (items: EvidenceRecord[], compactStrip = false) =>
    renderInternalMediaSection({
      items,
      folderPath: workspace.project.folderPath,
      evidenceMode: options.evidenceMode,
      clean,
      vault,
      compactStrip,
    });

  let lowerBodyHtml: string;
  if (isCompact1) {
    const takeawayBrief = log.learnings
      ? condenseText(clean(log.learnings), 1, 140)
      : log.questionsGaps
        ? condenseText(clean(log.questionsGaps), 1, 140)
        : '';
    const openGapBrief =
      log.learnings && log.questionsGaps ? condenseText(clean(log.questionsGaps), 1, 110) : '';
    const skillsInline =
      log.skills.length > 0 ? log.skills.map((s) => escapeHtml(s)).join(', ') : 'None tagged';
    const toolsInline =
      log.tools.length > 0 ? log.tools.map((t) => escapeHtml(clean(t))).join(', ') : 'None tagged';
    const nextStepBrief =
      options.includePlanTomorrow && log.planTomorrow
        ? condenseText(clean(log.planTomorrow), 1, 140)
        : '';
    const compactMediaStrip = evidence.length > 0 ? renderEvidenceGallery(evidence, true) : '';

    lowerBodyHtml = `
      <div class="digest-box">
        <h3 style="margin-top:0; color:#243f8f;">Key Takeaway, Skills &amp; Next Step</h3>
        ${takeawayBrief ? `<p><strong>Key Takeaway:</strong> ${escapeHtml(takeawayBrief)}</p>` : ''}
        ${openGapBrief ? `<p><strong>Open Question / Gap:</strong> ${escapeHtml(openGapBrief)}</p>` : ''}
        <p><strong>Skills:</strong> ${skillsInline} &nbsp;·&nbsp; <strong>Tools:</strong> ${toolsInline}</p>
        ${nextStepBrief ? `<p><strong>Next Step:</strong> ${escapeHtml(nextStepBrief)}</p>` : ''}
      </div>
      ${compactMediaStrip}`;
  } else if (isCompact2) {
    const learningsBrief = log.learnings ? condenseText(clean(log.learnings), 2, 220) : '';
    const questionsBrief = log.questionsGaps ? condenseText(clean(log.questionsGaps), 2, 200) : '';
    const reflectionsDigest =
      learningsBrief || questionsBrief
        ? `
        <div class="digest-box">
          <h3 style="margin-top:0; color:#243f8f;">Key Learnings &amp; Open Questions</h3>
          ${learningsBrief ? `<p><strong>Learned:</strong> ${escapeHtml(learningsBrief)}</p>` : ''}
          ${questionsBrief ? `<p><strong>Questions / Gaps:</strong> ${escapeHtml(questionsBrief)}</p>` : ''}
        </div>`
        : '';

    const skillsToolsSummary = `
      <div class="section-block">
        <h2>Skills &amp; Tools Used</h2>
        <p><strong>Skills:</strong> ${
          log.skills.length > 0
            ? log.skills.map((s) => `<span class="pill pill-accent">${escapeHtml(s)}</span>`).join(' ')
            : '<span style="color:#777;">None tagged</span>'
        }</p>
        <p style="margin-bottom:0;"><strong>Tools:</strong> ${
          log.tools.length > 0
            ? log.tools.map((t) => `<span class="pill">${escapeHtml(clean(t))}</span>`).join(' ')
            : '<span style="color:#777;">None tagged</span>'
        }</p>
      </div>`;

    const planBrief =
      options.includePlanTomorrow && log.planTomorrow
        ? `<div class="section-block"><h2>Plan for Tomorrow</h2><p>${escapeHtml(condenseText(clean(log.planTomorrow), 2, 220))}</p></div>`
        : '';

    lowerBodyHtml = `
      ${reflectionsDigest}
      ${skillsToolsSummary}
      ${renderEvidenceGallery(evidence, false)}
      ${planBrief}`;
  } else {
    const learningsBlock = log.learnings
      ? `<div class="section-block"><h2>What I Learned</h2><p>${nl2br(clean(log.learnings))}</p></div>`
      : '';
    const questionsBlock = log.questionsGaps
      ? `<div class="section-block"><h2>Questions Raised / Gaps Found</h2><p>${nl2br(clean(log.questionsGaps))}</p></div>`
      : '';
    const skillsAndToolsBlock = `
      <div class="section-block">
        <h2>Skills &amp; Tools Used</h2>
        <p><strong>Skills:</strong></p>
        <div class="tag-row">
          ${
            log.skills.length > 0
              ? log.skills.map((s) => `<span class="pill pill-accent">${escapeHtml(s)}</span>`).join('')
              : '<span style="color:#777;">None tagged</span>'
          }
        </div>
        <p style="margin-top:8px;"><strong>Tools:</strong></p>
        <div class="tag-row">
          ${
            log.tools.length > 0
              ? log.tools.map((t) => `<span class="pill">${escapeHtml(clean(t))}</span>`).join('')
              : '<span style="color:#777;">None tagged</span>'
          }
        </div>
      </div>`;
    const planTomorrowBlock =
      options.includePlanTomorrow && log.planTomorrow
        ? `<div class="section-block"><h2>Plan for Tomorrow</h2><p>${nl2br(clean(log.planTomorrow))}</p></div>`
        : '';

    lowerBodyHtml = `
      ${learningsBlock}
      ${questionsBlock}
      ${skillsAndToolsBlock}
      ${renderEvidenceGallery(evidence, false)}
      ${planTomorrowBlock}`;
  }

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Personal Accomplishment Report — ${escapeHtml(options.logDate)}</title>
  <style>${SHARED_PDF_STYLES}${extraStyles}</style>
</head>
<body${bodyClassAttr}>
  <div class="doc-header">
    <div style="display:flex;align-items:flex-start;gap:12px;">
      ${QAIZEN_INLINE_LOGO_SVG}
      <div>
        <div class="doc-kicker">QAizen · Personal Accomplishment Report &amp; Achievements</div>
        <h1>Accomplishment Report: ${escapeHtml(options.logDate)}</h1>
        <div style="color:#57534a; font-size:9.8pt;">${escapeHtml(projectDisplay)}</div>
      </div>
    </div>
    <div style="text-align:right;">
      <span class="pill ${isPortfolio ? 'pill-safe' : 'pill-conf'}">
        ${isPortfolio ? 'Portfolio-Safe (Sanitized)' : 'Internal Record'}
      </span>
    </div>
  </div>

  <div class="meta-grid">
    <div><div class="meta-label">Date</div><div class="meta-val">${escapeHtml(options.logDate)}</div></div>
    <div><div class="meta-label">Build / Version</div><div class="meta-val">${escapeHtml(clean(log.buildVersion || workspace.project.buildVersion || '—'))}</div></div>
    <div><div class="meta-label">Hours</div><div class="meta-val">${log.hours} hrs</div></div>
    <div><div class="meta-label">Author</div><div class="meta-val">${escapeHtml(options.authorName.trim() || 'QA Tester')}</div></div>
  </div>

  ${summarySectionHtml}

  <h2>Work Completed</h2>
  <table>
    <thead>
      <tr><th style="width:24%;">Test Group</th><th style="width:46%;">What I Did</th><th style="width:30%;">Output</th></tr>
    </thead>
    <tbody>${workRowsHtml}</tbody>
  </table>

  <h2>Daily Metrics (Auto-computed)</h2>
  <table>
    <thead>
      <tr>
        <th>Requirements</th>
        <th>Cases Written</th>
        <th>Cases Executed</th>
        <th>Pass / Fail / Blocked</th>
        <th>Bugs (Crit / High / Med / Low)</th>
        <th>Retests</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${metrics.requirementsReviewed}</strong></td>
        <td><strong>${metrics.testCasesWritten}</strong></td>
        <td><strong>${metrics.testCasesExecuted}</strong></td>
        <td><strong>${metrics.passed} / ${metrics.failed} / ${metrics.blocked}</strong></td>
        <td><strong>${metrics.bugsCritical} / ${metrics.bugsHigh} / ${metrics.bugsMedium} / ${metrics.bugsLow}</strong></td>
        <td><strong>${metrics.retestsCompleted}</strong></td>
      </tr>
    </tbody>
  </table>

  <div class="two-col${isCompact2 ? ' page-2-start' : ''}">
    <div class="highlight-box">
      <h3 style="margin-top:0; color:#243f8f;">Achievement of the Day (STAR)</h3>
      ${achievementsHtml}
    </div>
    <div class="kaizen-box">
      <h3 style="margin-top:0; color:#bf3b2b;">Today&apos;s Kaizen</h3>
      ${kaizenHtml}
    </div>
  </div>

  ${lowerBodyHtml}

  ${renderOptionalSignOffHtml({
    enabled: options.includeSignOff,
    internName: options.internName,
    supervisorName: options.supervisorName,
    fallbackAuthor: options.authorName,
    compact: isCompact1,
  })}

  <div class="doc-footer">
    <span>Generated ${generatedDate}</span>
    <span>${options.includeFooterCredit ? `Generated with ${APP_NAME}` : escapeHtml(projectDisplay)}</span>
  </div>
</body>
</html>`;

  return {
    suggestedFilename,
    html,
    excludedConfidentialCount,
    redactionsApplied: sanitizer.getRedactionCount(),
  };
}

export function buildGlobalDailyExportHtml(
  myKaizen: MyKaizenWorkspaceData,
  kaizenRootDir: string,
  metrics: DailyMetricsSummary,
  options: DailyExportOptions,
  vault?: DataVault,
): ExportPreviewResult {
  const matchingLogs = myKaizen.dailyLogs.filter(
    (l) =>
      l.logDate === options.logDate &&
      (!options.projectId || l.projectId === options.projectId),
  );

  if (matchingLogs.length === 0) {
    throw new Error(`No daily report entry found for ${options.logDate}.`);
  }

  const isPortfolio = options.audience === 'portfolio_safe';
  const safeLogs = isPortfolio
    ? matchingLogs.filter((l) => l.visibility === 'portfolio_safe')
    : matchingLogs;

  if (isPortfolio && safeLogs.length === 0) {
    throw new Error(
      `All daily report entries for ${options.logDate} are marked Confidential. Mark at least one entry Portfolio-safe (after removing confidential details) or export for Internal audience.`,
    );
  }

  const excludedLogsCount = matchingLogs.length - safeLogs.length;

  // Merge 1 or multiple project logs on the same OJT day into one combined daily record
  const combinedLog =
    safeLogs.length === 1
      ? safeLogs[0]
      : {
          ...safeLogs[0],
          hours: safeLogs.reduce((s, l) => s + l.hours, 0),
          buildVersion: Array.from(new Set(safeLogs.map((l) => l.buildVersion).filter(Boolean))).join(', '),
          projectLabel: Array.from(
            new Set(safeLogs.map((l) => l.projectLabel || 'General QA').filter(Boolean)),
          ).join(' + '),
          summary: safeLogs
            .map((l) =>
              l.projectLabel ? `[${l.projectLabel}] ${l.summary}` : l.summary,
            )
            .filter(Boolean)
            .join('\n\n'),
          workCompleted: safeLogs.flatMap((l) =>
            l.workCompleted.map((w) => ({
              ...w,
              whatIDid: l.projectLabel ? `[${l.projectLabel}] ${w.whatIDid}` : w.whatIDid,
            })),
          ),
          learnings: safeLogs.map((l) => l.learnings).filter(Boolean).join('\n'),
          todaysKaizenAction: safeLogs.map((l) => l.todaysKaizenAction).filter(Boolean).join(' · '),
          todaysKaizenWhy: safeLogs.map((l) => l.todaysKaizenWhy).filter(Boolean).join(' · '),
          questionsGaps: safeLogs.map((l) => l.questionsGaps).filter(Boolean).join('\n'),
          skills: Array.from(new Set(safeLogs.flatMap((l) => l.skills))),
          tools: Array.from(new Set(safeLogs.flatMap((l) => l.tools))),
          planTomorrow: safeLogs.map((l) => l.planTomorrow).filter(Boolean).join('\n'),
        };

  const logIds = new Set(safeLogs.map((l) => l.id));
  const relevantAchievements = myKaizen.achievements.filter(
    (a) =>
      (!options.projectId || a.projectId === options.projectId) &&
      ((a.logEntryId && logIds.has(a.logEntryId)) || a.achievementDate === options.logDate),
  );
  const relevantEvidence = myKaizen.evidence.filter(
    (ev) => ev.linkedType === 'log_entry' && logIds.has(ev.linkedId),
  );

  const projectLabel =
    combinedLog.projectLabel?.trim() || 'Personal QA Accomplishment Documentation';

  const syntheticWorkspace = {
    project: {
      id: 'global-mykaizen',
      slug: 'mykaizen',
      title: projectLabel,
      purpose: '',
      environment: 'Local',
      url: '',
      buildVersion: combinedLog.buildVersion || '',
      startDate: '',
      endDate: '',
      targetDate: '',
      status: 'Active',
      groupsInScope: [],
      folderPath: kaizenRootDir,
      createdAt: '',
      updatedAt: '',
    },
    modules: [],
    roles: [],
    accessItems: [],
    requirements: [],
    testCases: [],
    testRuns: [],
    testResults: [],
    bugs: [],
    evidence: relevantEvidence,
    dailyLogs: [combinedLog],
    achievements: relevantAchievements,
    kaizenIdeas: myKaizen.kaizenIdeas,
    weeklyReviews: myKaizen.weeklyReviews,
    intake: {
      projectId: 'global-mykaizen',
      systemReadiness: '',
      integrationsSummary: '',
      reportsDashboardsSummary: '',
      deliverables: {
        functionalTesting: false,
        negativeTesting: false,
        uiUxTesting: false,
        testCasesAndResults: false,
        formalBugReports: false,
        signedEvaluation: false,
        retestingRequired: false,
      },
      supportedBrowsersDevices: '',
      nonFunctionalScope: '',
      knownBugsOrSkipped: '',
      buildDeliveryProcess: '',
      exitCriteria: '',
      developerContactSla: '',
      defenseOrSubmissionDate: '',
      scopeAgreementNotes: '',
      updatedAt: '',
    },
    documents: [],
    milestones: [],
    lessonsLearned: [],
    trash: [],
  } as ProjectWorkspaceData;

  const built = buildDailyExportHtml(syntheticWorkspace, metrics, options, vault);
  return {
    ...built,
    excludedConfidentialCount: built.excludedConfidentialCount + excludedLogsCount,
  };
}

export function buildProjectExportHtml(
  workspace: ProjectWorkspaceData,
  options: ProjectExportOptions,
  myKaizen?: MyKaizenWorkspaceData,
  vault?: DataVault,
): ExportPreviewResult {
  const isPortfolio = options.audience === 'portfolio_safe';
  const sanitizer = createSanitizer(isPortfolio, options.maskTerms);
  const clean = (s: string) => sanitizer.clean(s);

  let excludedConfidentialCount = 0;
  const generatedDate = new Date().toISOString().slice(0, 10);
  const projectDisplay = isPortfolio
    ? options.genericProjectLabel?.trim() || 'Web Application (Portfolio-Safe Summary)'
    : workspace.project.title;

  const fileSlug = isPortfolio
    ? sanitizeFilename(options.genericProjectLabel?.trim() || 'Portfolio_Project')
    : sanitizeFilename(workspace.project.title);
  const suggestedFilename = `${fileSlug}_QA-Report_${generatedDate}${isPortfolio ? '_portfolio' : ''}.pdf`;

  const moduleMap = new Map(workspace.modules.map((m) => [m.id, m.name]));
  const runs = options.buildFilter
    ? workspace.testRuns.filter((r) => r.buildVersion === options.buildFilter)
    : workspace.testRuns;
  const runIds = new Set(runs.map((r) => r.id));
  const results = workspace.testResults.filter((r) => runIds.has(r.runId));

  const latestResultByCase = new Map<string, string>();
  for (const r of results) {
    if (!latestResultByCase.has(r.testCaseId) && r.result !== 'not_run') {
      latestResultByCase.set(r.testCaseId, r.result);
    }
  }

  const passed = results.filter((r) => r.result === 'pass').length;
  const failed = results.filter((r) => r.result === 'fail').length;
  const blocked = results.filter((r) => r.result === 'blocked').length;
  const executed = passed + failed + blocked;

  const openBugs = workspace.bugs.filter(
    (b) => !['Closed', 'Rejected', 'Duplicate'].includes(b.status),
  );
  const retestBugs = workspace.bugs.filter((b) =>
    ['Fixed', 'Ready for Retest', 'Closed', 'Reopened'].includes(b.status),
  );

  // Merge any global MyKaizen achievements & daily logs linked to this project
  const linkedGlobalAchs = (myKaizen?.achievements ?? []).filter(
    (a) => a.projectId === workspace.project.id,
  );
  const allAchievements =
    linkedGlobalAchs.length > 0 ? linkedGlobalAchs : workspace.achievements;

  const linkedGlobalLogs = (myKaizen?.dailyLogs ?? []).filter(
    (l) => l.projectId === workspace.project.id,
  );
  const allDailyLogs =
    linkedGlobalLogs.length > 0 ? linkedGlobalLogs : workspace.dailyLogs;

  const allKaizenIdeas =
    myKaizen && myKaizen.kaizenIdeas.length > 0
      ? myKaizen.kaizenIdeas
      : workspace.kaizenIdeas;

  // Portfolio-safe filters confidential daily logs / achievements / evidence
  const achievements = isPortfolio
    ? allAchievements.filter((a) => {
        if (a.visibility !== 'portfolio_safe') {
          excludedConfidentialCount++;
          return false;
        }
        return true;
      })
    : allAchievements;

  const dailyLogs = isPortfolio
    ? allDailyLogs.filter((l) => {
        if (l.visibility !== 'portfolio_safe') {
          excludedConfidentialCount++;
          return false;
        }
        return true;
      })
    : allDailyLogs;

  const lessonsLearned = isPortfolio
    ? workspace.lessonsLearned.filter((l) => {
        if (l.visibility !== 'portfolio_safe') {
          excludedConfidentialCount++;
          return false;
        }
        return true;
      })
    : workspace.lessonsLearned;

  const sec = options.includeSections;

  const executiveSummaryHtml = sec.executiveSummary
    ? `
      <div class="section-block">
        <h2>Executive Summary</h2>
        ${workspace.project.purpose ? `<p>${nl2br(clean(workspace.project.purpose))}</p>` : ''}
        <div class="kpi-strip">
          <div class="kpi-tile"><div class="meta-label">Test Cases</div><div class="kpi-num">${workspace.testCases.length}</div></div>
          <div class="kpi-tile"><div class="meta-label">Executed Results</div><div class="kpi-num">${executed}</div><div style="font-size:8.5pt;color:#57534a;">${passed} pass · ${failed} fail · ${blocked} blocked</div></div>
          <div class="kpi-tile"><div class="meta-label">Total Bugs</div><div class="kpi-num">${workspace.bugs.length}</div><div style="font-size:8.5pt;color:#b92c27;">${openBugs.length} open</div></div>
          <div class="kpi-tile"><div class="meta-label">Requirements</div><div class="kpi-num">${workspace.requirements.length}</div></div>
        </div>
      </div>`
    : '';

  const scopeAndAccessHtml = sec.scopeAndAccess
    ? `
      <div class="section-block">
        <h2>Scope, Modules, Roles &amp; Access</h2>
        <p><strong>Test Groups in Scope (${workspace.project.groupsInScope.length}):</strong> ${workspace.project.groupsInScope
          .map((g) => `<span class="pill pill-accent">${escapeHtml(TEST_GROUP_MAP[g]?.label ?? g)}</span>`)
          .join(' ')}</p>
        <p><strong>Modules (${workspace.modules.length}):</strong> ${
          workspace.modules.length > 0
            ? workspace.modules.map((m) => escapeHtml(clean(m.name))).join(', ')
            : 'None defined'
        }</p>
        <p><strong>User Roles (${workspace.roles.length}):</strong> ${
          workspace.roles.length > 0
            ? workspace.roles
                .map((r) => `${escapeHtml(clean(r.name))} (${escapeHtml(r.testAccountStatus)})`)
                .join(', ')
            : 'None defined'
        }</p>
        ${
          workspace.documents.length > 0
            ? `<h3>Technical Documents Received (Intake)</h3>
              <table>
                <thead><tr><th>Document</th><th style="width:18%;">Status</th><th>Notes</th></tr></thead>
                <tbody>
                  ${workspace.documents
                    .map(
                      (d) =>
                        `<tr><td>${escapeHtml(clean(d.name))}</td><td><strong>${escapeHtml(d.status)}</strong></td><td>${escapeHtml(clean(d.notes || '—'))}</td></tr>`,
                    )
                    .join('')}
                </tbody>
              </table>`
            : ''
        }
        ${
          !isPortfolio && workspace.accessItems.length > 0
            ? `<h3>Access &amp; Setup Checklist</h3>
              <table>
                <thead><tr><th>Access / Setup Item</th><th style="width:22%;">Status</th></tr></thead>
                <tbody>
                  ${workspace.accessItems
                    .map(
                      (a) => `<tr><td>${escapeHtml(clean(a.description))}</td><td>${escapeHtml(a.status)}</td></tr>`,
                    )
                    .join('')}
                </tbody>
              </table>`
            : ''
        }
        ${
          workspace.intake.exitCriteria
            ? `<p><strong>Pass / Exit Criteria:</strong> ${nl2br(clean(workspace.intake.exitCriteria))}</p>`
            : ''
        }
      </div>`
    : '';

  const requirementsHtml =
    sec.requirements && workspace.requirements.length > 0
      ? `
      <h2>Requirements Overview &amp; Traceability</h2>
      <table>
        <thead>
          <tr><th style="width:12%;">ID</th><th>Requirement</th><th style="width:18%;">Module</th><th style="width:15%;">Clarity</th><th style="width:10%;">TCs</th><th style="width:10%;">Bugs</th></tr>
        </thead>
        <tbody>
          ${workspace.requirements
            .map((r) => {
              const tcCnt = workspace.testCases.filter((tc) => tc.requirementId === r.id).length;
              const bugCnt = workspace.bugs.filter((b) => b.requirementId === r.id).length;
              return `<tr>
                <td class="mono"><strong>${escapeHtml(r.id)}</strong></td>
                <td>${escapeHtml(clean(r.title))}</td>
                <td>${escapeHtml(clean(r.moduleId ? moduleMap.get(r.moduleId) ?? '—' : '—'))}</td>
                <td>${escapeHtml(r.clarityFlag)}</td>
                <td>${tcCnt}</td>
                <td>${bugCnt}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>`
      : '';

  const coverageHtml =
    sec.coverageMatrix && workspace.modules.length > 0
      ? `
      <div class="section-block">
        <h2>Coverage Matrix (Modules × Test Groups)</h2>
        <table>
          <thead>
            <tr>
              <th>Module</th>
              ${workspace.project.groupsInScope
                .map(
                  (g) =>
                    `<th style="text-align:center;">${escapeHtml(TEST_GROUP_MAP[g]?.shortLabel ?? g)}</th>`,
                )
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${workspace.modules
              .map(
                (mod) => `
              <tr>
                <td><strong>${escapeHtml(clean(mod.name))}</strong></td>
                ${workspace.project.groupsInScope
                  .map((g) => {
                    const cells = workspace.testCases.filter(
                      (tc) => tc.moduleId === mod.id && tc.testGroup === g,
                    );
                    if (cells.length === 0) return '<td style="text-align:center;color:#999;">—</td>';
                    const fails = cells.filter((tc) => latestResultByCase.get(tc.id) === 'fail').length;
                    const ran = cells.filter((tc) => latestResultByCase.has(tc.id)).length;
                    return `<td style="text-align:center;"><strong>${cells.length}</strong><div style="font-size:7.8pt;color:${
                      fails > 0 ? '#b92c27' : '#57534a'
                    };">${ran} run${fails > 0 ? ` · ${fails} fail` : ''}</div></td>`;
                  })
                  .join('')}
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>`
      : '';

  const testCasesHtml = sec.testCases
    ? options.detailLevel === 'full' && !isPortfolio
      ? `
        <h2>Test Cases (${workspace.testCases.length})</h2>
        <table>
          <thead>
            <tr><th style="width:11%;">ID</th><th style="width:16%;">Group</th><th>Title &amp; Expected Result</th><th style="width:12%;">Priority</th><th style="width:12%;">Status</th></tr>
          </thead>
          <tbody>
            ${workspace.testCases
              .map(
                (tc) => `<tr>
                  <td class="mono"><strong>${escapeHtml(tc.id)}</strong></td>
                  <td>${escapeHtml(TEST_GROUP_MAP[tc.testGroup]?.shortLabel ?? tc.testGroup)}</td>
                  <td>
                    <strong>${escapeHtml(clean(tc.title))}</strong>
                    ${tc.expectedResult ? `<div style="font-size:8.6pt;color:#57534a;margin-top:2px;">Expected: ${escapeHtml(clean(tc.expectedResult))}</div>` : ''}
                  </td>
                  <td>${escapeHtml(tc.priority)}</td>
                  <td>${escapeHtml(tc.status)}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>`
      : `
        <div class="section-block">
          <h2>Test Case Summary by Group (${workspace.testCases.length} Total)</h2>
          <table>
            <thead><tr><th>Test Group</th><th>Cases Written</th><th>Executed</th><th>Failed</th></tr></thead>
            <tbody>
              ${workspace.project.groupsInScope
                .map((g) => {
                  const list = workspace.testCases.filter((tc) => tc.testGroup === g);
                  const ran = list.filter((tc) => latestResultByCase.has(tc.id)).length;
                  const fl = list.filter((tc) => latestResultByCase.get(tc.id) === 'fail').length;
                  return `<tr>
                    <td><strong>${escapeHtml(TEST_GROUP_MAP[g]?.label ?? g)}</strong></td>
                    <td>${list.length}</td>
                    <td>${ran}</td>
                    <td>${fl}</td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>`
    : '';

  const testRunsHtml =
    sec.testRuns && runs.length > 0
      ? `
      <h2>Test Run Results by Build (${runs.length})</h2>
      <table>
        <thead>
          <tr><th style="width:11%;">Run</th><th>Title</th><th style="width:13%;">Build</th><th style="width:12%;">Type</th><th style="width:13%;">Date</th><th style="width:22%;">Pass / Fail / Blocked / Left</th></tr>
        </thead>
        <tbody>
          ${runs
            .map((run) => {
              const rows = workspace.testResults.filter((r) => r.runId === run.id);
              const p = rows.filter((r) => r.result === 'pass').length;
              const f = rows.filter((r) => r.result === 'fail').length;
              const bl = rows.filter((r) => r.result === 'blocked').length;
              const nr = rows.filter((r) => r.result === 'not_run').length;
              return `<tr>
                <td class="mono"><strong>${escapeHtml(run.id)}</strong></td>
                <td>${escapeHtml(clean(run.title))}</td>
                <td>${escapeHtml(clean(run.buildVersion || '—'))}</td>
                <td>${escapeHtml(RUN_TYPE_LABELS[run.runType])}</td>
                <td>${escapeHtml(
                  run.endDate && run.endDate !== run.runDate
                    ? `${run.runDate} → ${run.endDate}`
                    : run.runDate,
                )}</td>
                <td><strong>${p} / ${f} / ${bl} / ${nr}</strong></td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>`
      : '';

  const bugsHtml =
    sec.bugs && workspace.bugs.length > 0
      ? `
      <h2>Bug Report (${workspace.bugs.length} Total · ${openBugs.length} Open)</h2>
      <table>
        <thead>
          <tr><th style="width:11%;">ID</th><th>Title${options.detailLevel === 'full' && !isPortfolio ? ' &amp; Details' : ''}</th><th style="width:12%;">Severity</th><th style="width:9%;">Prio</th><th style="width:15%;">Status</th></tr>
        </thead>
        <tbody>
          ${workspace.bugs
            .map((b) => {
              const details =
                options.detailLevel === 'full' && !isPortfolio
                  ? `<div style="font-size:8.6pt;color:#57534a;margin-top:3px;">
                      ${b.expectedResult ? `<div><strong>Expected:</strong> ${escapeHtml(clean(b.expectedResult))}</div>` : ''}
                      ${b.actualResult ? `<div><strong>Actual:</strong> ${escapeHtml(clean(b.actualResult))}</div>` : ''}
                    </div>`
                  : '';
              return `<tr>
                <td class="mono"><strong>${escapeHtml(b.id)}</strong></td>
                <td><strong>${escapeHtml(clean(b.title))}</strong>${details}</td>
                <td><span class="pill pill-${b.severity.toLowerCase()}">${escapeHtml(b.severity)}</span></td>
                <td>${escapeHtml(b.priority)}</td>
                <td>${escapeHtml(b.status)}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>`
      : '';

  const retestHtml =
    sec.retestResults && retestBugs.length > 0
      ? `
      <div class="section-block">
        <h2>Retest and Regression Summary</h2>
        <p>
          <strong>Closed (Verified Fixed):</strong> ${retestBugs.filter((b) => b.status === 'Closed').length} ·
          <strong>Ready for Retest / Fixed:</strong> ${retestBugs.filter((b) => b.status === 'Fixed' || b.status === 'Ready for Retest').length} ·
          <strong>Reopened:</strong> ${retestBugs.filter((b) => b.status === 'Reopened').length}
        </p>
      </div>`
      : '';

  const lessonsHtml = sec.lessonsAndKaizen
    ? `
      <div class="section-block">
        <h2>Achievements, Learnings &amp; My Kaizen</h2>
        ${
          achievements.length > 0
            ? achievements
                .slice(0, 5)
                .map(
                  (a) => `
              <div class="highlight-box" style="margin-bottom:8px;">
                <strong>${escapeHtml(clean(a.title))}</strong> <span style="font-size:8.5pt;color:#57534a;">(${escapeHtml(a.achievementDate)})</span>
                ${a.result ? `<p style="margin-top:4px;margin-bottom:0;"><strong>Result:</strong> ${nl2br(clean(a.result))}</p>` : ''}
              </div>`,
                )
                .join('')
            : '<p style="color:#6d685e;">No achievements included for this audience.</p>'
        }
        ${
          lessonsLearned.length > 0
            ? `<h3>Lessons Learned (${lessonsLearned.length})</h3>
              <ul>
                ${lessonsLearned
                  .map(
                    (l) =>
                      `<li><strong>[${escapeHtml(l.category)}] ${escapeHtml(clean(l.title))}</strong>${
                        l.takeaway ? ` — ${escapeHtml(clean(l.takeaway))}` : ''
                      }</li>`,
                  )
                  .join('')}
              </ul>`
            : ''
        }
        ${
          allKaizenIdeas.filter((k) => k.status === 'Adopted').length > 0
            ? `<p style="margin-top:8px;"><strong>Adopted Kaizen Improvements:</strong></p>
              <ul>
                ${allKaizenIdeas
                  .filter((k) => k.status === 'Adopted')
                  .map((k) => `<li>${escapeHtml(clean(k.idea))}</li>`)
                  .join('')}
              </ul>`
            : ''
        }
        <p style="font-size:8.8pt;color:#6d685e;">Days logged included: ${dailyLogs.length}</p>
      </div>`
    : '';

  const projectMediaPick = selectInternalMedia(workspace.evidence, {
    isPortfolio,
    includeMedia: options.includeMedia,
    evidenceMode: options.evidenceMode,
    selectedEvidenceIds: options.selectedEvidenceIds,
  });
  excludedConfidentialCount += projectMediaPick.excludedCount;

  const resultLabelById = new Map(
    workspace.testResults.map((r) => [r.id, `${r.runId} · ${r.testCaseId}`]),
  );
  const projectMediaHtml = renderInternalMediaSection({
    items: projectMediaPick.items,
    folderPath: workspace.project.folderPath,
    evidenceMode: options.evidenceMode,
    clean,
    vault,
    labelByItem: (ev) =>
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
  });

  const signOffHtml = renderOptionalSignOffHtml({
    enabled: sec.signOff,
    internName: options.internName,
    supervisorName: options.supervisorName,
    fallbackAuthor: options.authorName,
  });

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>QA Report — ${escapeHtml(projectDisplay)}</title>
  <style>${SHARED_PDF_STYLES}</style>
</head>
<body>
  <div class="doc-header">
    <div style="display:flex;align-items:flex-start;gap:12px;">
      ${QAIZEN_INLINE_LOGO_SVG}
      <div>
        <div class="doc-kicker">QAizen · Quality Assurance Project Report</div>
        <h1>${escapeHtml(projectDisplay)}</h1>
        <div style="color:#57534a; font-size:9.6pt;">
          ${escapeHtml(workspace.project.environment)} · Build ${escapeHtml(clean(options.buildFilter || workspace.project.buildVersion || 'N/A'))}
          ${!isPortfolio && workspace.project.url ? ` · ${escapeHtml(workspace.project.url)}` : ''}
        </div>
      </div>
    </div>
    <div style="text-align:right;">
      <span class="pill ${isPortfolio ? 'pill-safe' : 'pill-conf'}">
        ${isPortfolio ? 'Portfolio-Safe (Sanitized)' : 'Internal QA Report'}
      </span>
      <div style="font-size:8.5pt;color:#6d685e;margin-top:4px;">Report Date: ${generatedDate}</div>
    </div>
  </div>

  ${
    isPortfolio
      ? `<div class="notice-bar">
          <strong>Portfolio-Safe Sanitized Export:</strong> Confidential logs, achievements, and evidence were excluded, and URLs/emails/credentials/custom terms were masked. Always verify before sharing externally.
        </div>`
      : ''
  }

  <div class="meta-grid">
    <div><div class="meta-label">Author</div><div class="meta-val">${escapeHtml(options.authorName.trim() || 'QA Tester')}</div></div>
    <div><div class="meta-label">Project Status</div><div class="meta-val">${escapeHtml(workspace.project.status)}</div></div>
    <div><div class="meta-label">Build / Version</div><div class="meta-val">${escapeHtml(clean(options.buildFilter || workspace.project.buildVersion || '—'))}</div></div>
    <div><div class="meta-label">Testing Period</div><div class="meta-val">${escapeHtml(
      workspace.project.startDate || workspace.project.endDate || workspace.project.targetDate
        ? `${workspace.project.startDate || '—'} to ${workspace.project.endDate || workspace.project.targetDate || 'Ongoing'}`
        : '—',
    )}</div></div>
  </div>

  ${executiveSummaryHtml}
  ${scopeAndAccessHtml}
  ${requirementsHtml}
  ${coverageHtml}
  ${testCasesHtml}
  ${testRunsHtml}
  ${bugsHtml}
  ${retestHtml}
  ${lessonsHtml}
  ${projectMediaHtml}
  ${signOffHtml}

  <div class="doc-footer">
    <span>Generated ${generatedDate}</span>
    <span>${options.includeFooterCredit ? `Generated with ${APP_NAME}` : escapeHtml(projectDisplay)}</span>
  </div>
</body>
</html>`;

  return {
    suggestedFilename,
    html,
    excludedConfidentialCount,
    redactionsApplied: sanitizer.getRedactionCount(),
  };
}

export function buildDateRangeOrAchievementExportHtml(
  myKaizen: MyKaizenWorkspaceData,
  days: RangeDayBreakdown[],
  totals: DailyMetricsSummary,
  options: DateRangeExportOptions,
  scopedProjectTitle?: string | null,
  kaizenRootDir?: string,
  vault?: DataVault,
): ExportPreviewResult {
  const isPortfolio = options.audience === 'portfolio_safe';
  const sanitizer = createSanitizer(isPortfolio, options.maskTerms);
  const clean = (s: string) => sanitizer.clean(s);
  const generatedDate = new Date().toISOString().slice(0, 10);
  let excludedConfidentialCount = 0;

  // MODE A: Single Achievement (Daily STAR or Completed Project Achievement) PDF
  if (options.achievementId) {
    const ach = myKaizen.achievements.find((a) => a.id === options.achievementId);
    if (!ach) {
      throw new Error('Selected achievement was not found.');
    }
    if (isPortfolio && ach.visibility === 'confidential') {
      throw new Error(
        'This achievement is flagged Confidential. Switch Audience to Internal (Full) or mark it Portfolio-safe first.',
      );
    }

    const scopeLabel =
      ach.scope === 'project' ? 'Completed Project Achievement' : 'Daily Achievement (STAR)';
    const projDisplay = isPortfolio
      ? options.genericProjectLabel?.trim() || 'Web Application (Portfolio Sample)'
      : ach.projectLabel || scopedProjectTitle || 'Personal QA Portfolio';
    const act = ach.action.trim().replace(/\.$/, '');
    const res = ach.result.trim().replace(/\.$/, '');
    const bullet =
      act && res
        ? `${act}, resulting in: ${res.charAt(0).toLowerCase()}${res.slice(1)}.`
        : act
          ? `${act}.`
          : res
            ? `${res}.`
            : `${ach.title}.`;

    const suggestedFilename = `Achievement_${ach.achievementDate}_${sanitizeFilename(ach.title).slice(0, 28)}${isPortfolio ? '_portfolio' : ''}.pdf`;

    const achAllEvidence = myKaizen.evidence.filter(
      (ev) =>
        (ev.linkedType === 'achievement' && ev.linkedId === ach.id) ||
        (ach.logEntryId && ev.linkedType === 'log_entry' && ev.linkedId === ach.logEntryId),
    );
    const achMediaPick = selectInternalMedia(achAllEvidence, {
      isPortfolio,
      includeMedia: options.includeMedia,
      evidenceMode: options.evidenceMode ?? 'thumbnails',
      selectedEvidenceIds: options.selectedEvidenceIds,
    });
    const achMediaHtml = kaizenRootDir
      ? renderInternalMediaSection({
          items: achMediaPick.items,
          folderPath: kaizenRootDir,
          evidenceMode: options.evidenceMode ?? 'thumbnails',
          clean,
          vault,
        })
      : '';

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(clean(ach.title))}</title>
  <style>${SHARED_PDF_STYLES}</style>
</head>
<body>
  <div class="doc-header">
    <div style="display:flex;align-items:flex-start;gap:12px;">
      ${QAIZEN_INLINE_LOGO_SVG}
      <div>
        <div class="doc-kicker">QAizen · ${escapeHtml(scopeLabel)}</div>
        <h1>${escapeHtml(clean(ach.title))}</h1>
        <div style="color:#57534a; font-size:9.8pt;">${escapeHtml(projDisplay)}</div>
      </div>
    </div>
    <div style="text-align:right;">
      <span class="pill ${isPortfolio ? 'pill-safe' : 'pill-conf'}">
        ${isPortfolio ? 'Portfolio-Safe (Sanitized)' : 'Internal Record'}
      </span>
    </div>
  </div>

  <div class="meta-grid">
    <div><div class="meta-label">Date</div><div class="meta-val">${escapeHtml(ach.achievementDate)}</div></div>
    <div><div class="meta-label">Type</div><div class="meta-val">${escapeHtml(scopeLabel)}</div></div>
    <div><div class="meta-label">Author</div><div class="meta-val">${escapeHtml(options.authorName.trim() || 'QA Tester')}</div></div>
    <div><div class="meta-label">Visibility</div><div class="meta-val">${ach.visibility === 'portfolio_safe' ? 'Portfolio-safe' : 'Confidential'}</div></div>
  </div>

  ${ach.situation ? `<div class="section-block"><h2>Situation</h2><p>${nl2br(clean(ach.situation))}</p></div>` : ''}
  ${ach.task ? `<div class="section-block"><h2>Task</h2><p>${nl2br(clean(ach.task))}</p></div>` : ''}
  ${ach.action ? `<div class="section-block"><h2>Action</h2><p>${nl2br(clean(ach.action))}</p></div>` : ''}
  ${ach.result ? `<div class="section-block"><h2>Result</h2><p>${nl2br(clean(ach.result))}</p></div>` : ''}
  ${ach.metricsNote ? `<div class="section-block"><h2>Supporting Numbers</h2><p class="mono">${escapeHtml(clean(ach.metricsNote))}</p></div>` : ''}

  <div class="section-block">
    <h2>Resume Bullet Summary</h2>
    <div class="highlight-box">
      <p style="margin:0;"><strong>•</strong> ${escapeHtml(clean(bullet))}</p>
    </div>
  </div>

  ${achMediaHtml}

  ${renderOptionalSignOffHtml({
    enabled: options.includeSignOff,
    internName: options.internName,
    supervisorName: options.supervisorName,
    fallbackAuthor: options.authorName,
  })}

  <div class="doc-footer">
    <span>Generated ${generatedDate}</span>
    <span>${options.includeFooterCredit ? `Generated with ${APP_NAME}` : escapeHtml(projDisplay)}</span>
  </div>
</body>
</html>`;

    return {
      suggestedFilename,
      html,
      excludedConfidentialCount: achMediaPick.excludedCount,
      redactionsApplied: sanitizer.getRedactionCount(),
    };
  }

  // MODE B: Date-Range Accomplishment Summary PDF (e.g., Last Week Mon–Fri)
  const visibleDays: Array<{
    logDate: string;
    hours: number;
    projectText: string;
    isAutoCollected: boolean;
    summary: string;
    workRows: Array<{ testGroup: string; whatIDid: string; output: string }>;
    learnings: string;
    skills: string[];
    tools: string[];
    metrics: DailyMetricsSummary;
  }> = [];

  for (const day of days) {
    if (day.savedLogs.length > 0) {
      const allowedLogs = isPortfolio
        ? day.savedLogs.filter((l) => {
            if (l.visibility === 'confidential') {
              excludedConfidentialCount++;
              return false;
            }
            return true;
          })
        : day.savedLogs;

      if (allowedLogs.length === 0) continue;

      const projLabels = Array.from(
        new Set(allowedLogs.map((l) => l.projectLabel.trim()).filter(Boolean)),
      );
      visibleDays.push({
        logDate: day.logDate,
        hours: allowedLogs.reduce((s, l) => s + l.hours, 0),
        projectText: isPortfolio
          ? options.genericProjectLabel?.trim() || 'Web Application'
          : projLabels.join(' + ') || 'General / Cross-Project',
        isAutoCollected: false,
        summary: allowedLogs
          .map((l) =>
            allowedLogs.length > 1 && l.projectLabel && !isPortfolio
              ? `[${l.projectLabel}] ${l.summary}`
              : l.summary,
          )
          .filter(Boolean)
          .join('\n'),
        workRows: allowedLogs.flatMap((l) =>
          l.workCompleted.map((w) => ({
            testGroup: TEST_GROUP_MAP[w.testGroup]?.label ?? w.testGroup,
            whatIDid:
              allowedLogs.length > 1 && l.projectLabel && !isPortfolio
                ? `[${l.projectLabel}] ${w.whatIDid}`
                : w.whatIDid,
            output: w.output,
          })),
        ),
        learnings: allowedLogs.map((l) => l.learnings).filter(Boolean).join('\n'),
        skills: Array.from(new Set(allowedLogs.flatMap((l) => l.skills))),
        tools: Array.from(new Set(allowedLogs.flatMap((l) => l.tools))),
        metrics: day.metrics,
      });
    } else if (day.autoDraft && day.autoDraft.hasActivity) {
      visibleDays.push({
        logDate: day.logDate,
        hours: 0,
        projectText: isPortfolio
          ? options.genericProjectLabel?.trim() || 'Web Application'
          : day.autoDraft.projectLabel || 'QA Activity',
        isAutoCollected: true,
        summary: day.autoDraft.summary,
        workRows: day.autoDraft.workCompleted
          .filter((w) => w.whatIDid.trim() || w.output.trim())
          .map((w) => ({
            testGroup: TEST_GROUP_MAP[w.testGroup]?.label ?? w.testGroup,
            whatIDid: w.whatIDid,
            output: w.output,
          })),
        learnings: day.autoDraft.learnings,
        skills: day.autoDraft.skills,
        tools: day.autoDraft.tools,
        metrics: day.metrics,
      });
    }
  }

  const rangeAchievements = options.includeAchievements
    ? myKaizen.achievements.filter((a) => {
        if (a.achievementDate < options.startDate || a.achievementDate > options.endDate) {
          return false;
        }
        if (options.projectId && a.projectId !== options.projectId) return false;
        if (isPortfolio && a.visibility === 'confidential') {
          excludedConfidentialCount++;
          return false;
        }
        return true;
      })
    : [];

  if (visibleDays.length === 0 && rangeAchievements.length === 0) {
    throw new Error(
      `No ${isPortfolio ? 'Portfolio-safe ' : ''}accomplishment reports or QA activity found between ${options.startDate} and ${options.endDate}.`,
    );
  }

  const totalHours = visibleDays.reduce((s, d) => s + d.hours, 0);
  const allSkills = Array.from(new Set(visibleDays.flatMap((d) => d.skills)));
  const allTools = Array.from(new Set(visibleDays.flatMap((d) => d.tools)));
  const scopeDisplay = isPortfolio
    ? options.genericProjectLabel?.trim() || 'QA Portfolio Summary'
    : scopedProjectTitle || 'All Projects Combined';

  const rangeLogIds = new Map<string, string>();
  for (const day of days) {
    for (const l of day.savedLogs) {
      rangeLogIds.set(l.id, l.logDate);
    }
  }
  const rangeAllEvidence = myKaizen.evidence.filter(
    (ev) => ev.linkedType === 'log_entry' && rangeLogIds.has(ev.linkedId),
  );
  const rangeMediaPick = selectInternalMedia(rangeAllEvidence, {
    isPortfolio,
    includeMedia: options.includeMedia,
    evidenceMode: options.evidenceMode ?? 'thumbnails',
    selectedEvidenceIds: options.selectedEvidenceIds,
  });
  excludedConfidentialCount += rangeMediaPick.excludedCount;
  const rangeMediaHtml = kaizenRootDir
    ? renderInternalMediaSection({
        items: rangeMediaPick.items,
        folderPath: kaizenRootDir,
        evidenceMode: options.evidenceMode ?? 'thumbnails',
        clean,
        vault,
        labelByItem: (ev) => rangeLogIds.get(ev.linkedId) ?? '',
      })
    : '';

  const suggestedFilename = `Accomplishment_Summary_${options.startDate}_to_${options.endDate}${isPortfolio ? '_portfolio' : ''}.pdf`;

  const daysHtml = visibleDays
    .map(
      (d) => `
      <div class="section-block" style="margin-bottom:14px;">
        <h3 style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e3e0d6;padding-bottom:4px;">
          <span>${escapeHtml(d.logDate)} — ${escapeHtml(clean(d.projectText))}</span>
          <span class="pill ${d.isAutoCollected ? 'pill-accent' : ''}">
            ${d.isAutoCollected ? 'Auto-collected from QA activity' : `${d.hours} hrs logged`}
          </span>
        </h3>
        ${d.summary ? `<p>${nl2br(clean(d.summary))}</p>` : ''}
        ${
          d.workRows.length > 0
            ? `<table>
                <thead><tr><th style="width:24%;">Test Group</th><th style="width:48%;">What I Did</th><th style="width:28%;">Output</th></tr></thead>
                <tbody>
                  ${d.workRows
                    .map(
                      (r) =>
                        `<tr><td><strong>${escapeHtml(r.testGroup)}</strong></td><td>${escapeHtml(clean(r.whatIDid))}</td><td>${escapeHtml(clean(r.output))}</td></tr>`,
                    )
                    .join('')}
                </tbody>
              </table>`
            : ''
        }
        ${d.learnings ? `<p style="font-size:9pt;color:#4f4c45;"><strong>Learnings:</strong> ${nl2br(clean(d.learnings))}</p>` : ''}
      </div>`,
    )
    .join('');

  const achievementsHtml =
    rangeAchievements.length > 0
      ? `
      <div class="section-block">
        <h2>Achievements &amp; STAR Highlights (${rangeAchievements.length})</h2>
        ${rangeAchievements
          .map(
            (a) => `
          <div class="highlight-box" style="margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong>${escapeHtml(clean(a.title))}</strong>
              <span class="pill">${a.scope === 'project' ? 'Completed Project' : 'Daily STAR'} · ${escapeHtml(a.achievementDate)}</span>
            </div>
            ${a.action ? `<p style="margin:4px 0 2px;"><strong>Action:</strong> ${nl2br(clean(a.action))}</p>` : ''}
            ${a.result ? `<p style="margin:0;"><strong>Result:</strong> ${nl2br(clean(a.result))}</p>` : ''}
            ${a.metricsNote ? `<p class="mono" style="margin:3px 0 0;font-size:8.4pt;color:#57534a;">${escapeHtml(clean(a.metricsNote))}</p>` : ''}
          </div>`,
          )
          .join('')}
      </div>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Accomplishment Summary — ${escapeHtml(options.startDate)} to ${escapeHtml(options.endDate)}</title>
  <style>${SHARED_PDF_STYLES}</style>
</head>
<body>
  <div class="doc-header">
    <div style="display:flex;align-items:flex-start;gap:12px;">
      ${QAIZEN_INLINE_LOGO_SVG}
      <div>
        <div class="doc-kicker">QAizen · Personal Accomplishment Summary</div>
        <h1>${escapeHtml(options.startDate)} to ${escapeHtml(options.endDate)}</h1>
        <div style="color:#57534a; font-size:9.8pt;">${escapeHtml(scopeDisplay)}</div>
      </div>
    </div>
    <div style="text-align:right;">
      <span class="pill ${isPortfolio ? 'pill-safe' : 'pill-conf'}">
        ${isPortfolio ? 'Portfolio-Safe (Sanitized)' : 'Internal Record'}
      </span>
    </div>
  </div>

  ${
    isPortfolio
      ? `<div class="notice-bar">
          <strong>Portfolio-Safe Sanitized Export:</strong> Confidential records were excluded and URLs/emails/credentials/custom terms were masked. Review before sharing externally.
        </div>`
      : ''
  }

  <div class="meta-grid">
    <div><div class="meta-label">Period</div><div class="meta-val">${escapeHtml(options.startDate)} → ${escapeHtml(options.endDate)}</div></div>
    <div><div class="meta-label">Active Days</div><div class="meta-val">${visibleDays.length} day(s)</div></div>
    <div><div class="meta-label">Logged Hours</div><div class="meta-val">${totalHours > 0 ? `${totalHours} hrs` : 'Auto-tracked'}</div></div>
    <div><div class="meta-label">Author</div><div class="meta-val">${escapeHtml(options.authorName.trim() || 'QA Tester')}</div></div>
  </div>

  <h2>Period QA Metrics (Combined Totals)</h2>
  <table>
    <thead>
      <tr>
        <th>Requirements</th>
        <th>Cases Written</th>
        <th>Executed (P / F / B)</th>
        <th>Bugs (C / H / M / L)</th>
        <th>Retests</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>${totals.requirementsReviewed}</strong></td>
        <td><strong>${totals.testCasesWritten}</strong></td>
        <td><strong>${totals.testCasesExecuted}</strong> (${totals.passed} / ${totals.failed} / ${totals.blocked})</td>
        <td><strong>${totals.bugsCritical} / ${totals.bugsHigh} / ${totals.bugsMedium} / ${totals.bugsLow}</strong></td>
        <td><strong>${totals.retestsCompleted}</strong></td>
      </tr>
    </tbody>
  </table>

  <h2>Day-by-Day Accomplishment Breakdown</h2>
  ${daysHtml}

  ${achievementsHtml}

  ${
    allSkills.length > 0 || allTools.length > 0
      ? `<div class="section-block">
          <h2>Skills &amp; Tools Practiced</h2>
          ${
            allSkills.length > 0
              ? `<div class="tag-row">${allSkills.map((s) => `<span class="pill pill-accent">${escapeHtml(s)}</span>`).join('')}</div>`
              : ''
          }
          ${
            allTools.length > 0
              ? `<div class="tag-row" style="margin-top:6px;">${allTools.map((t) => `<span class="pill">${escapeHtml(clean(t))}</span>`).join('')}</div>`
              : ''
          }
        </div>`
      : ''
  }

  ${rangeMediaHtml}

  ${renderOptionalSignOffHtml({
    enabled: options.includeSignOff,
    internName: options.internName,
    supervisorName: options.supervisorName,
    fallbackAuthor: options.authorName,
  })}

  <div class="doc-footer">
    <span>Generated ${generatedDate}</span>
    <span>${options.includeFooterCredit ? `Generated with ${APP_NAME}` : escapeHtml(scopeDisplay)}</span>
  </div>
</body>
</html>`;

  return {
    suggestedFilename,
    html,
    excludedConfidentialCount,
    redactionsApplied: sanitizer.getRedactionCount(),
  };
}
