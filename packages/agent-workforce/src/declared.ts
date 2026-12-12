import { declaresAgents, type WorkforceManifest } from "./org.js";

/**
 * "The manifest declares agents" for a host that holds the manifest as TEXT (Agent World convergence D7): the ONE reading
 * the web (`/launch`, the workforce tools) and the VS Code `workspace_launch_app` tool share, over `declaresAgents`.
 * Unreadable or not JSON ⇒ none.
 */
const parsed = (source: string | undefined | null): WorkforceManifest | undefined => {
  if (source === undefined || source === null) return undefined;
  try {
    const value: unknown = JSON.parse(source);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as WorkforceManifest) : undefined;
  } catch {
    // Not JSON: a manifest that cannot be read declares nothing here; the host's own manifest validation reports why.
    return undefined;
  }
};

/** Whether the manifest source text declares any agent. */
export function manifestSourceDeclaresAgents(source: string | undefined | null): boolean {
  const manifest = parsed(source);
  return manifest !== undefined && declaresAgents(manifest);
}

/** The ids of the agents the manifest source text declares (record-valued entries of `agents`); none when unreadable. */
export function declaredAgentIds(source: string | undefined | null): string[] {
  const agents = parsed(source)?.agents;
  if (typeof agents !== "object" || agents === null || Array.isArray(agents)) return [];
  return Object.entries(agents).filter(([, agent]) => typeof agent === "object" && agent !== null && !Array.isArray(agent)).map(([id]) => id);
}
