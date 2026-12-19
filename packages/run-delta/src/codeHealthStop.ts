import { fixTurnPrompt } from './fixPrompt.js';
import { UNMEASURED_LINE } from './fixPromptConsolidation.js';
import { consolidationIntent, type ConsolidationIntent } from './intent/consolidationIntent.js';
import type { SessionDeltaReport } from './session.js';
import type { LedgerStandard } from './standardsLedger.js';

interface CodeHealthStopInput {
  probe?: boolean;
  codeChanged: boolean;
  touchedFiles: readonly string[];
  roundsSpent?: number;
  /** The run's task text: a consolidate / dedupe / refactor task raises the round ceiling to {@link MAX_CONSOLIDATION_ROUNDS}. */
  task?: string;
}

export type CodeHealthStopHook = (input: CodeHealthStopInput) => Promise<string | null>;

export const FIX_ROUNDS_SETTING = "runDelta.fixRounds";
export const MAX_FIX_ROUNDS = 2;
/** The round ceiling of a consolidation run: copies take more than one pass to migrate and delete. */
export const MAX_CONSOLIDATION_ROUNDS = 4;
/** The hook's own ceiling for one measurement. */
export const DEFAULT_MEASURE_BUDGET_MS = 120_000;
/** The measurement's budget is this much SHORTER than the hook's ceiling, so its static-tier fallback lands before the hook gives up. */
export const MEASURE_FALLBACK_HEADROOM_MS = 20_000;

export interface CodeHealthStopDeps {
  /** The setting, clamped 0..MAX_FIX_ROUNDS. */
  maxRounds(): number | Promise<number>;
  /**
   * The user set `runDelta.fixRounds` explicitly (not the default): their number is the ceiling even on a consolidation task, which
   * must never raise a lower setting. Absent / false: the setting is the default, and a consolidation uses MAX_CONSOLIDATION_ROUNDS.
   */
  explicitRounds?: boolean;
  /** The run's workspace root. */
  root(): string | undefined;
  /**
   * `budgetMs` is the measurement's own budget (below the hook's ceiling); forward it to `computeSessionDelta`.
   * `intent` is what the run's task is: a consolidation names files and symbols, so measure their packages too (`namedDirs`) and pass `named` on.
   */
  measure(paths: readonly string[], signal: AbortSignal, budgetMs: number, intent: ConsolidationIntent): Promise<SessionDeltaReport>;
  /** A key that changes when any of these files' content does (sorted paths + each file's mtime and size). */
  stamp?(paths: readonly string[]): Promise<string>;
  onError(error: unknown): void;
  /** The hook's ceiling for one measurement; default {@link DEFAULT_MEASURE_BUDGET_MS}. */
  budgetMs?: number;
  /** The engineering standards registry (agent-tools' `ENGINEERING_STANDARDS`): the fix prompt lists findings under the standard they fail. */
  standards?: readonly LedgerStandard[];
}

/** The setting's raw value as a whole round count in 0..MAX_FIX_ROUNDS (anything else: the default, MAX_FIX_ROUNDS). */
export function clampFixRounds(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(MAX_FIX_ROUNDS, Math.max(0, Math.floor(value))) : MAX_FIX_ROUNDS;
}

/** One run's fix-turn hook: its own round counter (<= maxRounds), asked only when the run changed code. */
export function createCodeHealthStop(deps: CodeHealthStopDeps): CodeHealthStopHook {
  let spent = 0;
  /** The stamp of the files at the last measurement that found nothing to fix: unchanged since, there is nothing new to measure. */
  let cleanStamp: string | undefined;
  /** A consolidation run is told ONCE that duplication could not be measured (not measured, threw, or timed out). */
  let unmeasuredReported = false;
  return async (input) => {
    if (input.probe || !input.codeChanged || input.touchedFiles.length === 0 || !deps.root()) return null;
    const used = input.roundsSpent ?? spent;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const intent = consolidationIntent(input.task);
    try {
      const setting = await deps.maxRounds();
      // agent-run's MAX_CODE_HEALTH_ROUNDS is the kernel BACKSTOP; MAX_CONSOLIDATION_ROUNDS is the POLICY. A consolidation raises the
      // ceiling only when the setting is the default: an explicit (even lower) user setting is never overridden, and 0 turns it off.
      const max = intent.consolidation && setting > 0 && !deps.explicitRounds ? MAX_CONSOLIDATION_ROUNDS : setting;
      if (max <= 0 || used >= max) return null;
      const stamp = await deps.stamp?.(input.touchedFiles).catch((error: unknown) => { deps.onError(error); return undefined; });
      if (stamp !== undefined && stamp === cleanStamp) return null;
      const ceiling = deps.budgetMs ?? DEFAULT_MEASURE_BUDGET_MS;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error(`code health measurement timed out after ${ceiling} ms`)); }, ceiling);
      });
      const report = await Promise.race([deps.measure(input.touchedFiles, controller.signal, Math.max(1, ceiling - MEASURE_FALLBACK_HEADROOM_MS), intent), timeout]);
      const unmeasured = intent.consolidation && report.duplication?.measured !== true;
      const prompt = fixTurnPrompt(report, used + 1, max, intent, { unmeasuredReported, standards: deps.standards });
      if (prompt && unmeasured) unmeasuredReported = true;
      if (prompt && input.roundsSpent === undefined) spent += 1;
      // Never certify clean while duplication is unmeasured: the next stop measures again.
      else if (!prompt && !unmeasured) cleanStamp = stamp;
      return prompt;
    } catch (error) {
      deps.onError(error);
      // A consolidation whose measurement threw or timed out must still say so, once; it is never a silent pass.
      if (intent.consolidation && !unmeasuredReported) {
        unmeasuredReported = true;
        if (input.roundsSpent === undefined) spent += 1;
        return UNMEASURED_LINE;
      }
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

/** Ask stop hooks in order; the first non-empty nudge wins (the workspace's hooks.json first, then the VSIX grounding stop). Generic over the hooks' own stop input. */
export function composeStopHooks<Input>(
  ...hooks: Array<((input: Input) => Promise<string | null | undefined>) | undefined>
): ((input: Input) => Promise<string | null | undefined>) | undefined {
  const present = hooks.filter((hook) => hook !== undefined);
  if (present.length <= 1) return present[0];
  return async (input) => {
    for (const hook of present) {
      const nudge = (await hook(input))?.trim();
      if (nudge) return nudge;
    }
    return null;
  };
}
