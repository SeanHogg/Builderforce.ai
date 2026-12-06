/**
 * The CODE-HEALTH stop hook: the FIX TURN. After a run changed code and before it may end, measure what its own changes made
 * worse (`computeSessionDelta`) and hand the run ONE more turn carrying those findings (`fixTurnPrompt`), up to
 * `builderforce.runDelta.fixRounds` times. The finalize hold (`runHoldGate.ts`) stays the backstop. Never holds a run on its
 * own failure: a measurement that throws or times out is reported and the run ends.
 */

import type { RunStopHook } from "@seanhogg/builderforce-brain-embedded";
import { fixTurnPrompt, type SessionDeltaReport } from "@builderforce/run-delta";
import type { SessionDeltaOptions } from "./sessionDelta";

/** `builderforce.runDelta.fixRounds`. */
export const FIX_ROUNDS_SETTING = "runDelta.fixRounds";
export const MAX_FIX_ROUNDS = 2;
/** The hook's own ceiling for one measurement. */
export const DEFAULT_MEASURE_BUDGET_MS = 120_000;
/** The measurement's budget is this much SHORTER than the hook's ceiling, so its static-tier fallback lands before the hook gives up. */
export const MEASURE_FALLBACK_HEADROOM_MS = 20_000;

export interface CodeHealthStopDeps {
  /** The setting, clamped 0..MAX_FIX_ROUNDS. */
  maxRounds(): number;
  /** The run's workspace root. */
  root(): string | undefined;
  /** `budgetMs` is the measurement's own budget (below the hook's ceiling); forward it to `computeSessionDelta`. */
  measure(paths: readonly string[], signal: AbortSignal, budgetMs: number): Promise<SessionDeltaReport>;
  /** A key that changes when any of these files' content does (sorted paths + each file's mtime and size). */
  stamp(paths: readonly string[]): Promise<string>;
  onError(error: unknown): void;
  /** The hook's ceiling for one measurement; default {@link DEFAULT_MEASURE_BUDGET_MS}. */
  budgetMs?: number;
}

/** The setting's raw value as a whole round count in 0..MAX_FIX_ROUNDS (anything else: the default, MAX_FIX_ROUNDS). */
export function clampFixRounds(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(MAX_FIX_ROUNDS, Math.max(0, Math.floor(value))) : MAX_FIX_ROUNDS;
}

/** What to measure against: the run's OWN baseline when it has one (its pre-run dirty files are not its fault), else HEAD. */
export function baselineChoice(baseline: SessionDeltaOptions["baseline"] | undefined): Pick<SessionDeltaOptions, "base" | "baseline"> {
  return baseline ? { baseline } : { base: "HEAD" };
}

/** One run's fix-turn hook: its own round counter (<= maxRounds), asked only when the run changed code. */
export function createCodeHealthStop(deps: CodeHealthStopDeps): RunStopHook {
  let spent = 0;
  /** The stamp of the files at the last measurement that found nothing to fix: unchanged since, there is nothing new to measure. */
  let cleanStamp: string | undefined;
  return async (input) => {
    if (input.probe) return null; // a probe only records whether a hook would apply: no measuring, no round spent
    const max = deps.maxRounds();
    if (!input.codeChanged || input.touchedFiles.length === 0 || max <= 0 || spent >= max || !deps.root()) return null;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const stamp = await deps.stamp(input.touchedFiles).catch((error: unknown) => { deps.onError(error); return undefined; });
      if (stamp !== undefined && stamp === cleanStamp) return null;
      const ceiling = deps.budgetMs ?? DEFAULT_MEASURE_BUDGET_MS;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error(`code health measurement timed out after ${ceiling} ms`)); }, ceiling);
      });
      const report = await Promise.race([deps.measure(input.touchedFiles, controller.signal, Math.max(1, ceiling - MEASURE_FALLBACK_HEADROOM_MS)), timeout]);
      const prompt = fixTurnPrompt(report, spent + 1, max);
      if (prompt) spent += 1;
      else cleanStamp = stamp;
      return prompt;
    } catch (error) {
      deps.onError(error);
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

/** Ask stop hooks in order; the first non-empty nudge wins (the workspace's hooks.json first, then code health). */
export function composeStopHooks(...hooks: Array<RunStopHook | undefined>): RunStopHook | undefined {
  const present = hooks.filter((h): h is RunStopHook => !!h);
  if (present.length <= 1) return present[0];
  return async (input) => {
    for (const hook of present) {
      const nudge = (await hook(input))?.trim();
      if (nudge) return nudge;
    }
    return null;
  };
}
