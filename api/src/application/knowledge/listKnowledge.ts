/**
 * listKnowledge — the cached list reads of the knowledge API (PRD 38 §4.8):
 *
 *   scopes   GET …/knowledge/scopes        every reviewed root of the project
 *   facts    GET …/knowledge/facts?root=   the root's stored facts, with author and origin
 *
 * Both are cached through `getOrSetCached` keyed on the project's knowledge version — the
 * token every write bumps (`writeKnowledge`, `deleteKnowledgeFact`, any fact upsert), so
 * new data changes the key and nothing waits on a TTL. The facts read names the root's
 * sources exactly as the graph does (`currentPerception`) and reads their facts in ONE
 * store query; its key also carries the root's scope digest, so a new review or a new
 * commit of the linked repo is a new key.
 */
import { knowledgeReadKey } from './knowledgeReadKey';
import type { Extracted, StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { isPackRootId } from '@builderforce/agent-tools';
import { getOrSetCached, peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import { pathKey } from '../llm/projectFactsCodemap';
import { runBoundedPool } from '../runtime/boundedPool';
import { GRAPH_KV_TTL_SECONDS, currentPerception, perceptionOf, sourcePathsOf, type KnowledgeGraphDeps, type RootPerception } from './getKnowledgeGraph';
import type { KnowledgeScope } from './knowledgePorts';
import { ROOT_FAN_OUT } from './knowledgeRootBatches';

type ListDeps = Pick<KnowledgeGraphDeps, 'cacheEnv' | 'tenantId' | 'projectId' | 'store' | 'version'>;

export function knowledgeScopesCacheKey(tenantId: number, projectId: number, version: string): string {
  return `ks:v1:${tenantId}:${projectId}:${version}`;
}

export const knowledgeFactsCacheKey = knowledgeReadKey.bind(null, 'kf:v1');

/** A root as the scopes list shows it: an uploaded portable pack, or a reviewed folder. */
export type KnowledgeScopeKind = 'pack' | 'review';
export type KnowledgeScopeListing = KnowledgeScope & { kind: KnowledgeScopeKind };

/** `kind` is COMPUTED from the root id's host segment (never stored): `pack:` ⇒ pack. */
export const scopeKindOf = (rootId: string): KnowledgeScopeKind => (isPackRootId(rootId) ? 'pack' : 'review');

export async function listKnowledgeScopes(deps: ListDeps): Promise<KnowledgeScopeListing[]> {
  const key = knowledgeScopesCacheKey(deps.tenantId, deps.projectId, await deps.version());
  const scopes = await getOrSetCached(deps.cacheEnv, key, () => deps.store.scopes(), { kvTtlSeconds: GRAPH_KV_TTL_SECONDS });
  return scopes.map((s) => ({ ...s, kind: scopeKindOf(s.rootId) }));
}

/** The root's stored facts (`createdBy` + `origin` as recorded); null for an unknown root. */
export async function listKnowledgeFacts(deps: KnowledgeGraphDeps, rootId: string): Promise<StoredFact[] | null> {
  const root = await currentPerception(deps, rootId);
  if (!root) return null;
  const key = factsKeyOf(deps, rootId, root, await deps.version());
  return getOrSetCached(deps.cacheEnv, key, async () => deps.store.facts(sourcePathsOf(await root.perceive(), rootId)), {
    kvTtlSeconds: GRAPH_KV_TTL_SECONDS,
  });
}

const factsKeyOf = (deps: ListDeps, rootId: string, root: RootPerception, version: string): string =>
  knowledgeFactsCacheKey({ tenantId: deps.tenantId, projectId: deps.projectId, rootId, scopeDigest: root.scopeDigest, version });

/**
 * {@link listKnowledgeFacts} for many roots, over the SAME cache entries: the scopes, the linked repository and the
 * version are read once, the source rows a bounded batch of roots at a time (`eachRoot`), and every uncached root's facts in ONE
 * store query (it reads the project's anchored facts, at most `MAX_SCOPE_FACTS`, whichever paths it is given). A root
 * that is neither reviewed nor the linked repository is absent.
 */
export async function listKnowledgeFactsOfRoots(deps: KnowledgeGraphDeps, rootIds: readonly string[]): Promise<Map<string, StoredFact[]>> {
  const [scopes, linked, version] = await Promise.all([listKnowledgeScopes(deps), deps.repo.linked(), deps.version()]);
  const scopeOf = new Map(scopes.map((s) => [s.rootId, s] as const));
  const out = new Map<string, StoredFact[]>();
  const uncached: Array<{ rootId: string; key: string; root: RootPerception }> = [];
  await runBoundedPool([...new Set(rootIds)], { limit: ROOT_FAN_OUT }, async (rootId) => {
    const root = await perceptionOf(deps, rootId, scopeOf.get(rootId) ?? null, linked);
    if (!root) return;
    const key = factsKeyOf(deps, rootId, root, version);
    const cached = await peekCached<StoredFact[]>(deps.cacheEnv, key);
    if (!cached) uncached.push({ rootId, key, root });
    out.set(rootId, cached ?? []);
  });
  if (uncached.length === 0) return out;

  const paths = new Set<string>();
  const rootsOfPath = new Map<string, string[]>();
  const perceived = new Map(uncached.map((u) => [u.rootId, u.root] as const));
  const addPaths = async (rootId: string, readRoot?: () => Promise<Extracted[]>): Promise<void> => {
    for (const path of sourcePathsOf(await perceived.get(rootId)!.perceive(readRoot), rootId)) {
      paths.add(path);
      const roots = rootsOfPath.get(pathKey(path));
      if (roots) roots.push(rootId); else rootsOfPath.set(pathKey(path), [rootId]);
    }
  };
  const ids = [...perceived.keys()];
  if (deps.extracted.eachRoot) await deps.extracted.eachRoot(ids, (rootId, extracted) => addPaths(rootId, async () => extracted));
  else await runBoundedPool(ids, { limit: ROOT_FAN_OUT }, (rootId) => addPaths(rootId));
  // Each fact goes to every root one of its anchors names, in the store's order.
  for (const fact of await deps.store.facts(paths)) {
    for (const rootId of new Set(fact.fileAnchors.flatMap((a) => rootsOfPath.get(pathKey(a.path)) ?? []))) out.get(rootId)?.push(fact);
  }
  await runBoundedPool(uncached, { limit: ROOT_FAN_OUT }, ({ rootId, key }) =>
    setCached(deps.cacheEnv, key, out.get(rootId) ?? [], { kvTtlSeconds: GRAPH_KV_TTL_SECONDS }));
  return out;
}
