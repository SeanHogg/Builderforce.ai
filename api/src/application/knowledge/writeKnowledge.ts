/**
 * writeKnowledge — the ONE writer of stored knowledge (PRD 38 §4.2): facts, relations,
 * a scope's digest and stale marks, for one (tenant, project), in one bounded call.
 *
 *   • facts      reuse `upsertProjectFacts` (the platform's one fact upsert, in multi-row statements: replace by key,
 *                embedding, provenance, anchor hash stamping). Knowledge facts never run
 *                its single-subject anchor sweep — many claims share one file.
 *   • relations  upsert on (tenant, project, from, to, kind).
 *   • stale      `markStale(sourceRef, currentHash)` from a host's review, done HERE (a write
 *                of zero facts and relations): model relations judged from another hash get
 *                `stale_at`, and the source's own R2 object records its current
 *                hash ('' = the file was removed). Model FACTS need no mark: their staleness
 *                is derived at graph build from anchor hash vs the source's current hash.
 *   • scope      `knowledge_scopes` row (packs, last digest; a new digest moves the old one
 *                to `previous_digest`). A recorded digest also gets its review snapshot —
 *                the root's sources at that digest, one immutable R2 object written once —
 *                written BEFORE the scope row, so no digest is ever recorded without the
 *                snapshot Compare builds its baseline from.
 *
 * `origin: 'extracted'` is refused — perception is recomputed, never stored — and a call
 * carries at most {@link MAX_KNOWLEDGE_WRITE_ROWS} rows.
 *
 * Provenance is the SERVER's call, never the caller's word ({@link originAllowed}):
 *   • `human`  only from a person (a tenant JWT with a user) — the fact's author is them;
 *   • `agent`  only from a machine caller (an agent-host key, a machine token);
 *   • `model`  from either: a review a person runs in the browser or VS Code writes the
 *              model's judgement under their JWT, exactly as an on-prem host does with its key.
 * Absent, a fact's origin is the writer's kind (person → `human`, machine → `agent`). A row
 * claiming an origin its writer cannot hold is refused with 400 `origin_mismatch`. The knowledge version is bumped
 * ONCE per call, which is what invalidates every cached graph of the project.
 *
 * A machine never overwrites what a PERSON wrote: a machine fact whose key a person authored
 * is skipped (reported in `factsSkipped`, the rest of the batch still lands) — otherwise the
 * write would replace the person's words and flip the fact to `agent` while it still names
 * them as author. The one exception is a `codemap:` key, which a machine may merge into but
 * which keeps its origin and author.
 *
 * A `model` relation touching a source (`src:`) must name the `sourceHash` it was judged
 * from (400 `missing_source_hash`): without it nothing could ever mark the edge stale.
 */
import { clampClaim, type NodeRef, type StoredFact, type StoredRelation } from '@seanhogg/builderforce-memory/knowledge';
import { isPackRootId, isWellFormedPackRootId } from '@builderforce/agent-tools';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { upsertProjectFacts, type ProjectFactInput } from '../llm/projectFactsWrite';
import type { FactOriginCost } from '../llm/projectFactsStore';
import type { ExtractedCachePort, KnowledgeScopeWrite, KnowledgeStorePort } from './knowledgePorts';
import { bumpKnowledgeVersion } from './knowledgeVersion';
import { authorizePackUpload } from './packAccess';
import { ensurePackScope, fencePackRelations } from './packWriteFence';
import { KnowledgeWriteError } from './knowledgeWriteError';
import { isCodemapKey } from '../llm/projectFactsCodemap';
import { mutateProjectMemoryFacts } from '../memory/projectMemoryFactProjection';
import { knowledgeWritePortsFor } from './knowledgeWritePorts';
import { IMPORTED_PROJECT_MEMORY_SOURCE, isImportedProjectMemoryKey } from '../memory/projectMemoryKeys';

/** Rows (facts + relations + stale marks) one call may carry. */
export const MAX_KNOWLEDGE_WRITE_ROWS = 500;

/** A fact to write. `importance` is scored from the content and `origin` defaults to the
 *  writer's kind when absent (a person → `human`, a machine → `agent`). */
export type KnowledgeFactInput = Omit<StoredFact, 'importance' | 'origin' | 'createdBy' | 'updatedAt'> & {
  importance?: number;
  origin?: StoredFact['origin'];
  /** When the fact lapses (governed memory's TTL). Absent = durable. */
  expiresAt?: Date | null;
};

export interface KnowledgeStaleMark {
  sourceRef: NodeRef;
  currentHash: string;
}

export interface KnowledgeWriteInput {
  /**
   * The root these rows belong to, on EVERY chunk of a write (the scope rides the last chunk
   * only). For a pack root (`isPackRootId`) the server records the root as each fact's
   * `source` — the provenance a pack's removal deletes by — and never overwrites a fact the
   * pack does not own.
   */
  root?: string;
  scope?: KnowledgeScopeWrite;
  facts?: readonly KnowledgeFactInput[];
  relations?: readonly StoredRelation[];
  stale?: readonly KnowledgeStaleMark[];
}

export interface WriteKnowledgeDeps {
  env: Env;
  db: Db;
  tenantId: number;
  projectId: number;
  store: KnowledgeStorePort;
  blobs: ExtractedCachePort;
  /** The person writing (a JWT's user), or null for an agent host / machine token. Decides
   *  which origins the call may write, and is recorded as a human fact's author. */
  userId: string | null;
  /** The writer's tenant role: decides who may upload a pack (developer or above) and replace one (uploader / manager). */
  actorRole?: string | null;
  /**
   * The single-fact facts route keeps its long-standing semantics: provenance from the
   * chat/execution, and the single-subject anchor sweep (a fact about one file corrects an
   * older one about the same file). Absent for knowledge writes.
   */
  legacyFact?: { originExecutionId?: number | null; origin?: FactOriginCost | null; retireByAnchor: boolean };
  /** Embed each fact as it is written (default true). Pack sync passes false: a provider call per fact is a subrequest per fact, and the backfill sweep embeds them. */
  embedFacts?: boolean;
  /** The caller already ran `authorizePackUpload` for this pack root (a pack apply does it ONCE, not per chunk). */
  packAuthorized?: boolean;
  /** The caller bumps the knowledge version ONCE for a larger unit of work (a pack apply: many calls, one transaction). */
  skipVersionBump?: boolean;
  /** A device event records its own mapping and change when its canonical write succeeds. */
  projectMemoryEventOwnsProjection?: boolean;
}

export interface KnowledgeWriteResult {
  factsWritten: number;
  /** Keys of machine facts skipped because a person authored the fact already (absent when none). */
  factsSkipped?: string[];
  relationsWritten: number;
  /** Pack writes only: relations dropped because the pack owns neither end, or a person's edge stands (absent when none). */
  relationsSkipped?: string[];
  /** Pack writes only: stale marks dropped because their source is not under the pack's root (absent when none). */
  staleSkipped?: number;
  staleMarked: number;
}

type WrittenOrigin = StoredFact['origin'] | StoredRelation['origin'];

/** Whether a writer (`userId` = the person, null = a machine) may record `origin`. */
export function originAllowed(origin: WrittenOrigin, userId: string | null): boolean {
  if (origin === 'human') return userId != null;
  if (origin === 'agent') return userId == null;
  return origin === 'model';
}

/** The pack root a write belongs to, if any. */
const packRootOf = (input: KnowledgeWriteInput): string | undefined => {
  const root = input.root ?? input.scope?.rootId;
  return root && isPackRootId(root) ? root : undefined;
};

function assertWritable(input: KnowledgeWriteInput, userId: string | null): void {
  const rows = (input.facts?.length ?? 0) + (input.relations?.length ?? 0) + (input.stale?.length ?? 0);
  if (rows > MAX_KNOWLEDGE_WRITE_ROWS) {
    throw new KnowledgeWriteError(413, 'too_many_rows', `a knowledge write carries at most ${MAX_KNOWLEDGE_WRITE_ROWS} rows (got ${rows})`);
  }
  const extracted = [...(input.facts ?? []), ...(input.relations ?? [])].some((x) => (x.origin as string | undefined) === 'extracted');
  if (extracted) {
    throw new KnowledgeWriteError(400, 'extracted_not_stored', "origin 'extracted' is perception: it is recomputed from sources and never stored");
  }
  const unhashed = (input.relations ?? []).find((r) => r.origin === 'model' && !r.sourceHash && (r.from.startsWith('src:') || r.to.startsWith('src:')));
  if (unhashed) {
    throw new KnowledgeWriteError(400, 'missing_source_hash', `a model relation on a source (${unhashed.from} → ${unhashed.to}) must name the sourceHash it was judged from`);
  }
  if (input.root && input.scope && input.scope.rootId !== input.root) {
    throw new KnowledgeWriteError(400, 'root_mismatch', `the scope names ${input.scope.rootId}, not the write's root ${input.root}`);
  }
  const packRoot = packRootOf(input);
  if (packRoot && !isWellFormedPackRootId(packRoot)) {
    throw new KnowledgeWriteError(400, 'invalid_pack_root', 'a pack root id is `pack:<slug>-<8 hex>` as the uploader derives it (at most 63 characters)');
  }
  // A pack root's id is a fact `source` only when the server stamps it; nobody else may claim it.
  if (!packRootOf(input) && (input.facts ?? []).some((f) => f.source && isPackRootId(f.source))) {
    throw new KnowledgeWriteError(400, 'reserved_source', 'a fact source naming an uploaded pack is written only by that pack’s upload');
  }
  const claimed = [...(input.facts ?? []), ...(input.relations ?? [])]
    .map((x) => x.origin)
    .find((origin): origin is WrittenOrigin => origin != null && !originAllowed(origin, userId));
  if (claimed) {
    const who = userId ? 'a person' : 'a machine caller';
    throw new KnowledgeWriteError(400, 'origin_mismatch', `origin '${claimed}' cannot be written by ${who}`);
  }
}

export async function writeKnowledge(deps: WriteKnowledgeDeps, input: KnowledgeWriteInput): Promise<KnowledgeWriteResult> {
  assertWritable(input, deps.userId);
  const memoryKeys = new Set((input.facts ?? []).map(({ key }) => key).filter(isImportedProjectMemoryKey));
  const retiresByAnchor = deps.legacyFact?.retireByAnchor && input.facts?.some((fact) => fact.fileAnchors?.length && !isCodemapKey(fact.key));
  if (!deps.projectMemoryEventOwnsProjection && (memoryKeys.size > 0 || retiresByAnchor)) {
    return mutateProjectMemoryFacts({ ...deps, keys: memoryKeys, actorId: deps.userId }, async (db) => {
      const { store, extracted } = knowledgeWritePortsFor(deps.env, db, deps.tenantId, deps.projectId);
      const result = await writeKnowledgeRows({ ...deps, db, store, blobs: extracted, skipVersionBump: true }, input, memoryKeys);
      return { result, changed: result.factsWritten > 0 || result.relationsWritten > 0 || result.staleMarked > 0 || input.scope !== undefined };
    });
  }
  return writeKnowledgeRows(deps, input);
}

async function writeKnowledgeRows(deps: WriteKnowledgeDeps, input: KnowledgeWriteInput, retiredFactKeys?: Set<string>): Promise<KnowledgeWriteResult> {
  const { env, db, tenantId, projectId, store, blobs, userId } = deps;
  const result: KnowledgeWriteResult = { factsWritten: 0, relationsWritten: 0, staleMarked: 0 };
  const defaultOrigin: StoredFact['origin'] = userId ? 'human' : 'agent';

  const packRoot = packRootOf(input);
  if (packRoot && !deps.packAuthorized) {
    const access = await authorizePackUpload(env, store, { userId, role: deps.actorRole ?? null }, packRoot);
    if (!access.ok) throw new KnowledgeWriteError(access.status, 'forbidden', access.error);
  }
  // A pack never overwrites a fact it does not own (its key may equal a person's or agent's fact):
  // removing the pack deletes by `source`, so an overwritten foreign fact would be destroyed with it.
  const owners = packRoot ? await store.factSources((input.facts ?? []).map((f) => f.key)) : undefined;
  const importedKeys = (input.facts ?? []).map(({ key }) => key.trim()).filter(isImportedProjectMemoryKey);
  const importedSources = !packRoot && importedKeys.length > 0 ? await store.factSources(importedKeys) : undefined;

  /** Pack writes: the fact keys the pack owns (stored under it already, or written by this call). */
  const ownedKeys = new Set<string>();
  for (const [key, source] of owners ?? []) if (source === packRoot) ownedKeys.add(key);

  try {
    if (packRoot) await ensurePackScope(store, packRoot, userId, input.scope);
    // A machine's authors check is ONE query for the batch, not one per fact.
    const factKeys = (input.facts ?? []).map((f) => f.key);
    let authors: Map<string, string | null> | undefined;
    if (!userId && factKeys.length === 1) {
      // The one-fact route keeps its single lookup.
      const author = await store.factAuthor(factKeys[0]!);
      authors = new Map(author === undefined ? [] : [[factKeys[0]!.trim().slice(0, 255), author]]);
    } else if (!userId && factKeys.length > 1) {
      authors = await store.factAuthors(factKeys);
    }
    const items: ProjectFactInput[] = [];
    for (const f of input.facts ?? []) {
      if (packRoot && owners!.has(f.key.trim()) && owners!.get(f.key.trim()) !== packRoot) {
        (result.factsSkipped ??= []).push(f.key);
        continue;
      }
      const origin = f.origin ?? defaultOrigin;
      // A machine writes over a person's fact only to merge a code map, and then as a guest:
      // the fact keeps its origin and author.
      let keepsPersonsFact = false;
      if (authors && authors.get(f.key.trim().slice(0, 255)) != null) {
        if (!isCodemapKey(f.key.trim())) {
          (result.factsSkipped ??= []).push(f.key);
          continue;
        }
        keepsPersonsFact = true;
      }
      items.push({
        key: f.key,
        // A model's claim quotes a bounded number of lines and characters — never a file body (§5.2).
        content: origin === 'model' ? clampClaim(f.content) : f.content,
        source: packRoot ?? (importedSources?.get(f.key.trim()) === IMPORTED_PROJECT_MEMORY_SOURCE
          ? IMPORTED_PROJECT_MEMORY_SOURCE : f.source || 'knowledge'),
        opts: {
          ...(f.expiresAt !== undefined ? { expiresAt: f.expiresAt } : {}),
          ...(f.importance != null ? { importance: f.importance } : {}),
          ...(f.fileAnchors?.length ? { fileAnchors: f.fileAnchors } : {}),
          ...(keepsPersonsFact ? {} : { factOrigin: origin }),
          createdBy: origin === 'human' ? userId : null,
          retireByAnchor: deps.legacyFact?.retireByAnchor ?? false,
          deferVersionBump: true,
          ...(deps.legacyFact?.originExecutionId != null ? { originExecutionId: deps.legacyFact.originExecutionId } : {}),
          ...(deps.legacyFact?.origin ? { origin: deps.legacyFact.origin } : {}),
        },
      });
    }
    // The ONE fact writer, in multi-row statements; a one-fact write (the facts route) keeps its single-row path.
    const written = await upsertProjectFacts(env, db, tenantId, projectId, items, {
      embed: deps.embedFacts ?? true, deferVersionBump: true, ...(retiredFactKeys ? { retiredFactKeys } : {}),
    });
    for (const key of written) {
      result.factsWritten += 1;
      ownedKeys.add(key.trim());
    }

    let relations = input.relations ?? [];
    if (packRoot) {
      const fenced = await fencePackRelations(store, packRoot, ownedKeys, relations);
      relations = fenced.keep;
      if (fenced.skipped.length > 0) result.relationsSkipped = fenced.skipped;
    }
    result.relationsWritten = await store.upsertRelations(relations, userId);

    let stale = input.stale ?? [];
    if (packRoot) {
      const prefix = `src:${packRoot}::`;
      const own = stale.filter((m) => m.sourceRef.startsWith(prefix));
      if (own.length < stale.length) result.staleSkipped = stale.length - own.length;
      stale = own;
    }
    for (const mark of stale) {
      result.staleMarked += await store.markRelationsStale(mark.sourceRef, mark.currentHash);
      await blobs.setSource(mark.sourceRef, mark.currentHash);
    }

    if (input.scope?.lastDigest) await blobs.snapshotReview(input.scope.rootId, input.scope.lastDigest);
    if (input.scope) {
      // Provenance describes an UPLOADED PACK; a reviewed root's scope never takes it.
      const { provenance, ...rest } = input.scope;
      // The uploader is the SERVER's word (the authenticated person), whatever the client sent.
      await store.upsertScope(packRoot ? { ...rest, provenance: { ...(provenance ?? {}), uploadedBy: userId! } } : rest);
    }
  } finally {
    // One bump for the whole call — also when it failed part-way, since what landed before
    // the failure must not be hidden behind a cached graph.
    if (!deps.skipVersionBump) await bumpKnowledgeVersion(env, tenantId, projectId);
  }
  return result;
}
