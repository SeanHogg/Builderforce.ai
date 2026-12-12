/**
 * An agent's own memory on the PLATFORM (WC-G021): `agent_memory`, scope `agent`, reached through a narrow client the
 * connected host supplies (`AgentMemoryClient`). The workforce's memory port, backed by that client when the host is
 * signed in, with the host-backed store ({@link createHostAgentMemory}) kept for offline use.
 *
 * - The client keys every call by the workspace scope (the project/application) AND the manifest agent id; the PLATFORM
 *   qualifies the stored ref from the two, so two apps' `writer` agents never share memory.
 * - No client ⇒ the fallback, silently (that is the offline mode, not a failure).
 * - A call that FAILS is reported (`report`, which the workforce turns into a `runtime.error` event) and answered from the
 *   fallback, so a run goes on; nothing is queued or synced behind the person's back.
 */
import type { AgentMemoryEntry, AgentMemoryFact, AgentMemoryPort } from "./knowledge.js";

/** Whose memory: the workspace scope (project/application) and the manifest agent id inside it. */
export interface AgentMemoryKey {
  scope: string;
  agentId: string;
}

/** The platform's agent-scoped memory, as the workforce needs it. A fact's `id` is what `forget` takes. */
export interface AgentMemoryClient {
  recall(who: AgentMemoryKey, query: string, limit?: number): Promise<readonly AgentMemoryEntry[]>;
  remember(who: AgentMemoryKey, fact: AgentMemoryFact): Promise<{ id: string }>;
  forget(who: AgentMemoryKey, id: string): Promise<boolean>;
}

/** The workforce's memory port plus the forget the platform store supports. */
export interface ConnectedAgentMemory extends AgentMemoryPort {
  /** Forget one fact; the host-backed store has no forget, so offline (or after a failure) it is `false`. */
  forget(agentId: string, id: string): Promise<boolean>;
}

export interface ConnectedAgentMemoryOptions {
  /** The connected host's client; absent ⇒ every call goes to the fallback. */
  client?: AgentMemoryClient | undefined;
  /** The workspace scope the agents' memory is qualified by. */
  scope: string;
  /** The host-backed store: offline use, and what answers a call that failed. */
  fallback: AgentMemoryPort;
  /** Told of every failed platform call (never swallowed). */
  report(error: unknown, detail: { operation: "recall" | "remember" | "forget"; agentId: string }): void;
}

export function createConnectedAgentMemory(options: ConnectedAgentMemoryOptions): ConnectedAgentMemory {
  const { client, scope, fallback, report } = options;
  const keyOf = (agentId: string): AgentMemoryKey => ({ scope, agentId });
  return {
    async recall(agentId, query, limit) {
      if (!client) return fallback.recall(agentId, query, limit);
      try {
        return await client.recall(keyOf(agentId), query, limit);
      } catch (error) {
        report(error, { operation: "recall", agentId });
        return fallback.recall(agentId, query, limit);
      }
    },
    async remember(agentId, fact) {
      if (!client) return fallback.remember(agentId, fact);
      try {
        return await client.remember(keyOf(agentId), fact);
      } catch (error) {
        report(error, { operation: "remember", agentId });
        return fallback.remember(agentId, fact);
      }
    },
    async forget(agentId, id) {
      if (!client) return false;
      try {
        return await client.forget(keyOf(agentId), id);
      } catch (error) {
        report(error, { operation: "forget", agentId });
        return false;
      }
    },
  };
}
