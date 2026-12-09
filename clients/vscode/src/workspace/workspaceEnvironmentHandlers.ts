import { launcherEnvironments, type LauncherEnvironments } from "../composerCommands/launcherEnvironments";
import { LAUNCHER_ENVIRONMENTS_FRAME, isLauncherEnvironmentCommand, type LauncherEnvironmentsFrame } from "../panels/bridgeProtocol";
import { messageOf } from "../shared/messageOf";
import type { BrainInbound, SurfaceHandlerEnv } from "./workspaceSurfaceTypes";

/** The frame every surface is sent: every running launcher's environment, whole. */
export function launcherEnvironmentsFrame(registry: LauncherEnvironments = launcherEnvironments): LauncherEnvironmentsFrame {
  return { type: LAUNCHER_ENVIRONMENTS_FRAME, environments: registry.entries() };
}

/**
 * The canvas Environments panel's launcher messages: `environments.sync` answers with the current frame (a panel that
 * opened after the last change still sees every run), `environments.command` runs one command against a launcher's
 * runtime and answers the webview request (a failure answers with its error). Returns whether `msg` was one of them.
 */
export async function handleEnvironmentMessage(
  msg: BrainInbound,
  env: SurfaceHandlerEnv,
  registry: LauncherEnvironments = launcherEnvironments,
): Promise<boolean> {
  switch (msg.type) {
    case "environments.sync":
      env.post(launcherEnvironmentsFrame(registry));
      return true;
    case "environments.command": {
      const req = msg as BrainInbound & { envId?: unknown; command?: unknown; serviceId?: unknown };
      try {
        if (typeof req.envId !== "string" || !isLauncherEnvironmentCommand(req.command)) throw new Error(registry.notACommand());
        await registry.command(req.envId, req.command, typeof req.serviceId === "string" ? req.serviceId : undefined);
        env.respond(msg.id, true, true);
      } catch (error) {
        env.respond(msg.id, false, undefined, messageOf(error));
      }
      return true;
    }
    default:
      return false;
  }
}
