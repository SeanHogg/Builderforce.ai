/**
 * Table/list renderers for the data-driven emails (scheduled report digest, vendor
 * health alert, BYO credential alert). Values are server-generated but escaped
 * defensively; section titles and column headers come from the catalog.
 */

import { escapeHtml } from '@builderforce/creation-canvas-contract';
import type { EmailCopy } from './emailMessages';

export const TH = 'text-align:left;padding:6px 12px;border-bottom:2px solid #e2e8f0;font-size:12px;color:#64748b';
export const TD = 'padding:6px 12px;border-bottom:1px solid #e2e8f0';

/** The header row shared by the alert tables. */
export function alertTableHeaders(labels: string[]): string {
  return labels
    .map((h) => `<th style="text-align:left;padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(h)}</th>`)
    .join('');
}

/** camelCase / snake_case key → spaced Title-ish label for the digest table.
 *  Used ONLY for data-derived summary keys, which cannot be pre-translated —
 *  see the note in emailMessages.ts. */
export function humanizeKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Present a cell value: round floats, blank-dash nullish, escape everything. */
function cell(v: unknown): string {
  if (v == null) return '—';
  if (typeof v === 'number') return escapeHtml(Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));
  return escapeHtml(String(v));
}

/** A key/value summary table (the legacy digest body; reused as one section). */
export function renderKvTable(kv: Record<string, unknown>): string {
  const rows = Object.entries(kv)
    .filter(([, v]) => v == null || typeof v !== 'object')
    .map(([k, v]) =>
      `<tr>
        <td style="${TD}">${escapeHtml(humanizeKey(k))}</td>
        <td style="${TD};text-align:right"><strong>${cell(v)}</strong></td>
      </tr>`)
    .join('');
  return rows ? `<table style="border-collapse:collapse;width:100%;margin-top:8px">${rows}</table>` : '';
}

/** A titled table over an array of row objects, projecting the given columns. */
function renderObjectTable(title: string, items: Array<Record<string, unknown>>, columns: Array<[key: string, label: string]>): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  const head = columns.map(([, label]) => `<th style="${TH}">${escapeHtml(label)}</th>`).join('');
  const body = items.slice(0, 25).map((row) =>
    `<tr>${columns.map(([key]) => `<td style="${TD}">${cell(row[key])}</td>`).join('')}</tr>`).join('');
  return `
      <p style="margin:22px 0 6px;font-weight:600">${escapeHtml(title)}</p>
      <table style="border-collapse:collapse;width:100%">
        <thead><tr>${head}</tr></thead>
        <tbody>${body}</tbody>
      </table>`;
}

/** A simple bulleted list section (e.g. standup insights). */
function renderBullets(title: string, items: unknown): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  const lis = items.filter((x) => typeof x === 'string').map((x) => `<li>${escapeHtml(String(x))}</li>`).join('');
  return lis ? `<p style="margin:22px 0 6px;font-weight:600">${escapeHtml(title)}</p><ul style="margin:0;padding-left:20px;color:#334155">${lis}</ul>` : '';
}

/**
 * Type-specific rich sections appended below the summary. Each known report_type
 * renders its arrays as tables/lists; unknown types add nothing (backward-compat —
 * they still get the summary kv table from the caller). Section titles and column
 * headers come from the catalog, so a German recipient gets German headers over
 * the same (untranslatable) data.
 */
export function renderReportSections(report: Record<string, unknown>, copy: EmailCopy): string {
  const arr = (k: string) => (Array.isArray(report[k]) ? (report[k] as Array<Record<string, unknown>>) : []);
  const r = copy.report;
  const col = r.columns;
  switch (report.reportType) {
    case 'project_status':
      return renderObjectTable(r.sectionProjects, arr('projects'), [
        ['name', col.project], ['verdict', col.status], ['deployments', col.deploys],
        ['changeFailureRatePct', col.changeFailureRate], ['leadTimeHours', col.leadTime],
        ['reworkRatePct', col.rework], ['stuckCount', col.stuck],
      ]);
    case 'portfolio_rollup':
      return renderObjectTable(r.sectionPortfolios, arr('portfolios'), [
        ['name', col.portfolio], ['status', col.status], ['completedTasks', col.done], ['openTasks', col.open],
        ['agentLlmCostUsd', col.aiSpend], ['okrProgressPct', col.okrProgress], ['blockedInitiatives', col.blocked],
      ]);
    case 'completed_by_assignee':
      return renderObjectTable(r.sectionAssignees, arr('assignees'), [
        ['assigneeName', col.assignee], ['assigneeKind', col.kind], ['completed', col.completed],
      ]);
    case 'standup':
      return renderObjectTable(r.sectionRecentPrs, arr('recentPrs'), [['title', col.title], ['repo', col.repo]])
        + renderBullets(r.sectionInsights, report.insights);
    case 'code_review':
      return renderObjectTable(r.sectionStalePrs, arr('stalePrList'), [
        ['title', col.title], ['repo', col.repo], ['ageHours', col.age],
      ]);
    default:
      return '';
  }
}
