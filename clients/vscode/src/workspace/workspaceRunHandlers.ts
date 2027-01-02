import { routeRunAutoApprove, routeRunConfirm, routeRunPause, routeRunSteer, routeRunStart, routeRunStop } from "../agents/runVerbRouter";
import { openAgentSettings } from "../agents/openAgentSettings";
import { localAgentServices } from "../agents/localAgentServices";
import { writeAgentFlow } from "../agents/agentFlowSettings";
import { logLine } from "../diagnostics/errorReporter";
import { hostAttachmentIngress } from "../host/hostIngress";
import { messageOf } from "../shared/messageOf";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/** The workspace surface's run verbs and the agents they run with: all are the host-owned loop's. Returns whether `msg` was one of them. */
export function handleRunMessage(msg: BrainInbound, { ctx, hooks }: SurfaceHandlerEnv): boolean {
  switch (msg.type) {
    // The run verbs, forwarded to the host-owned loop. `run.start` is fire-and-forget
    // here: the host answers with `run.settled` / `run.failed` when the loop ends,
    // which can be minutes later — far past any request timeout.
    case "run.start":
      routeRunStart(msg.run, hooks);
      return true;
    case "run.stop":
      routeRunStop(msg.chatId, hooks);
      return true;
    case "run.pause":
      routeRunPause(msg.chatId, msg.paused === true, hooks);
      return true;
    case "run.confirm":
      routeRunConfirm(msg.chatId, msg.ok === true, hooks);
      return true;
    // The composer's local-agent picker: register one in the settings, or look for newly installed ones (the registry's change re-pushes init).
    case "localAgents.manage":
      void openAgentSettings();
      return true;
    case "localAgents.refresh":
      localAgentServices(ctx).registry.refresh();
      return true;
    // The composer's Agents menu: persist the policy; the setting's change re-pushes `init` (extension.ts), so every surface agrees.
    case "agentFlow.set":
      void writeAgentFlow(msg.policy).catch((error) => logLine(`[agent flow] could not save the policy: ${messageOf(error)}`));
      return true;
    case "run.steer":
      routeRunSteer(msg, hooks, (text, files) => hostAttachmentIngress(ctx.secrets).withInlined(text, files));
      return true;
    case "run.clearError":
      if (typeof msg.chatId === "number") hooks.runHost?.clearError(msg.chatId);
      return true;
    case "run.resync":
      if (typeof msg.chatId === "number") hooks.runHost?.resync(msg.chatId);
      return true;
    // A dismiss, or the ack of a run the webview resumed through the composer: ONE idempotent journal write.
    case "run.acknowledgeInterrupted":
      if (typeof msg.runId === "string") void hooks.runHost?.acknowledgeInterrupted?.(msg.runId);
      return true;
    // Scoped to the chat the surface is showing: several chats run at once out in the
    // host, and a switch flipped in one must not answer a confirm parked in another.
    case "run.autoApprove":
      routeRunAutoApprove(msg.chatId, msg.on === true, hooks);
      return true;
    default:
      return false;
  }
}
