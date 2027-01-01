import type { SpawnSpec } from "./launchCommand";

/** One local ACP agent as configured: what to look for on PATH and what to run. Data only. */
export interface LocalAgentDefinition {
  id: string;
  label: string;
  /** The executable whose presence on PATH means the agent's own CLI is installed (also named in the sign-in remedy). */
  detectBin: string;
  /** Standard install path relative to the home directory, tried after PATH. */
  homeBin?: string;
  launch: { command: string; args: string[] };
  /** Extra environment for the process, over the editor's own. */
  env: Record<string, string>;
}

/** An agent ready to spawn: its launch command resolved to a file on this machine. */
export interface ResolvedLocalAgent {
  id: string;
  label: string;
  detectBin: string;
  /** Where its own CLI was found: it may not be on PATH (`homeBin`). */
  executable?: string;
  spawn: SpawnSpec;
  env: Record<string, string>;
}

/** The id of the agent that is the BuilderForce runtime itself (`<acpCommand> acp`). */
export const BUILDERFORCE_AGENT_ID = "builderforce";
