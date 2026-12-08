import type { SessionDeltaOptions } from "./sessionDelta";

export {
  clampFixRounds, composeStopHooks, createCodeHealthStop, DEFAULT_MEASURE_BUDGET_MS, FIX_ROUNDS_SETTING,
  MAX_FIX_ROUNDS, MEASURE_FALLBACK_HEADROOM_MS, type CodeHealthStopDeps,
} from "@builderforce/run-delta";

/** What to measure against: the run's OWN baseline when it has one (its pre-run dirty files are not its fault), else HEAD. */
export function baselineChoice(baseline: SessionDeltaOptions["baseline"] | undefined): Pick<SessionDeltaOptions, "base" | "baseline"> {
  return baseline ? { baseline } : { base: "HEAD" };
}
