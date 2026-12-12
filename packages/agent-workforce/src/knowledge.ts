/**
 * The workforce's shared knowledge: what agents learned, drafted and decided, kept as records with provenance (the
 * source items behind them), a confidence, the usage permissions of those sources, and an expiry from their retention.
 * Every agent reads the organisation's records; a record written to an agent's own `memory` namespace stays its own.
 *
 * Retrieval is keyword scoring over title and body — enough for a workforce's working set and deterministic in tests;
 * BuilderForce Memory's vector index is the durable store a host can put behind the same interface. Knowledge is for
 * retrieval only: `train` is carried so a later consumer can refuse to train on a record whose sources forbid it.
 */

export const ORG_NAMESPACE = "org";

export type KnowledgeKind = "finding" | "opportunity" | "draft" | "decision" | "lead" | "requirement" | "note";
export const KNOWLEDGE_KINDS: readonly KnowledgeKind[] = ["finding", "opportunity", "draft", "decision", "lead", "requirement", "note"];

export interface KnowledgeSourceRef {
  sourceId: string;
  itemId: string;
  url?: string;
}

export interface KnowledgeRecord {
  id: string;
  namespace: string;
  kind: KnowledgeKind;
  title: string;
  body: string;
  author: string;
  sources: KnowledgeSourceRef[];
  /** 0–1: how well the sources support it. */
  confidence: number;
  createdAt: number;
  /** From the shortest retention of its sources; absent when it rests on none. */
  expiresAt?: number;
  /** May inform commercial actions: every source allows it (a record on no source is the workforce's own work). */
  commercial: boolean;
  /** May train a model: every source allows it. */
  train: boolean;
  /** Built on test fixtures, not live data: shown as such everywhere it is read. */
  fixture: boolean;
}

export interface KnowledgeQuery {
  text?: string;
  kind?: KnowledgeKind;
  /** The asking agent's own namespace, read beside the organisation's. */
  namespace?: string;
  limit?: number;
}

const words = (value: string) => value.toLowerCase().match(/[a-z0-9]+/g) ?? [];

export function createKnowledgeStore(options: { now?: () => number; newId?: () => string } = {}) {
  const now = options.now ?? Date.now;
  let counter = 0;
  const newId = options.newId ?? (() => `k-${++counter}`);
  let records: KnowledgeRecord[] = [];

  const live = (at = now()) => records.filter((record) => record.expiresAt === undefined || record.expiresAt > at);

  return {
    write(record: Omit<KnowledgeRecord, "id" | "createdAt">): KnowledgeRecord {
      const stored: KnowledgeRecord = { ...record, id: newId(), createdAt: now() };
      records.push(stored);
      return stored;
    },
    search(query: KnowledgeQuery = {}): KnowledgeRecord[] {
      const terms = words(query.text ?? "");
      const visible = live().filter((record) => record.namespace === ORG_NAMESPACE || record.namespace === query.namespace);
      const scored = visible
        .filter((record) => !query.kind || record.kind === query.kind)
        .map((record) => {
          const haystack = new Set(words(`${record.title} ${record.body}`));
          return { record, score: terms.length === 0 ? 1 : terms.filter((term) => haystack.has(term)).length };
        })
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score || b.record.createdAt - a.record.createdAt);
      return scored.slice(0, query.limit ?? 10).map((entry) => entry.record);
    },
    get: (id: string) => records.find((record) => record.id === id),
    all: (): readonly KnowledgeRecord[] => live(),
    /** Drop every record past its retention; returns how many went. */
    purgeExpired(at = now()): number {
      const before = records.length;
      records = live(at);
      return before - records.length;
    },
    snapshot: (): KnowledgeRecord[] => records.map((record) => ({ ...record, sources: [...record.sources] })),
    restore(saved: readonly KnowledgeRecord[]): void {
      records = saved.map((record) => ({ ...record, sources: [...record.sources] }));
      counter = Math.max(counter, ...records.map((record) => Number(/^k-(\d+)$/.exec(record.id)?.[1] ?? 0)));
    },
  };
}

export type KnowledgeStore = ReturnType<typeof createKnowledgeStore>;

/** One fact an agent keeps for itself. */
export interface AgentMemoryFact {
  title: string;
  body: string;
  kind?: KnowledgeKind;
}

/** One fact recalled from an agent's own memory. */
export interface AgentMemoryEntry {
  id: string;
  title: string;
  body: string;
  fixture?: boolean;
}

/**
 * ONE agent's own memory, keyed by the agent's id (never by what a model names). A workforce connected to
 * builderforce.ai backs it with the platform's agent-scoped memory; offline it is the host's knowledge store,
 * in the agent's declared `memory` namespace ({@link createHostAgentMemory}).
 */
export interface AgentMemoryPort {
  recall(agentId: string, query: string, limit?: number): Promise<readonly AgentMemoryEntry[]>;
  remember(agentId: string, fact: AgentMemoryFact): Promise<{ id: string }>;
}

/** The host-backed {@link AgentMemoryPort}: the workforce's own knowledge store, in each agent's `memory` namespace. */
export function createHostAgentMemory(store: KnowledgeStore, namespaceOf: (agentId: string) => string | undefined): AgentMemoryPort {
  return {
    async recall(agentId, query, limit = 5) {
      const namespace = namespaceOf(agentId);
      if (!namespace) return [];
      return store
        // `search` reads the organisation's records beside the namespace's: rank them all, keep the agent's own.
        .search({ text: query, namespace, limit: store.all().length })
        .filter((record) => record.namespace === namespace)
        .slice(0, limit)
        .map((record) => ({ id: record.id, title: record.title, body: record.body, ...(record.fixture ? { fixture: true } : {}) }));
    },
    async remember(agentId, fact) {
      const namespace = namespaceOf(agentId);
      if (!namespace) throw new Error(`Agent "${agentId}" declares no memory namespace.`);
      // A fact on no source is the agent's own work: free to inform commercial actions and training, not fixture data.
      const record = store.write({ namespace, kind: fact.kind ?? "note", title: fact.title, body: fact.body, author: agentId, sources: [], confidence: 1, commercial: true, train: true, fixture: false });
      return { id: record.id };
    },
  };
}
