import { executionStepsOf, fetchExecutionStepsPreference, writeExecutionStepsPreference } from "../bfApi/executionStepsPreference";
import { messageOf } from "../shared/messageOf";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/**
 * PRD 51 D1: the composer's "Show execution steps" switch reads/writes the ONE per-user preference the web chat and the
 * Canvas read too (the account's Brain preferences), the same way `failover.get/set` do. A failed read or save ANSWERS the
 * webview request with the error (never leaves it pending), so the webview keeps its local fallback and reports the reason;
 * a read answers `undefined` for "never chosen" rather than inventing a value.
 */
export async function handlePreferenceMessage(msg: BrainInbound, env: SurfaceHandlerEnv): Promise<boolean> {
  if (msg.type !== "executionSteps.get" && msg.type !== "executionSteps.set") return false;
  try {
    if (msg.type === "executionSteps.set") {
      const show = executionStepsOf(msg);
      if (show === null) throw new Error("executionSteps.set needs a boolean showExecutionSteps");
      await writeExecutionStepsPreference(env.ctx.secrets, show);
      env.respond(msg.id, true, { showExecutionSteps: show });
    } else {
      env.respond(msg.id, true, { showExecutionSteps: await fetchExecutionStepsPreference(env.ctx.secrets) });
    }
  } catch (error) {
    env.respond(msg.id, false, undefined, messageOf(error));
  }
  return true;
}
