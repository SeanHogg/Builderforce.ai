/** The `session_delta` workspace tool: its model-facing contract and argument validation. The host supplies the computation. */

export interface SessionDeltaArgs {
  base?: string;
  paths?: string[];
  analyzers?: boolean;
}

/** The host's session delta (the VS Code host: `computeSessionDelta`). */
export type SessionDeltaHost = (root: string, args: SessionDeltaArgs) => Promise<unknown>;

export const SESSION_DELTA_MAX_BASE = 200;
export const SESSION_DELTA_MAX_PATHS = 500;

export const SESSION_DELTA_DESCRIPTION =
  "After editing, before finishing: lists the findings (cycles, duplication, unused code, type errors, layer violations, ...) that YOUR changes introduced versus a baseline, in the files you touched; fix them, then call again.";

export const SESSION_DELTA_SCHEMA = {
  type: "object",
  properties: {
    base: { type: "string", maxLength: SESSION_DELTA_MAX_BASE, description: "Git ref to compare against (default HEAD)" },
    paths: { type: "array", maxItems: SESSION_DELTA_MAX_PATHS, items: { type: "string" }, description: "Files you touched (default: every changed file)" },
    analyzers: { type: "boolean", description: "Run the heavier analyzers too (default true)" },
  },
};

export function validateSessionDeltaArgs(args: Record<string, unknown>): SessionDeltaArgs {
  const { base, paths, analyzers } = args;
  if (base !== undefined && (typeof base !== "string" || !base || base.length > SESSION_DELTA_MAX_BASE || base.startsWith("-"))) {
    throw new Error(`base must be a git ref of at most ${SESSION_DELTA_MAX_BASE} characters that does not start with "-"`);
  }
  if (paths !== undefined && (!Array.isArray(paths) || paths.length > SESSION_DELTA_MAX_PATHS || !paths.every((p) => typeof p === "string" && p.length > 0))) {
    throw new Error(`paths must contain up to ${SESSION_DELTA_MAX_PATHS} non-empty strings`);
  }
  if (analyzers !== undefined && typeof analyzers !== "boolean") throw new Error("analyzers must be a boolean");
  return {
    ...(base !== undefined ? { base: base as string } : {}),
    ...(paths !== undefined ? { paths: paths as string[] } : {}),
    ...(analyzers !== undefined ? { analyzers: analyzers as boolean } : {}),
  };
}
