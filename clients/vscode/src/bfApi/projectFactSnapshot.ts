import type { ProjectDataSnapshots } from "../localFirst/projectDataSnapshots";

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
}

export interface FactSnapshotScope {
  key: string;
  store: ProjectDataSnapshots;
}

const empty = (): FactSnapshot => ({ cached: [], pending: [] });

export async function readProjectFactSnapshot(scope: FactSnapshotScope | undefined): Promise<FactSnapshot> {
  return (await scope?.store.read<FactSnapshot>(scope.key, NAME).catch(() => undefined)) ?? empty();
}

export async function cacheProjectFacts(scope: FactSnapshotScope | undefined, facts: readonly ProjectFact[]): Promise<void> {
  if (facts.length === 0) return;
  await scope?.store.update<FactSnapshot>(scope.key, NAME, (previous = empty()) => ({
    ...previous,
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
    cached: [
      ...previous.cached.filter((row) => row.key !== change.key),
      ...(change.content === null ? [] : [{ key: change.key, content: change.content }]),
    ].slice(-MAX_CACHED_FACTS),
    pending: previous.pending.filter((row) => row.id !== change.id),
  })).catch(() => {});
}

export function recallFactSnapshot(snapshot: FactSnapshot, query: string | undefined, limit: number): ProjectFact[] {
  const facts = new Map(snapshot.cached.map((fact) => [fact.key, fact]));
  for (const change of snapshot.pending) {
    facts.delete(change.key);
    if (change.content !== null) facts.set(change.key, { key: change.key, content: change.content });
  }
  const terms = query?.toLowerCase().match(/[\p{L}\p{N}_-]+/gu) ?? [];
  return [...facts.values()].reverse()
    .map((fact) => {
      const text = `${fact.key} ${fact.content}`.toLowerCase();
      return { fact, rank: terms.filter((term) => text.includes(term)).length };
    })
    .filter(({ rank }) => terms.length === 0 || rank > 0)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map(({ fact }) => fact);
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
