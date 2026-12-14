import type { WorldAsk } from "../activityModel.js";

/** Where an open ask is drawn: over the world, in the panel, or on the agent. */
export type AskPresentation = "overlay" | "panel" | "agent";

/**
 * The focused open ask uses the overlay, or the panel when the drawer is open.
 * An ask that is not the focus stays on its agent. Answered asks are already gone from the world.
 */
export function presentationFor(_ask: WorldAsk, focused: boolean, panelOpen: boolean): AskPresentation {
  if (!focused) return "agent";
  return panelOpen ? "panel" : "overlay";
}
