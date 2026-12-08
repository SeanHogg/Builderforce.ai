import { createDurableErrorReporter } from '../../application/observability/durableErrorReporter';
/**
 * ProjectEvermindCoordinatorDO — the SINGLE WRITER for a project's Evermind.
 *
 * One instance per project (`idFromName('proj:<tenantId>:<projectId>')`). Because a
 * Durable Object runs single-threaded per id, it is the natural serialization lock
 * for concurrent learning: R2 has no compare-and-swap, so without a single owner
 * two agents merging at once would clobber each other's republish. Here they
 * queue instead.
 *
 * This class is the ROUTER and the write doors (`/learn`, `/learn-text`, `/flush`, `/forget`,
 * `/discard-pending`); the rest is split by concern:
 *   evermindCoordinatorState.ts  — keys, caps and shapes (the storage vocabulary)
 *   evermindMemoryStore.ts       — the per-memory rows and their migrations
 *   evermindDrain.ts             — the gated merge (`evermindFitEntries.ts` is its fit half)
 *   evermindCoordinatorReads.ts  — /recent, /contribution, /recall, /reindex
 *   evermindRecallModel.ts       — the per-isolate head model recall embeds with
 *
 * Flow ([[evermind-learning-architecture]]):
 *   POST /learn  — an agent pushes a weight delta (diff of its locally-adapted
 *                  replica vs the base version it pulled). Appended to a pending
 *                  queue; a debounced alarm batches a burst into ONE merge.
 *   alarm()      — drain pending → FedAvg-merge the diffs taken against the CURRENT
 *                  head, gated on held-out eval loss (`gateEvermindMerge`: a merge
 *                  that raises it is refused and nothing is published) → repackage →
 *                  write next version to R2 → record the version bump in `project_evermind`.
 *   GET /head    — current { version, ref, mode } for replicas to compare against.
 *   POST /learn-head, GET /ml-head — the FEDERATED ML HEADS (`run.local-success`):
 *                  a separate store with its own eval-gated merge, drained on the same
 *                  alarm (`evermindMlHeadStore.ts`) — never the LM merge.
 *
 * Maintenance doors (all single-writer, so none can race a merge):
 *   POST /reindex          — recompute every memory's recall embedding against the
 *                            CURRENT head (they are computed at merge time and drift
 *                            out of the query's embedding space as the model learns).
 *   POST /discard-pending  — drop queued-but-unmerged contributions (a bad batch).
 *   POST /forget           — remove specific learned memories from the recall ring.
 *
 * Guards (Phase 5): `offline-frozen` mode rejects learns; a debounce window
 * batches bursts into a single republish; the pending queue is capped; a diff
 * taken against a STALE base is dropped (the agent recomputes against the new
 * base on its next run) rather than corrupting the merge.
 */
import { parseDeltaLearnPayload } from '@seanhogg/builderforce-memory-engine';
import { buildDatabase, type Db } from '../database/connection';
import { readJsonBody } from '../../domain/shared/json';
import { jsonResponse } from '../http/jsonResponse';
import { getProjectEvermindHead } from '../../application/llm/projectEvermind';
import { readPreDistillation, type PreDistilledLearnText } from '../../application/llm/evermindDistillation';
import { admitDeltaAgainstHead, deltaParseRefusal } from '../../application/llm/evermindDeltaLearn';
import { mlHeadVersionKey } from '../../application/llm/evermindMlHeadDispatch';
import { bumpCacheVersionSafe } from '../cache/readThroughCache';
import { EvermindMlHeadStore } from './evermindMlHeadStore';
import { EvermindMemoryStore } from './evermindMemoryStore';
import { drainPending } from './evermindDrain';
import { handleContribution, handleRecall, handleRecent, handleReindex } from './evermindCoordinatorReads';
import {
  DEBOUNCE_MS,
  MAX_PENDING,
  MAX_TEXT_CHARS,
  META_KEY,
  PENDING_KEY,
  SEQ_KEY,
  deferredKey,
  readPending,
  type CoordMeta,
  type CoordinatorHost,
  type DeferredContribution,
  type LearnTextBody,
  type RecentEntry,
} from './evermindCoordinatorState';
import type { Env } from '../../env';

export class ProjectEvermindCoordinatorDO implements DurableObject {
  declare readonly '__DURABLE_OBJECT_BRAND': never;
  private readonly db: Db;
  /** What the handler modules need from this DO. */
  private readonly host: CoordinatorHost;
  /** The federated ML heads — their own store and merge; the LM merge never sees them. */
  private readonly mlHeads: EvermindMlHeadStore;

  constructor(private readonly state: DurableObjectState, private readonly env: Env) {
    this.db = buildDatabase(env);
    this.host = {
      state,
      env,
      db: this.db,
      // Bound once here so no call site can forget the runtime override.
      reportError: createDurableErrorReporter('infrastructure/relay/ProjectEvermindCoordinatorDO.ts', env, state),
      memories: new EvermindMemoryStore(state.storage),
      recordRecent: (entries) => this.recordRecent(entries),
    };
    this.mlHeads = new EvermindMlHeadStore(state.storage, {
      debounceMs: DEBOUNCE_MS,
      mode: async (tenantId, projectId) => (await getProjectEvermindHead(this.env, this.db, tenantId, projectId)).mode,
      onMerged: (owner, target) => bumpCacheVersionSafe(this.env, mlHeadVersionKey(owner.tenantId, owner.projectId, target), 'evermindMlHeadMerged'),
    });
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname.endsWith('/learn-text')) return this.handleLearnText(request);
    if (request.method === 'POST' && url.pathname.endsWith('/learn-head')) return this.answer(this.mlHeads.learn(await request.json().catch((error: unknown) => ({ unreadable: String(error) }))));
    if (request.method === 'GET' && url.pathname.endsWith('/ml-head')) return this.answer(this.mlHeads.read(url.searchParams.get('target')));
    // Checked AFTER '/learn-text' deliberately: that path also ends in '/learn'.
    if (request.method === 'POST' && url.pathname.endsWith('/learn')) return this.handleLearn(request);
    if (request.method === 'POST' && url.pathname.endsWith('/flush')) return this.handleFlush();
    if (request.method === 'GET' && url.pathname.endsWith('/recent')) return handleRecent(this.host, request);
    if (request.method === 'GET' && url.pathname.endsWith('/contribution')) return handleContribution(this.host, request);
    if (request.method === 'POST' && url.pathname.endsWith('/recall')) return handleRecall(this.host, request);
    if (request.method === 'POST' && url.pathname.endsWith('/reindex')) return handleReindex(this.host, request);
    if (request.method === 'POST' && url.pathname.endsWith('/discard-pending')) return this.handleDiscardPending();
    if (request.method === 'POST' && url.pathname.endsWith('/forget')) return this.handleForget(request);
    if (request.method === 'GET' && url.pathname.endsWith('/head')) return this.handleHead();
    return new Response('not found', { status: 404 });
  }

  /** Persist merged contributions as durable per-memory rows. No cap: what the model
   *  learned stays auditable for as long as it is in the weights. */
  private async recordRecent(entries: RecentEntry[]): Promise<void> {
    await this.host.memories.writeMemories(entries);
  }

  private async answer(pending: Promise<{ status: number; body: Record<string, unknown> }>): Promise<Response> {
    const { status, body } = await pending;
    return jsonResponse(body, status);
  }

  private async handleHead(): Promise<Response> {
    const meta = await this.state.storage.get<CoordMeta>(META_KEY);
    if (!meta) return jsonResponse({ version: 0, ref: null, mode: 'connected', pending: 0 });
    const head = await getProjectEvermindHead(this.env, this.db, meta.tenantId, meta.projectId);
    const pending = await readPending(this.state.storage);
    return jsonResponse({ version: head.version, ref: head.ref, mode: head.mode, pending: pending.length });
  }

  /**
   * Drop everything QUEUED but not yet merged. The operator escape hatch for a bad
   * batch (a broken importer, a teach against the wrong project, a run that contributed
   * noise): without it the only way past a poisoned queue was to merge it into the
   * weights. Already-merged knowledge is untouched — use `/forget` for that.
   */
  private async handleDiscardPending(): Promise<Response> {
    const pending = await readPending(this.state.storage);
    if (pending.length > 0) await this.state.storage.put(PENDING_KEY, []);
    return jsonResponse({ ok: true, discarded: pending.length });
  }

  /**
   * FORGET specific learned memories by id: remove them from the inspection/recall ring
   * so they can never be recalled or used to ground a reply again.
   *
   * Honest about what this does and does not do — the ring is the RECALL surface, not
   * the weights. Removing an entry stops it being retrieved and stops it grounding
   * answers; the residual influence it had on the neocortex is superseded the normal
   * way, by teaching the corrected knowledge (write-through: update == replace). That
   * is exactly how the knowledge analyzer repairs a bad memory — forget + re-teach.
   */
  private async handleForget(request: Request): Promise<Response> {
    const body = await readJsonBody<{ ids?: unknown }>(request);
    const ids = Array.isArray(body?.ids) ? body.ids.filter((n): n is number => typeof n === 'number') : [];
    if (ids.length === 0) return jsonResponse({ ok: false, error: 'ids[] is required' }, 400);
    const forgotten = await this.host.memories.deleteMemories(ids);
    const remaining = await this.host.memories.countMemories();
    return jsonResponse({ ok: true, forgotten, remaining });
  }

  /**
   * Force a merge NOW ("Learn now" / distill), instead of waiting out the debounce
   * window. Drains whatever is queued in the SAME code path the alarm uses, so the
   * result is identical to a natural merge — just immediate. Returns how many
   * contributions merged and the resulting version so the caller can report it.
   */
  private async handleFlush(): Promise<Response> {
    const meta = await this.state.storage.get<CoordMeta>(META_KEY);
    if (!meta) return jsonResponse({ ok: true, merged: 0, version: 0, pending: 0 });
    const { merged, newVersion, refusal } = await drainPending(this.host);
    const head = await getProjectEvermindHead(this.env, this.db, meta.tenantId, meta.projectId);
    const pending = await readPending(this.state.storage);
    // A batch the eval gate refused answers in the delta door's own refusal shape.
    if (refusal) return jsonResponse({ ...refusal.body, merged, version: head.version, pending: pending.length }, refusal.status);
    return jsonResponse({ ok: true, merged, version: newVersion ?? head.version, pending: pending.length });
  }

  /**
   * Delta-path learn — the on-prem runner pushes a weight delta it FITTED ITSELF
   * (a diff of its locally-adapted copy vs the exact head version it pulled). The
   * contract — shape, size cap, and the unseeded/frozen/stale-base refusals — lives in
   * `evermindDeltaLearn` so the gateway route and this single writer cannot disagree.
   * A stale base answers 409 + `headVersion` and queues NOTHING: a diff taken against
   * another version can't be element-merged safely, and the producer rebases on it.
   */
  private async handleLearn(request: Request): Promise<Response> {
    const raw = await readJsonBody<Record<string, unknown>>(request);
    if (!raw || typeof raw.tenantId !== 'number' || typeof raw.projectId !== 'number') {
      return jsonResponse({ ok: false, error: 'tenantId, projectId, diff, baseVersion required' }, 400);
    }
    // The single writer trusts no front door: the engine's parse also refuses an ML-head
    // delta (`target: 'ml:<task>'`), so one never reaches the LM merge.
    const parsed = parseDeltaLearnPayload(raw);
    if (!parsed.ok) {
      const refused = deltaParseRefusal(parsed);
      return jsonResponse(refused.body, refused.status);
    }
    const tenantId = raw.tenantId;
    const projectId = raw.projectId;

    const head = await getProjectEvermindHead(this.env, this.db, tenantId, projectId);
    const refusal = admitDeltaAgainstHead(parsed.payload, head);
    if (refusal) return jsonResponse(refusal.body, refusal.status);

    const { queued, dropped, contributionId } = await this.enqueue(tenantId, projectId, head.version, {
      diffB64: parsed.payload.diff,
      ...(parsed.payload.label ? { label: parsed.payload.label } : {}),
      weight: parsed.payload.weight ?? 1,
    });
    return jsonResponse({ ok: true, queued, contributionId, baseVersion: head.version, ...(dropped ? { dropped } : {}) });
  }

  /**
   * Text-path learn — the UNIFIED producer entry point. Enqueue raw run text; the
   * ALARM adapts the base on it and merges the delta, so the fit runs HERE in the
   * DO (off the caller's request/tick) and IDE/cloud/on-prem are all cheap text
   * posters. No stale-base check: text is adapted against whatever the head is at
   * alarm time, so it can never be rebased against the wrong version.
   */
  private async handleLearnText(request: Request): Promise<Response> {
    const body = await readJsonBody<LearnTextBody>(request);
    if (!body || typeof body.tenantId !== 'number' || typeof body.projectId !== 'number' || typeof body.text !== 'string') {
      return jsonResponse({ ok: false, error: 'tenantId, projectId, text required' }, 400);
    }
    const text = body.text.trim();
    if (text.length < 20) return jsonResponse({ ok: false, error: 'text too short' }, 400);

    const head = await getProjectEvermindHead(this.env, this.db, body.tenantId, body.projectId);
    if (head.version === 0) return jsonResponse({ ok: false, error: 'project Evermind not seeded — no base model to learn against' }, 409);
    if (head.mode === 'offline-frozen') return jsonResponse({ ok: false, error: 'project Evermind is offline-frozen (read-only); learning disabled', mode: head.mode }, 423);

    const prompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim().slice(0, MAX_TEXT_CHARS) : undefined;
    const distillation = readPreDistillation(body.distillation);
    if (body.distillation != null && !distillation) return jsonResponse({ ok: false, error: 'distillation is malformed' }, 400);
    const { queued, dropped, contributionId } = await this.enqueue(body.tenantId, body.projectId, head.version, {
      text: text.slice(0, MAX_TEXT_CHARS),
      ...(prompt ? { prompt } : {}),
      ...(distillation ? { distillation } : {}),
      weight: typeof body.weight === 'number' && body.weight > 0 ? body.weight : 1,
      ...(Number.isInteger(body.chatId) && (body.chatId as number) > 0 ? { chatId: body.chatId } : {}),
    });
    // The batch answer is the contribution the deferred one became: a poller of the
    // original id follows it from here (handleContribution).
    const origin = body.deferredContributionId;
    if (distillation && Number.isInteger(origin) && (origin as number) > 0) {
      await this.state.storage.put(deferredKey(origin as number), { replacedBy: contributionId } satisfies DeferredContribution);
    }
    return jsonResponse({ ok: true, queued, contributionId, baseVersion: head.version, ...(dropped ? { dropped } : {}) });
  }

  /**
   * Shared tail of /learn and /learn-text (DRY): stamp meta, assign a sequence id,
   * append the entry, cap the queue (dropping oldest), and (re)arm the debounced
   * merge alarm so a burst folds into one republish.
   */
  private async enqueue(
    tenantId: number,
    projectId: number,
    baseVersion: number,
    entry: { diffB64?: string; text?: string; prompt?: string; label?: string; weight: number; chatId?: number; distillation?: PreDistilledLearnText['distillation'] },
  ): Promise<{ queued: number; dropped: number; contributionId: number }> {
    await this.state.storage.put(META_KEY, { tenantId, projectId } satisfies CoordMeta);
    const seq = ((await this.state.storage.get<number>(SEQ_KEY)) ?? 0) + 1;
    await this.state.storage.put(SEQ_KEY, seq);

    const pending = await readPending(this.state.storage);
    pending.push({
      id: seq,
      baseVersion,
      weight: entry.weight,
      ...(entry.diffB64 ? { diffB64: entry.diffB64 } : {}),
      ...(entry.text ? { text: entry.text } : {}),
      ...(entry.prompt ? { prompt: entry.prompt } : {}),
      ...(entry.label ? { label: entry.label } : {}),
      ...(entry.chatId != null ? { chatId: entry.chatId } : {}),
      ...(entry.distillation ? { distillation: entry.distillation } : {}),
    });
    // Cost guard: cap the queue, dropping the OLDEST contributions if a project is
    // firehosing learns faster than the debounce can merge them.
    const dropped = pending.length > MAX_PENDING ? pending.splice(0, pending.length - MAX_PENDING).length : 0;
    await this.state.storage.put(PENDING_KEY, pending);

    // Debounce: only (re)arm the alarm if none is pending, so a burst folds into
    // one merge DEBOUNCE_MS after the FIRST contribution.
    const existingAlarm = await this.state.storage.getAlarm();
    if (existingAlarm == null) await this.state.storage.setAlarm(Date.now() + DEBOUNCE_MS);
    // The sequence id is handed BACK to the caller: it is the same id the merged
    // memory is stored under (`mem:<id>`), which is what makes one contribution
    // pollable from enqueue through to its merged provenance — see handleContribution.
    return { queued: pending.length, dropped, contributionId: seq };
  }

  /** The debounced-merge entry point — drains the queue in the background. */
  async alarm(): Promise<void> {
    // The ML heads first: their merge is cheap, and an LM drain that throws must not hold them.
    await this.mlHeads.drain().catch((error: unknown) => this.host.reportError(error, { operation: 'drainMlHeads' }));
    await drainPending(this.host);
  }
}
