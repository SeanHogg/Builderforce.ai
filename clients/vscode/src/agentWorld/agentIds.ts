/**
 * How the host names an agent on the protocol, ONE spelling for every adapter. A chat's run key is positive (the saved
 * chat's id); a sub-agent's run key is its own (not a chat), so the two never collide. A named agent that has no run key
 * (the native chat participant's own sub-agents, asked about through `confirmToolCall`) is named by its name.
 */
export const runAgentId = (runKey: number): string => (runKey > 0 ? `chat:${runKey}` : `child:${runKey}`);

/** The native `@builderforce` chat participant's own turn. */
export const NATIVE_AGENT_ID = "native";

/** An agent known only by name (a sub-agent the native view's approval modal names). */
export const namedAgentId = (name: string): string => `agent:${name}`;
