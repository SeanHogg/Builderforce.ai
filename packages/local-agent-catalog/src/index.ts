/** One local ACP agent: what to look for on PATH and how to launch it as an ACP server. Data only. */
export interface LocalAgentCatalogEntry {
  readonly id: string;
  readonly label: string;
  readonly detectBin: string;
  /** A path under the user's home directory to try when `detectBin` is not on PATH. */
  readonly homeBin?: string;
  readonly launch: { readonly command: string; readonly args: readonly string[] };
}

/** ACP adapters for CLIs that don't speak ACP themselves run through `npx -y`, so they need no separate install. */
const NPX = "npx";

/**
 * The third-party local agents both the VSIX and agent-runtime run. The BuilderForce runtime itself is not listed:
 * each host adds it, because its command comes from host settings.
 */
export const LOCAL_AGENT_CATALOG: readonly LocalAgentCatalogEntry[] = [
  { id: "claude-code", label: "Claude Code", detectBin: "claude", launch: { command: NPX, args: ["-y", "@zed-industries/claude-code-acp"] } },
  { id: "codex", label: "Codex", detectBin: "codex", launch: { command: NPX, args: ["-y", "@agentclientprotocol/codex-acp"] } },
  { id: "kimi", label: "Kimi", detectBin: "kimi", launch: { command: "kimi", args: ["acp"] } },
  { id: "grok", label: "Grok", detectBin: "grok", homeBin: ".grok/bin/grok", launch: { command: "grok", args: ["agent", "stdio"] } },
  { id: "gemini", label: "Gemini CLI", detectBin: "gemini", launch: { command: "gemini", args: ["--experimental-acp"] } },
];

export function findLocalAgent(id: string): LocalAgentCatalogEntry | undefined {
  return LOCAL_AGENT_CATALOG.find((a) => a.id === id);
}
