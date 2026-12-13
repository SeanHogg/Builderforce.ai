import { BUILDERFORCE_AGENT_ID, type LocalAgentDefinition } from "./localAgentTypes";

/** The ACP adapters published for CLIs that do not speak ACP themselves are run with `npx -y`, so they need no separate install. */
const NPX = "npx";

/**
 * The built-in local agents, as DATA. `acpCommand` is the (machine-scoped) `builderforce.agentRuntime.acpCommand` setting, read by the
 * caller at the moment of the lookup, so a changed setting applies the next time the catalog is read.
 */
export function builtInAgents(acpCommand: string, runtimeLabel = "BuilderForce runtime"): LocalAgentDefinition[] {
  return [
    { id: BUILDERFORCE_AGENT_ID, label: runtimeLabel, detectBin: acpCommand, launch: { command: acpCommand, args: ["acp"] }, env: {} },
    { id: "claude-code", label: "Claude Code", detectBin: "claude", launch: { command: NPX, args: ["-y", "@zed-industries/claude-code-acp"] }, env: {} },
    { id: "codex", label: "Codex", detectBin: "codex", launch: { command: NPX, args: ["-y", "@agentclientprotocol/codex-acp"] }, env: {} },
    { id: "kimi", label: "Kimi", detectBin: "kimi", launch: { command: "kimi", args: ["acp"] }, env: {} },
    { id: "grok", label: "Grok", detectBin: "grok", homeBin: ".grok/bin/grok", launch: { command: "grok", args: ["agent", "stdio"] }, env: {} },
    { id: "gemini", label: "Gemini CLI", detectBin: "gemini", launch: { command: "gemini", args: ["--experimental-acp"] }, env: {} },
  ];
}
