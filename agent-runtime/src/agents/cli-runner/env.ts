import type { CliBackendConfig } from "../../config/types.js";

/** The child environment for a backend process: the host env plus the backend's `env`, minus its `clearEnv`. */
export function buildCliBackendEnv(
  backend: Pick<CliBackendConfig, "env" | "clearEnv">,
): NodeJS.ProcessEnv {
  const next: NodeJS.ProcessEnv = { ...process.env, ...backend.env };
  for (const key of backend.clearEnv ?? []) {
    delete next[key];
  }
  return next;
}
