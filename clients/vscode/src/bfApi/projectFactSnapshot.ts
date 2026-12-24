import type { ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";
import { bm25Search, contentTokens, relevancePredicate } from "@seanhogg/builderforce-memory/retrieval";
import type { EntityDestination } from "@builderforce/local-first";

const NAME = "facts";
const MAX_CACHED_FACTS = 256;

export interface ProjectFact {
  key: string;
  content: string;
}

export interface ProjectFactMeta {
  chatId?: number;
  fileAnchors?: Array<{ path: string }>;
  sourceRunId?: string;
}

export interface ProjectFactChange {
  key: string;
  content: string | null;
  meta?: ProjectFactMeta;
  changedAt: string;
  id: string;
}

interface FactSnapshot {
  cached: ProjectFact[];
  pending: ProjectFactChange[];
  /** Project destination confirmed by a successful authenticated fact read. */
  destination?: EntityDestination;
}

export interface FactSnapshotScope {
  key: string;
  store: ProjectDataSnapshots;
  destination?: EntityDestination;
}

const empty = (): FactSnapshot => ({ cached: [], pending: [] });

export async function readProjectFactSnapshot(scope: FactSnapshotScope | undefined): Promise<FactSnapshot> {
  return (await scope?.store.read<FactSnapshot>(scope.key, NAME).catch(() => undefined)) ?? empty();
}

/** Merge the journal's scoped projection into offline reads without another durable copy. */
export async function readOfflineProjectFacts(scope: FactSnapshotScope | undefined): Promise<FactSnapshot> {
  const snapshot = await readProjectFactSnapshot(scope);
  const destination = scope?.destination ?? snapshot.destination;
  if (!destination || !scope?.store.syncedFacts) return snapshot;
  const projected = await scope.store.syncedFacts(destination).catch(() => []);
  const cached = new Map(snapshot.cached.map((fact) => [fact.key, fact]));
  for (const { key, content } of projected) {
    cached.delete(key);
    if (content !== null) cached.set(key, { key, content });
  }
  return { ...snapshot, cached: [...cached.values()] };
}

export async function cacheProjectFacts(scope: FactSnapshotScope | undefined, facts: readonly ProjectFact[]): Promise<void> {
  if (facts.length === 0 && !scope?.destination) return;
  await scope?.store.update<FactSnapshot>(scope.key, NAME, (previous = empty()) => ({
    ...previous,
    ...(scope.destination ? { destination: scope.destination } : {}),
    cached: [...new Map([...previous.cached, ...facts].map((fact) => [fact.key, fact])).values()].slice(-MAX_CACHED_FACTS),
  })).catch(() => {});
}

export async function stageProjectFact(scope: FactSnapshotScope, change: ProjectFactChange): Promise<boolean> {
  try {
    await scope.store.update<FactSnapshot>(scope.key, NAME, (previous = empty()) => ({
      ...previous,
      pending: [...previous.pending.filter((fact) => fact.key !== change.key), change],
    }));
    return true;
  } catch {
    return false;
  }
}

export async function settleProjectFact(scope: FactSnapshotScope | undefined, change: ProjectFactChange): Promise<void> {
  await scope?.store.update<FactSnapshot>(scope.key, NAME, (previous = empty()) => ({
    ...previous,
    cached: [
      ...previous.cached.filter((row) => row.key !== change.key),
      ...(change.content === null ? [] : [{ key: change.key, content: change.content }]),
    ].slice(-MAX_CACHED_FACTS),
    pending: previous.pending.filter((row) => row.id !== change.id),
  })).catch(() => {});
}

export async function discardProjectFact(scope: FactSnapshotScope, id: string): Promise<void> {
  await scope.store.update<FactSnapshot>(scope.key, NAME, (previous = empty()) => ({
    ...previous, pending: previous.pending.filter((row) => row.id !== id),
  })).catch(() => {});
}

export function recallFactSnapshot(snapshot: FactSnapshot, query: string | undefined, limit: number): ProjectFact[] {
  if (limit <= 0) return [];
  const facts = new Map(snapshot.cached.map((fact) => [fact.key, fact]));
  for (const change of snapshot.pending) {
    facts.delete(change.key);
    if (change.content !== null) facts.set(change.key, { key: change.key, content: change.content });
  }
  if (!query?.trim()) return [...facts.values()].reverse().slice(0, limit);
  // Index only eligible facts so weak matches neither skew BM25 statistics nor consume result slots.
  const relevant = relevancePredicate<string>(query, { text: text => text });
  const candidates = [];
  for (const { key, content } of facts.values()) {
    const text = `${key} ${content}`;
    if (relevant(text)) candidates.push({ id: key, text });
  }
  return bm25Search(query, candidates, { tokenize: contentTokens })
    .slice(0, limit).map(({ id }) => facts.get(id)!);
}

/** Pending edits mask server copies without losing the server's ranking of unaffected keys. */
export function overlayPendingProjectFacts(snapshot: FactSnapshot, facts: readonly ProjectFact[], query: string | undefined, limit: number): ProjectFact[] {
  if (snapshot.pending.length === 0) return facts.slice(0, limit);
  const keys = new Set(snapshot.pending.map((fact) => fact.key));
  return [
    ...recallFactSnapshot({ cached: [], pending: snapshot.pending }, query, limit),
    ...facts.filter((fact) => !keys.has(fact.key)),
  ].slice(0, limit);
}
