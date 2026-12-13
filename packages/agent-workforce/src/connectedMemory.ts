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
import { clipText } from "@builderforce/spend-contract";
import type { FetchJson } from "./fetchJson.js";
import { createHostAgentMemory, type AgentMemoryEntry, type AgentMemoryFact, type AgentMemoryPort, type KnowledgeStore } from "./knowledge.js";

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

/** Whether a host's untyped `memory` service is an {@link AgentMemoryClient} (the runtime does not know this package's types). */
export function isAgentMemoryClient(value: unknown): value is AgentMemoryClient {
  const candidate = value as Partial<AgentMemoryClient> | null | undefined;
  return !!candidate && typeof candidate.recall === "function" && typeof candidate.remember === "function" && typeof candidate.forget === "function";
}

export interface AgentMemoryHttpOptions {
  /** The host's ONE authenticated transport (shared with the workforce's checkpoints and inbox). */
  fetchJson: FetchJson;
}

const MEMORY_PATH = "/api/workforce/memory";

/**
 * The {@link AgentMemoryClient} over `/api/workforce/memory`. A non-2xx answer THROWS, so the connected adapter reports
 * it and falls back to the host store.
 */
export function createAgentMemoryHttpClient({ fetchJson }: AgentMemoryHttpOptions): AgentMemoryClient {
  const query = (who: AgentMemoryKey, extra: Record<string, string> = {}) => new URLSearchParams({ scope: who.scope, agent: who.agentId, ...extra }).toString();
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const answer = await fetchJson(path, {
      method,
      ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    if (answer.status < 200 || answer.status >= 300) throw new Error(`Agent memory ${method} failed (${answer.status}).`);
    return answer.body as T;
  }
  return {
    async recall(who, text, limit) {
      const answer = await call<{ entries: AgentMemoryEntry[] }>("GET", `${MEMORY_PATH}?${query(who, { q: text, ...(limit !== undefined ? { limit: String(limit) } : {}) })}`);
      return answer.entries;
    },
    remember: (who, fact) => call<{ id: string }>("POST", MEMORY_PATH, { scope: who.scope, agent: who.agentId, title: fact.title, body: fact.body, ...(fact.kind ? { kind: fact.kind } : {}) }),
    async forget(who, id) {
      return (await call<{ deleted: boolean }>("DELETE", `${MEMORY_PATH}?${query(who, { id })}`)).deleted;
    },
  };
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

export interface WorkforceMemoryOptions {
  /** A memory port the host injected (`WorkforceDeps.memory`): used as is. */
  injected?: AgentMemoryPort | undefined;
  /** The signed-in host's platform client and the scope qualifying it. */
  client?: AgentMemoryClient | undefined;
  scope: string;
  /** The workforce's knowledge store and each agent's declared memory namespace: the host-backed fallback. */
  knowledge: KnowledgeStore;
  namespaceOf(agentId: string): string | undefined;
  /** Whether `agentId` is an agent of this workforce (a recall for any other is empty). */
  isAgent(agentId: string): boolean;
  /** Told of every failed platform call: the workforce turns it into a `runtime.error` event. */
  onError(agentId: string, reason: string): void;
}

/**
 * The workforce's memory: the injected port, else the platform's (`client`) with the host store as its fallback, else the host
 * store alone. `rememberPrivate` mirrors an agent's private knowledge write to the platform memory (a connected workforce only).
 */
export function createWorkforceMemory(options: WorkforceMemoryOptions): WorkforceMemory {
  const host = createHostAgentMemory(options.knowledge, options.namespaceOf);
  const report = (error: unknown, detail: { operation: string; agentId: string }) =>
    options.onError(detail.agentId, `${detail.operation}: ${error instanceof Error ? error.message : String(error)}`);
  const connected = options.client ? createConnectedAgentMemory({ client: options.client, scope: options.scope, fallback: host, report }) : undefined;
  const memory = options.injected ?? connected ?? host;
  /** What an agent's own memory recalls for a task, as recall lines; a memory that cannot be read is reported and the run goes on without it. */
  async function recallLines(agentId: string | undefined, query: string): Promise<string[]> {
    if (!agentId || !options.isAgent(agentId)) return [];
    try {
      return (await memory.recall(agentId, query, 5)).map((entry) => `[memory ${entry.id}] ${entry.title} — ${clipText(entry.body, 400)}${entry.fixture ? " (fixture data)" : ""}`);
    } catch (error) {
      options.onError(agentId, error instanceof Error ? error.message : String(error));
      return [];
    }
  }
  const mirror = connected && !options.injected ? connected : undefined;
  return {
    memory,
    recallLines,
    ...(mirror ? { rememberPrivate: (agentId: string, fact: AgentMemoryFact) => void mirror.remember(agentId, fact).catch((error: unknown) => report(error, { operation: "remember", agentId })) } : {}),
  };
}

export interface WorkforceMemory {
  memory: AgentMemoryPort;
  recallLines(agentId: string | undefined, query: string): Promise<string[]>;
  rememberPrivate?: (agentId: string, fact: AgentMemoryFact) => void;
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
