import { getTool } from './toolDefinitions.js';
import { EXTERNAL_DIAGNOSTIC_NAMES, EXTERNAL_DIAGNOSTIC_ICONS } from './auditIds.js';
import { DEFAULT_TOOL_LOCALE, resultCopy } from './resultCopy.js';
import { clampLevel, type ToolResult } from './toolTypes.js';
import { deriveRemediation, type RemediationTaskRow, type RemediationSummary } from './remediationStatus.js';

/**
 * The five CMMI band names, from the SHARED chrome rather than a private list.
 *
 * This module carried its own copy of them, which meant the rollup could call a
 * 3.0 "Defined" while a scorer that had been re-worded called it something else —
 * two spellings of one band, on two surfaces, for the same number. English is
 * pinned here on purpose: the rollup is not yet locale-aware (its cache key has
 * no locale in it), so it must not silently render half a page in another
 * language. Widening it is a matter of threading the reader's locale through
 * `getProjectScore` / `getTenantRollup` and folding it into those keys.
 */
const levelName = (n: number): string => resultCopy(DEFAULT_TOOL_LOCALE).levelNames[clampLevel(n) - 1]!;

/** Display name for any diagnostic id — a registered tool, or a special
 *  externally-scored diagnostic like the architecture analysis. */
export function diagnosticName(toolId: string): string {
  return getTool(toolId)?.name ?? EXTERNAL_DIAGNOSTIC_NAMES[toolId] ?? toolId;
}

/** Emoji icon for any diagnostic id — the system-audit icon, else the registered
 *  tool's icon, else a neutral fallback. Lets every surface (project-card strip,
 *  analytics gauges) label a diagnostic without re-deriving the mapping. */
export function diagnosticIcon(toolId: string): string {
  return EXTERNAL_DIAGNOSTIC_ICONS[toolId] ?? getTool(toolId)?.icon ?? '📊';
}

/** One diagnostic's latest result for a project. */
export interface ProjectDiagnostic {
  toolId: string;
  name: string;
  /** Emoji icon for the diagnostic (audit / tool). */
  icon: string;
  score: number | null;
  scoreLabel: string | null;
  headline: string;
  /** Number of open gaps (recommendations) the latest run flagged — the
   *  "remediation outstanding" signal surfaced beside the score. */
  gapCount: number;
  /** Real remediation status derived from the diagnostic's filed ticket(s):
   *  filed / PR-open / resolved (the marketing "Remediation PR opened" badge).
   *  `state: 'none'` when no remediation ticket exists (fall back to gapCount). */
  remediation: RemediationSummary;
  kind: string;
  createdAt: string;
  /** The full latest run result, for the per-diagnostic results view. */
  result: ToolResult;
}

export interface ProjectScore {
  /** Aggregate result, ready for the generic ToolResultView (meter + breakdown). */
  result: ToolResult;
  diagnostics: ProjectDiagnostic[];
}

/** Compact per-diagnostic summary carried on a rollup row so the project-card
 *  strip can render each diagnostic (SOC 2 etc.) without an N+1 score fetch. */
export interface ProjectDiagnosticSummary {
  toolId: string;
  name: string;
  icon: string;
  score: number | null;
  scoreLabel: string | null;
  gapCount: number;
  /** Real remediation status (filed / PR-open / resolved), so the project card
   *  shows the true remediation signal, not just the raw gap count. */
  remediation: RemediationSummary;
}

export interface TenantProjectScore {
  projectId: number;
  name: string;
  score: number | null;
  scoreLabel: string | null;
  diagnosticCount: number;
  lastRunAt: string;
  /** Per-diagnostic latest scores for this project (SOC 2, Quality, …), so the
   *  project card can surface each one from the single cached rollup read. */
  diagnostics: ProjectDiagnosticSummary[];
}

export interface TenantDiagnosticsRollup {
  result: ToolResult;
  projects: TenantProjectScore[];
}

/** Mean of the non-null scores, rounded to one decimal, or null if none. */
function meanScore(scores: Array<number | null | undefined>): number | null {
  const nums = scores.filter((s): s is number => typeof s === 'number');
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

export function scoreProject(
  latest: { toolId: string; kind: string; createdAt: Date; result: ToolResult }[],
  projectTasks: RemediationTaskRow[],
): ProjectScore {
  const diagnostics: ProjectDiagnostic[] = latest.map(r => {
    const result = r.result;
    const name = diagnosticName(r.toolId);
    return {
      toolId: r.toolId,
      name,
      icon: diagnosticIcon(r.toolId),
      score: result.score ?? null,
      scoreLabel: result.scoreLabel ?? null,
      headline: result.headline ?? '',
      gapCount: result.recommendations?.length ?? 0,
      remediation: deriveRemediation(name, projectTasks),
      kind: r.kind,
      createdAt: r.createdAt.toISOString(),
      result,
    };
  });
  diagnostics.sort((a, b) => a.name.localeCompare(b.name));

  const overall = meanScore(diagnostics.map((d) => d.score));
  const result: ToolResult = {
    headline: overall != null ? `${levelName(overall)} — ${overall.toFixed(1)} / 5` : 'Not scored yet',
    summary: overall != null
      ? 'Average rating across the diagnostics run against this project.'
      : 'Run a diagnostic against this project to give it a rating.',
    score: overall,
    scoreLabel: overall != null ? levelName(overall) : null,
    metrics: diagnostics.map((d) => ({
      label: d.name,
      value: d.score != null ? `${d.score.toFixed(1)} — ${d.scoreLabel ?? levelName(d.score)}` : d.headline || 'Not scored',
      tier: d.score != null ? clampLevel(d.score) : undefined,
    })),
    recommendations: [],
  };
  return { result, diagnostics };
}

export function scoreTenant(
  byProject: ReadonlyMap<number, { latest: Map<string, ToolResult>; lastRunAt: Date }>,
  nameById: ReadonlyMap<number, string>,
  tasksByProject: ReadonlyMap<number, RemediationTaskRow[]>,
): TenantDiagnosticsRollup {
  const projectIds = [...byProject.keys()];
  const projectScores: TenantProjectScore[] = projectIds.map((pid) => {
    const entry = byProject.get(pid)!;
    const projectTasks = tasksByProject.get(pid) ?? [];
    const score = meanScore([...entry.latest.values()].map((r) => r.score ?? null));
    const diagnostics: ProjectDiagnosticSummary[] = [...entry.latest.entries()]
      .map(([toolId, r]) => {
        const name = diagnosticName(toolId);
        return {
          toolId,
          name,
          icon: diagnosticIcon(toolId),
          score: r.score ?? null,
          scoreLabel: r.scoreLabel ?? null,
          gapCount: r.recommendations?.length ?? 0,
          remediation: deriveRemediation(name, projectTasks),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    return {
      projectId: pid,
      name: nameById.get(pid) ?? `#${pid}`,
      score,
      scoreLabel: score != null ? levelName(score) : null,
      diagnosticCount: entry.latest.size,
      lastRunAt: entry.lastRunAt.toISOString(),
      diagnostics,
    };
  });
  projectScores.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));

  const overall = meanScore(projectScores.map((p) => p.score));
  const result: ToolResult = {
    headline: overall != null ? `${levelName(overall)} — ${overall.toFixed(1)} / 5` : 'No project diagnostics yet',
    summary: overall != null
      ? `Average diagnostic rating across ${projectScores.filter((p) => p.score != null).length} scored project(s).`
      : 'Run a diagnostic against a project to start scoring your workspace.',
    score: overall,
    scoreLabel: overall != null ? levelName(overall) : null,
    metrics: projectScores.map((p) => ({
      label: p.name,
      value: p.score != null ? `${p.score.toFixed(1)} — ${p.scoreLabel}` : 'Not scored',
      hint: `${p.diagnosticCount} diagnostic${p.diagnosticCount === 1 ? '' : 's'}`,
      tier: p.score != null ? clampLevel(p.score) : undefined,
    })),
    recommendations: [],
  };
  return { result, projects: projectScores };
}
