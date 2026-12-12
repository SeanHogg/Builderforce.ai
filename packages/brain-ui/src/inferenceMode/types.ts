import type { InferenceMode } from '@seanhogg/builderforce-brain-embedded';

/**
 * The inference-mode wiring a host hands the composer. The mode is no longer a control of its own: a model picked in
 * the `/` menu's Agents tab moves it (`inferenceModeForModelPick`), and the first-run gate (`useInferenceModeGate`)
 * asks for it once. The host owns where it is stored and what it derives (`@builderforce/local-first` `resolveInferencePolicy`).
 */
export interface PromptOptionsInferenceMode {
  /** The mode in force (the chosen one, else the host's derived default). */
  value: InferenceMode;
  onChange: (mode: InferenceMode) => void | Promise<void>;
  /**
   * The person has not chosen yet and should be asked before their next turn (a first run —
   * the host decides who is asked: signed in everywhere, and on the web an anonymous
   * visitor too, for whom it is the Hybrid opt-in). THE first-run gate
   * (`useInferenceModeGate`) then holds that turn behind the question.
   */
  needsChoice?: boolean;
}
