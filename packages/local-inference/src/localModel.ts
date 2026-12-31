/** One model a runtime on this machine serves, as every probe, picker and route names it. */
import type { LocalModelUnfit } from './fit.js';
import type { LocalRuntimeId } from './runtimes.js';

export interface LocalModel {
  /** The full `local/<runtime>/<model>` ref. */
  ref: string;
  /** The runtime serving it (named `provider` because every stored ref and picker row
   *  already says so). */
  provider: LocalRuntimeId;
  /** The bare id the runtime itself knows, e.g. `qwen3:8b`. */
  model: string;
  /** The runtime's own human label, when it publishes one (Kimi declares "K2.7 Coding");
   *  a picker falls back to the id. */
  label?: string;
  /** Live runtime metadata for the picker, independent of the stable ref. */
  runtimeDetail?: string;
  /** May take a TOOL turn. Absent/false = no — see `LocalToolSupport`: unknown is never
   *  read as capable. */
  tools?: boolean;
  /** Context window in tokens, when the runtime reports one. Absent = unknown. */
  contextTokens?: number;
  /**
   * Readiness of a model the runtime can see but not serve yet — `downloadable` (present
   * but not fetched) or `downloading` (a fetch is in flight). Absent/`ready` = servable
   * now. Routing only ever serves `ready` rows; the others exist so a picker can offer an
   * opt-in Download (PRD 42 · Part A2). Only the `browser` built-in runtime reports these.
   * `unsupported` = a tenant model that cannot run on this machine (`reason`): listed so the
   * person sees why, never served and never downloaded.
   */
  state?: 'ready' | 'downloadable' | 'downloading' | 'unsupported';
  /** Why an `unsupported` row cannot run: the fit's code. */
  reason?: LocalModelUnfit;
  /** The fit's `readsFromDisk` of a tenant model. */
  readsFromDisk?: true | 'unknown';
}
