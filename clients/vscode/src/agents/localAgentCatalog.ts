import { LOCAL_AGENT_CATALOG } from "@builderforce/local-agent-catalog";
import { BUILDERFORCE_AGENT_ID, type LocalAgentDefinition } from "./localAgentTypes";

/**
 * The built-in local agents: the BuilderForce runtime first, then the shared catalog (`@builderforce/local-agent-catalog`, the one
 * list agent-runtime launches from too). `acpCommand` is the (machine-scoped) `builderforce.agentRuntime.acpCommand` setting, read by
 * the caller at the moment of the lookup, so a changed setting applies the next time the catalog is read.
 */
export function builtInAgents(acpCommand: string, runtimeLabel = "BuilderForce runtime"): LocalAgentDefinition[] {
  return [
    { id: BUILDERFORCE_AGENT_ID, label: runtimeLabel, detectBin: acpCommand, launch: { command: acpCommand, args: ["acp"] }, env: {} },
    // Each definition owns its mutable args and env so overrides cannot change the shared catalog.
    ...LOCAL_AGENT_CATALOG.map((a) => ({
      id: a.id,
      label: a.label,
      detectBin: a.detectBin,
      ...(a.homeBin ? { homeBin: a.homeBin } : {}),
      launch: { command: a.launch.command, args: [...a.launch.args] },
      env: {},
    })),
  ];
}
