import { applyFailoverPatch, failoverPatchOf, fetchFailoverSettings, writeFailoverSettings } from "../bfApi/failoverPreferences";
import { logLine } from "../diagnostics/errorReporter";
import { messageOf } from "../shared/messageOf";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/**
 * PRD 51 D3: the `/` menu's failover control reads/writes the ONE per-user preference the web chat reads
 * too. A failed read or save ANSWERS the webview request with the error (never leaves it pending), so the
 * control can revert and show it. The read here THROWS (`fetchFailoverSettings`), never answers a made-up
 * default; and a save that went through is answered with the value just written when only the re-read fails,
 * so the control never flips back to OFF after a successful save.
 */
export async function handleFailoverMessage(msg: BrainInbound, env: SurfaceHandlerEnv): Promise<boolean> {
  if (msg.type !== "failover.get" && msg.type !== "failover.set") return false;
  try {
    if (msg.type === "failover.set") {
      const patch = failoverPatchOf(msg);
      await writeFailoverSettings(env.ctx.secrets, patch);
      try {
        env.respond(msg.id, true, await fetchFailoverSettings(env.ctx.secrets));
      } catch (readError) {
        logLine(`[failover] saved, but the re-read failed; answering with the value just written: ${messageOf(readError)}`);
        env.respond(msg.id, true, applyFailoverPatch(patch));
      }
    } else {
      env.respond(msg.id, true, await fetchFailoverSettings(env.ctx.secrets));
    }
  } catch (error) {
    env.respond(msg.id, false, undefined, messageOf(error));
  }
  return true;
}
