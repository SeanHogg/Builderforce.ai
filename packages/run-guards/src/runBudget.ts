/**
 * THE run budget verdict (AE-11): has a run spent its cost, token or wall-clock budget, and if so, the typed
 * `budget_exhausted` blocker it ends on.
 *
 * One pure function every loop holds a run to - the cloud cost loop (`api/.../costLoop/costLoopSession.ts`) and the
 * shared kernel's USD cap (`@builderforce/agent-run` `policy/budget/usd.ts`, which the IDE Brain runs). Each host reads
 * its own usage and its own configured limits and words its own stop; the decision and the blocker are made here.
 *
 * The spend and token rule is `@builderforce/spend-contract`'s `runBudgetBreach` (money and tokens stay one rule);
 * wall-clock joins it under the same cap semantics: any finite number is a cap (0 fails closed), null or absent is off.
 */
import { runBudgetBreach, type RunBudgetCaps, type RunBudgetUsage } from "@builderforce/spend-contract";
import { createRunBlocker, type RunBlocker } from "./runBlocker.js";

/** The limits a run is held to. Null / absent = no cap on that axis. */
export interface RunBudgetLimits extends RunBudgetCaps {
  /** Active wall-clock time the run may take, in milliseconds. */
  maxWallClockMs?: number | null;
}

/** What the run has used so far. */
export interface RunBudgetUse extends RunBudgetUsage {
  /** Active wall-clock time the run has taken, in milliseconds. */
  elapsedMs?: number;
}

/** Which budget a run spent. */
export type RunBudgetAxis = "spend" | "tokens" | "wall_clock";

export type RunBudgetVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly exhausted: RunBudgetAxis; readonly used: number; readonly cap: number; readonly blocker: RunBlocker };

/** How each axis reads in a blocker: its unit and the limit a person raises to continue. */
const AXIS_TEXT: Readonly<Record<RunBudgetAxis, { unit: string; limit: string }>> = {
  spend: { unit: "millicents", limit: "spend limit (maxSpendMillicents)" },
  tokens: { unit: "tokens", limit: "token limit (maxTokens)" },
  wall_clock: { unit: "ms", limit: "wall-clock limit (maxWallClockMs)" },
};

function wallClockBreach(limits: RunBudgetLimits, usage: RunBudgetUse): { kind: "wall_clock"; used: number; cap: number } | null {
  const cap = limits.maxWallClockMs;
  const used = usage.elapsedMs ?? 0;
  return typeof cap === "number" && Number.isFinite(cap) && used >= cap ? { kind: "wall_clock", used, cap } : null;
}

/** The typed blocker a run that spent `axis` ends on. */
export function runBudgetBlocker(axis: RunBudgetAxis, used: number, cap: number): RunBlocker {
  const { unit, limit } = AXIS_TEXT[axis];
  return createRunBlocker({
    kind: "budget_exhausted",
    reason: `The run reached its ${limit}.`,
    evidence: `${axis} used ${used} of ${cap} ${unit}`,
    nextAction: `Raise the run's ${limit} in the tenant or agent configuration, or continue in a follow-up run.`,
  });
}

/** Judge a run against its limits: `ok`, or the axis it exhausted (spend, then tokens, then wall-clock) and its blocker. */
export function evaluateRunBudget(usage: RunBudgetUse, limits: RunBudgetLimits): RunBudgetVerdict {
  const breach = runBudgetBreach(limits, usage) ?? wallClockBreach(limits, usage);
  if (!breach) return { ok: true };
  return { ok: false, exhausted: breach.kind, used: breach.used, cap: breach.cap, blocker: runBudgetBlocker(breach.kind, breach.used, breach.cap) };
}
