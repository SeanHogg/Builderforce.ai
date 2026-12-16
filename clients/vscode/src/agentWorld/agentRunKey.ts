/**
 * How the editor names a run's agent on the Agent World protocol, and back: the ONE pair both the host (sources, the ask
 * port) and the webview (the world's Pause chip) read. No imports, so the webview bundles it without the host's modules.
 */

/** A chat's run key is positive (the saved chat's id); a sub-agent's is its own (not a chat). */
export const runAgentId = (runKey: number): string => (runKey > 0 ? `chat:${runKey}` : `child:${runKey}`);

/** The run key `runAgentId` named (`chat:7`, `child:-2`); undefined for any other agent (a named or native one). */
export function runKeyOfAgent(agentId: string): number | undefined {
  const match = /^(?:chat|child):(-?\d+)$/.exec(agentId);
  if (match?.[1] === undefined) return undefined;
  const key = Number(match[1]);
  return Number.isSafeInteger(key) ? key : undefined;
}
