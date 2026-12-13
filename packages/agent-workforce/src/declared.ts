import { grantFingerprint } from "./grantApproval.js";
import { requestedGrants, type RequestedGrants } from "./grants.js";
import { declaresAgents, type WorkforceManifest } from "./org.js";

/**
 * "The manifest declares agents" for a host that holds the manifest as TEXT (Agent World convergence D7): the ONE reading
 * the web (`/launch`, the workforce tools), the VS Code `workspace_launch_app` tool and the API (session manifest, the
 * container's run spec, the schedule's declared grants) share, over `declaresAgents`. Unreadable or not JSON ⇒ none.
 */
export const parseManifestSource = (source: string | undefined | null): WorkforceManifest | undefined => {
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
  const manifest = parseManifestSource(source);
  return manifest !== undefined && declaresAgents(manifest);
}

/** The grant set a parsed manifest declares, stamped with its fingerprint; null when it declares no agents. */
export interface DeclaredGrants {
  grants: RequestedGrants;
  fingerprint: string;
}
export function declaredGrantsOfManifest(manifest: WorkforceManifest | null | undefined): DeclaredGrants | null {
  if (!manifest || !declaresAgents(manifest)) return null;
  const grants = requestedGrants(manifest);
  return { grants, fingerprint: grantFingerprint(grants) };
}

/** The ids of the agents a parsed manifest declares (record-valued entries of `agents`); none when absent. */
export function declaredAgentIdsOfManifest(manifest: WorkforceManifest | null | undefined): string[] {
  const agents = manifest?.agents;
  if (typeof agents !== "object" || agents === null || Array.isArray(agents)) return [];
  return Object.entries(agents).filter(([, agent]) => typeof agent === "object" && agent !== null && !Array.isArray(agent)).map(([id]) => id);
}

/** The ids of the agents the manifest source text declares (record-valued entries of `agents`); none when unreadable. */
export function declaredAgentIds(source: string | undefined | null): string[] {
  return declaredAgentIdsOfManifest(parseManifestSource(source));
}

/**
 * Whether a project's manifest FILES (path → text) declare agents: the first of `readPaths` (the host's manifest read order,
 * `MANIFEST_READ_PATHS`) that the project holds is the manifest.
 */
export function manifestFilesDeclareAgents(files: Readonly<Record<string, string>>, readPaths: readonly string[]): boolean {
  return manifestSourceDeclaresAgents(readPaths.map((path) => files[path]).find((text) => text !== undefined));
}
