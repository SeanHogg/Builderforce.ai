import type { WorkforceManifest } from "./org.js";

// Keep the launcher's manifest check independent of the runtime and canvas vocabulary.
export const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Whether the manifest declares any agent: the launcher's plugin shows the world only then. */
export function declaresAgents(manifest: WorkforceManifest): boolean {
  return isRecord(manifest.agents) && Object.values(manifest.agents).some(isRecord);
}
