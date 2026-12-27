import type { SessionDeltaOptions } from "./sessionDelta";

export {
  clampFixRounds, composeStopHooks, createCodeHealthStop, DEFAULT_MEASURE_BUDGET_MS, FIX_ROUNDS_SETTING,
  MAX_FIX_ROUNDS, MEASURE_FALLBACK_HEADROOM_MS, type CodeHealthStopDeps,
} from "@builderforce/agent-tools/run-delta";

/** What to measure against: the run's OWN baseline when it has one (its pre-run dirty files are not its fault), else HEAD. */
export function baselineChoice(baseline: SessionDeltaOptions["baseline"] | undefined): Pick<SessionDeltaOptions, "base" | "baseline"> {
  return baseline ? { baseline } : { base: "HEAD" };
}

/** What `WorkspaceConfiguration.inspect()` reports of a setting (the scopes a person can set it in). */
export interface InspectedSetting {
  globalValue?: unknown;
  workspaceValue?: unknown;
  workspaceFolderValue?: unknown;
}

/** The person set the setting themselves, in any scope (not the extension's default): their number is then a ceiling a consolidation never raises. */
export function isExplicitSetting(inspected: InspectedSetting | undefined): boolean {
  return inspected !== undefined
    && (inspected.globalValue !== undefined || inspected.workspaceValue !== undefined || inspected.workspaceFolderValue !== undefined);
}
