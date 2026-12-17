/**
 * The budget gate (spec §7 "Gate"): `baseline.json` holds, per (prompt, stage), a replay p50 (median) budget in ms, plus
 * maximums for model turns, tool calls and prompt tokens per turn. Stage budgets in `defaults` apply to every prompt (the §2
 * per-step targets); a prompt's own `stages` override them once measured. `--update-baseline` rewrites every prompt from the
 * measured report: stage ms budgets are the worst p50 + 25% headroom, at least `MIN_STAGE_SLACK_MS` over it. Stages gate on the
 * median because a cell has few repeats (5): its p95 is its maximum, so one GC pause or cold first repeat would breach. Live mode
 * is never gated. Pure.
 */

import type { KnownFinding } from "./knownFindings.js";
import type { BenchReport, CellReport } from "./report.js";

/** A stage budget. `per: "turn"` holds each run's stage total ÷ its own model turns (p50 over runs), `per: "call"` ÷ its tool calls. */
export interface StageBudget {
  /** The budget for the stage's p50 (median) ms over a cell's repeats. */
  p50Ms: number;
  per?: "turn" | "call";
}

export interface PromptBudget {
  stages?: Record<string, StageBudget>;
  maxModelTurns?: number;
  maxToolCalls?: number;
  maxPromptTokensPerTurn?: number;
}

export interface Baseline {
  schemaVersion: 1;
  headroom: number;
  defaults: Record<string, StageBudget>;
  prompts: Record<string, PromptBudget>;
  /** The consistency findings the baseline already has, each tied to the step that closes it (`knownFindings.ts`). */
  knownFindings?: KnownFinding[];
}

export interface BudgetBreach {
  promptId: string;
  surface: string;
  metric: string;
  budget: number;
  measured: number;
}

const stageKey = (stage: string, operation?: string): string => (operation ? `${stage}:${operation}` : stage);

/** The value a stage budget is held against for one cell: the stage's p50 ms (per turn / per call when the budget says so). */
export function measuredFor(cell: CellReport, key: string, budget: Pick<StageBudget, "per">): number | undefined {
  const sample = cell.stages.find((s) => stageKey(s.stage, s.operation) === key);
  if (!sample) return undefined;
  if (budget.per === "turn") return sample.perTurnP50;
  if (budget.per === "call") return sample.perCallP50;
  return sample.p50;
}

/** Every budget a cell breaks. A stage the cell never ran is not a breach (the consistency check owns missing steps). */
function cellBreaches(cell: CellReport, baseline: Baseline): BudgetBreach[] {
  const prompt = baseline.prompts[cell.promptId] ?? {};
  const stages = { ...baseline.defaults, ...prompt.stages };
  const breaches: BudgetBreach[] = [];
  const breach = (metric: string, budget: number, measured: number) => {
    if (measured > budget) breaches.push({ promptId: cell.promptId, surface: cell.surface, metric, budget, measured });
  };
  for (const [key, budget] of Object.entries(stages)) {
    const measured = measuredFor(cell, key, budget);
    if (measured !== undefined) breach(`${key} p50 ms${budget.per ? `/${budget.per}` : ""}`, budget.p50Ms, measured);
  }
  if (prompt.maxModelTurns !== undefined) breach("model turns", prompt.maxModelTurns, cell.modelTurns.p95);
  if (prompt.maxToolCalls !== undefined) breach("tool calls", prompt.maxToolCalls, cell.toolCalls.p95);
  if (prompt.maxPromptTokensPerTurn !== undefined) breach("prompt tokens/turn", prompt.maxPromptTokensPerTurn, cell.promptTokensPerTurn.p95);
  return breaches;
}

/** The gate: every breach in a replay report; none outside replay (reported only). */
export function checkBudgets(report: BenchReport, baseline: Baseline): BudgetBreach[] {
  if (report.mode !== "replay") return [];
  return report.cells.flatMap((cell) => cellBreaches(cell, baseline));
}

/**
 * The minimum absolute slack, in ms, a rewritten stage budget gets over its measured worst p50. Replay stage times are a few
 * ms and CI runner jitter is several ms; the percentage headroom alone gives a 0 ms budget for a 0 ms stage, so any jitter
 * would breach the push-triggered replay gate.
 */
export const MIN_STAGE_SLACK_MS = 15;

const withHeadroom = (value: number, headroom: number): number => Math.ceil(value * (1 + headroom));

/** A stage's ms budget: the worst p50 + headroom, but never less than the worst + `MIN_STAGE_SLACK_MS`. */
const stageBudgetMs = (worst: number, headroom: number): number => Math.max(withHeadroom(worst, headroom), worst + MIN_STAGE_SLACK_MS);

/**
 * The baseline rewritten from a measured replay report: per prompt, each stage's worst p50 across surfaces + headroom, at least
 * `MIN_STAGE_SLACK_MS` over the worst (the `per` of the default it replaces is kept), and the worst turns/tool calls (exact:
 * replay is deterministic) and prompt tokens per turn (+ headroom only). Prompts the report did not run keep their budgets.
 */
export function updatedBaseline(report: BenchReport, prior: Baseline): Baseline {
  const prompts: Record<string, PromptBudget> = { ...prior.prompts };
  const byPrompt = new Map<string, CellReport[]>();
  for (const cell of report.cells) byPrompt.set(cell.promptId, [...(byPrompt.get(cell.promptId) ?? []), cell]);
  for (const [promptId, cells] of byPrompt) {
    const stages: Record<string, StageBudget> = {};
    const keys = new Set(cells.flatMap((c) => c.stages.map((s) => stageKey(s.stage, s.operation))));
    for (const key of [...keys].sort()) {
      const per = prior.prompts[promptId]?.stages?.[key]?.per ?? prior.defaults[key]?.per;
      const worst = Math.max(...cells.map((c) => measuredFor(c, key, { ...(per ? { per } : {}) }) ?? 0));
      stages[key] = { p50Ms: stageBudgetMs(worst, prior.headroom), ...(per ? { per } : {}) };
    }
    prompts[promptId] = {
      stages,
      maxModelTurns: Math.max(...cells.map((c) => c.modelTurns.p95)),
      maxToolCalls: Math.max(...cells.map((c) => c.toolCalls.p95)),
      maxPromptTokensPerTurn: withHeadroom(Math.max(...cells.map((c) => c.promptTokensPerTurn.p95)), prior.headroom),
    };
  }
  return { ...prior, prompts };
}
