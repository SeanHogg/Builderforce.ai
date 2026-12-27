import type { LauncherPluginContext } from "@seanhogg/builderforce-webcontainers/launcher/server";
import { declaresAgents } from "@builderforce/agent-workforce/agent-presence";

/** Every page receives this entry. Only a manifest with agents needs the workforce runtime.
 * The plugin rechecks the current manifest after the asynchronous module load. */
export async function activate(context: LauncherPluginContext): Promise<void> {
  if (context.signal.aborted || !declaresAgents(context.manifest)) return;
  const plugin = await import("./plugin");
  if (!context.signal.aborted) await plugin.activate(context);
}
