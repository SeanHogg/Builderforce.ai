/**
 * The coordinator's READ doors — inspection, per-contribution status, recall and reindex.
 *
 * None of these merges anything. Each takes the coordinator's {@link CoordinatorHost} and
 * answers a `Response`, so `ProjectEvermindCoordinatorDO` stays a router and each handler is
 * testable with the DO's storage alone.
 */
import { cosineSimilarity } from '@seanhogg/builderforce-memory/retrieval';
import { readJsonBody } from '../../domain/shared/json';
import { jsonResponse } from '../http/jsonResponse';
import { embedForRecall, evermindRecallFingerprint, packVec, unpackVec } from '../../application/llm/evermindEmbed';
import {
  EVAL_POINTS_KEY,
  META_KEY,
  RECALL_REEMBED_MAX,
  RECALL_SCAN_MAX,
  RECENT_PAGE_LIMIT,
  RECENT_PAGE_MAX,
  REINDEX_BATCH_MAX,
  TRAINING_KEY,
  deferredKey,
  positiveParam,
  readPending,
  type CoordMeta,
  type CoordinatorHost,
  type DeferredContribution,
  type EvalPoint,
  type TrainingPoint,
} from './evermindCoordinatorState';
import { loadEmbeddingModel } from './evermindRecallModel';

/**
 * Inspection surface for the Evermind console: the queued-but-not-yet-merged
 * count plus the recent-contributions ring (what the model actually learned).
 * Read-only and cheap — no merge is triggered. The route in front of this caches
 * the payload behind the head version token, so a busy poll doesn't hit the DO.
 */
export async function handleRecent(host: CoordinatorHost, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const asked = positiveParam(url, 'limit');
  const limit = asked !== undefined ? Math.min(asked, RECENT_PAGE_LIMIT) : RECENT_PAGE_MAX;
  const before = positiveParam(url, 'before');
  const storage = host.state.storage;

  const pending = await readPending(storage);
  const { entries: recent, hasMore } = await host.memories.readMemoryPage({ limit, ...(before !== undefined ? { before } : {}) });
  const total = await host.memories.countMemories();
  const training = (await storage.get<TrainingPoint[]>(TRAINING_KEY)) ?? [];
  const evalPoints = (await storage.get<EvalPoint[]>(EVAL_POINTS_KEY)) ?? [];
  // Strip the packed embedding — it's a recall-only internal, never part of the
  // inspection payload the console polls (keeps that read small).
  const lean = recent.map(({ emb, embeddingFingerprint, ...rest }) => rest);
  // `nextBefore` is the cursor for the following page, or null at the end of the
  // history. The analyzer pages on this; the console ignores it and shows page one.
  const last = recent[recent.length - 1];
  const nextBefore = hasMore && last ? last.id : null;
  // `eval` = the LATEST regression check (the ▲/▼ the chip reads); null until the
  // first merge that had a held-out set to score.
  return jsonResponse({ pending: pending.length, recent: lean, training, eval: evalPoints[0] ?? null, total, nextBefore });
}

/**
 * Per-contribution status — the pollable channel behind the console's "Taught" toast.
 *
 * `/learn-text` enqueues and returns 200 immediately; the frontier teacher only runs
 * later, in the debounced merge alarm. Everything the operator actually wants to know
 * — did a teacher shape this, which one, or did distillation fault and why — is
 * therefore not knowable at the moment the POST returns. Without this door the UI had
 * no choice but to claim success optimistically and never correct itself, so a teach
 * whose teacher 503'd 15 seconds later still read as "Taught".
 *
 * Three states, and the provenance vocabulary is the RING'S — no second vocabulary is
 * invented here, because the console grades this payload with the very same
 * `evermindLearnedStatus` it grades the Learnings list with:
 *   `pending`  — still queued; the merge alarm has not consumed it.
 *   `merged`   — it is in the weights; carries the merged `version` plus the row's
 *                `distilled` / `teacherModel` / `skipReason` / `skipDetail` /
 *                `attemptedTeacherModel`. A TEACHER fault is a merged row with a
 *                `skipReason` — the contribution still learned, just un-distilled.
 *   `dropped`  — consumed by a merge but it produced no memory: its base went stale,
 *                it yielded no trainable window, or the head is not an `evermind-lm`.
 *
 * Read-only and cheap: one queue read plus (at most) one keyed memory get.
 */
export async function handleContribution(host: CoordinatorHost, request: Request): Promise<Response> {
  const asked = positiveParam(new URL(request.url), 'id');
  if (asked === undefined) return jsonResponse({ error: 'id is required' }, 400);
  const id = Math.trunc(asked);

  return jsonResponse({ ...(await contributionStatus(host, id)), contributionId: id });
}

/** One contribution's state (see {@link handleContribution}); follows a deferred one. */
async function contributionStatus(host: CoordinatorHost, id: number, hops = 0): Promise<Record<string, unknown>> {
  const merged = await host.memories.readMemory(id);
  if (merged) {
    const { emb: _emb, embeddingFingerprint: _fingerprint, ...rest } = merged;
    return { status: 'merged', ...rest };
  }
  const pending = await readPending(host.state.storage);
  const queued = pending.find((e) => e.id === id);
  if (queued) {
    return { status: 'pending', kind: queued.diffB64 ? 'delta' : 'text', queued: pending.length };
  }
  // Consumed with its teacher call queued on a provider batch: still PENDING, not
  // dropped — the batch answer comes back as a contribution of its own, which this id
  // then follows (one hop; the answer is never deferred again).
  const deferred = await host.state.storage.get<DeferredContribution>(deferredKey(id));
  if (deferred?.replacedBy != null && hops === 0) return contributionStatus(host, deferred.replacedBy, 1);
  if (deferred) return { status: 'pending', kind: 'text', deferred: true, ...(deferred.batchJobId != null ? { batchJobId: deferred.batchJobId } : {}) };
  // Neither queued nor stored. A merge consumed it and it never became a memory —
  // reported as its own state rather than folded into `pending` (which would leave a
  // poller waiting forever) or into `merged` (which would claim it is in the weights).
  return { status: 'dropped' };
}

/**
 * SSM recall scores only vectors in the current head's space. A small stale
 * set can be refreshed for this read. Larger sets use the caller's lexical
 * fallback until reindexing catches up.
 */
export async function handleRecall(host: CoordinatorHost, request: Request): Promise<Response> {
  const meta = await host.state.storage.get<CoordMeta>(META_KEY);
  if (!meta) return jsonResponse({ matches: [], method: 'unavailable' });
  const body = await readJsonBody<{ query?: unknown }>(request);
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  if (!query) return jsonResponse({ matches: [], method: 'unavailable' });

  // Bounded to the most recent window — see RECALL_SCAN_MAX. The audit is not
  // bounded; recall is, because it pays a cosine per memory on every turn.
  const recent = await host.memories.readMemories({ limit: RECALL_SCAN_MAX });
  const textEntries = recent.filter((e) => e.kind === 'text' && (e.text || e.prompt));
  if (textEntries.length === 0) return jsonResponse({ matches: [], method: 'embedding' });

  const model = await loadEmbeddingModel(host, meta);
  if (!model) return jsonResponse({ matches: [], method: 'unavailable' });
  const { lm, tok } = model;
  const fingerprint = evermindRecallFingerprint(model.ref);
  const qVec = embedForRecall(lm, tok, query);
  if (qVec.length === 0 || !qVec.every(Number.isFinite)) return jsonResponse({ matches: [], method: 'unavailable' });
  const candidates = textEntries.map((entry) => {
    const vector = entry.emb && entry.embeddingFingerprint === fingerprint ? unpackVec(entry.emb) : null;
    return { entry, vector: vector?.length === qVec.length && vector.every(Number.isFinite) ? vector : null };
  });
  if (candidates.filter(({ vector }) => vector === null).length > RECALL_REEMBED_MAX) {
    return jsonResponse({ matches: [], method: 'unavailable' });
  }
  const scored = candidates
    .map(({ entry, vector }) => {
      const vec = vector ?? embedForRecall(lm, tok, `${entry.prompt ?? ''} ${entry.text ?? ''}`.trim());
      if (vec.length !== qVec.length || !vec.every(Number.isFinite)) return null;
      const sim = cosineSimilarity(qVec, vec);
      return { id: entry.id, score: Math.round(Math.max(0, sim) * 1000) / 1000 };
    })
    .filter((m): m is { id: number; score: number } => m != null && m.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  return jsonResponse({ matches: scored, method: 'embedding' });
}

/**
 * REINDEX the recall embeddings.
 *
 * Each memory's embedding is computed once, at the merge that learned it, using the
 * model AS IT WAS THEN. Recall embeds the QUERY with the CURRENT head — so after a few
 * merges the stored vectors and the query vector live in progressively different
 * spaces, and recall quality decays silently. Nothing in the product re-derived them,
 * which is exactly the "no way to reindex" gap.
 *
 * This recomputes every text memory's embedding against the current head, in one pass,
 * on the single writer (so it can't race a merge). Idempotent and safe to re-run: it
 * writes the same ring back with fresh vectors.
 */
export async function handleReindex(host: CoordinatorHost, request: Request): Promise<Response> {
  const meta = await host.state.storage.get<CoordMeta>(META_KEY);
  if (!meta) return jsonResponse({ ok: false, error: 'this Evermind has no coordinator state yet' }, 409);

  // ONE batch per call. Each memory costs a forward pass, so re-embedding a long
  // history in a single request would exceed the Worker CPU budget and 5xx with
  // nothing done. The caller resumes from `nextBefore` until `remaining` is 0 —
  // partial progress is reported rather than presented as a completed reindex.
  const before = positiveParam(new URL(request.url), 'before');
  const { entries: batch, hasMore } = await host.memories.readMemoryPage({ limit: REINDEX_BATCH_MAX, ...(before !== undefined ? { before } : {}) });
  if (batch.length === 0) return jsonResponse({ ok: true, reindexed: 0, skipped: 0, done: true, nextBefore: null, total: await host.memories.countMemories(), version: 0 });

  const model = await loadEmbeddingModel(host, meta);
  if (!model) return jsonResponse({ ok: false, error: 'model not available for reindexing (unseeded or artifact storage unbound)' }, 503);
  const fingerprint = evermindRecallFingerprint(model.ref);

  let reindexed = 0;
  let skipped = 0;
  const next = batch.map((e) => {
    const source = `${e.prompt ?? ''} ${e.text ?? ''}`.trim();
    if (e.kind !== 'text' || !source) { skipped++; return e; }
    const vec = embedForRecall(model.lm, model.tok, source);
    if (vec.length === 0 || !vec.every(Number.isFinite)) { skipped++; return e; }
    reindexed++;
    return { ...e, emb: packVec(vec), embeddingFingerprint: fingerprint };
  });
  await host.memories.writeMemories(next);

  const last = batch[batch.length - 1];
  const nextBefore = hasMore && last ? last.id : null;
  // `total` (not a computed "remaining") because counting what is strictly older
  // than the cursor would mean listing it — the caller has `total` and knows how
  // many batches it has run, which is the same progress figure without the scan.
  const total = await host.memories.countMemories();
  return jsonResponse({ ok: true, reindexed, skipped, done: nextBefore === null, nextBefore, total, version: model.version });
}
