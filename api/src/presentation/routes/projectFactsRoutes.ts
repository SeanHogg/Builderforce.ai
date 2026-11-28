/**
 * Project facts routes — the shared, per-project write-through knowledge tier
 * ([[evermind-learning-architecture]]). Two auth front doors share ONE set of core
 * handlers (DRY): the web UI / VS Code reach `/api/projects/:projectId/facts`; on-prem
 * agents (agentHost key, not a JWT) reach `/api/agent/projects/:projectId/facts`. Both
 * are the SAME router built with a different {@link FrontDoor}, so every surface reads +
 * writes the SAME facts.
 *
 *   GET  /facts?query=&limit=  — recall (read-through cached)
 *   POST /facts { key, content, source?, chatId? } — write-through upsert (replace by key)
 *   DELETE /facts/:key          — retire one fact + its relations (author / admin; agent facts: any writer)
 *   GET  /answer?query=&chatId= — memory-first answer (honours the chat's Memory switch)
 *   POST /answer { question, answer, chatId? } — write a Q&A pair to the cache
 *
 * Cost provenance is the SERVER's: a write's origin model/tokens come from the chat's
 * own usage-ledger row (`memoryAnswerChat`), never from the request body — a client
 * `origin` is ignored. A `chatId` is resolved through the shared chat-access guard.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { tenantDoor, type FrontDoor } from '../middleware/frontDoor';
import { personOf } from '../middleware/personOf';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { hostDirectoryHashReader, parseFactFileAnchors, type FactOriginCost } from '../../application/llm/projectFactsStore';
import { recallProjectFacts } from '../../application/llm/projectFactsRecall';
import { knowledgeWritePortsFor } from '../../application/knowledge/knowledgeWritePorts';
import { writeKnowledge } from '../../application/knowledge/writeKnowledge';
import { deleteKnowledgeFact } from '../../application/knowledge/deleteKnowledgeFact';
import { isImportedProjectMemoryKey, mutateProjectMemoryFact } from '../../application/memory/projectMemoryFactProjection';
import { IMPORTED_PROJECT_MEMORY_SOURCE } from '../../application/memory/importProjectMemoryFacts';
import { MAX_PROJECT_MEMORY_STATEMENT_CHARS } from '@builderforce/local-first';
import { chatAnswerOrigin, parseAnswerChatId, resolveAnswerChat } from '../../application/llm/memoryAnswerChat';
import { cloudExecutionIdFromRequest } from '../../application/llm/cloudByoPolicy';
import { resolveMemoryAnswer, cacheProjectAnswer } from '../../application/llm/projectMemory';
import type { CachePrincipal } from '../../application/llm/cacheScope';
import { recordMemoryAnswerSavings } from '../../application/llm/memoryAnswerSavings';
import { normalizeUsageSurface } from '../../application/llm/savingsLedger';
import { evermindGenerate, type ArtifactStore } from '../../application/llm/evermindRuntime';
import { projectInTenantCached } from '../../application/project/projectOwnership';
import { reportCaughtError } from '../../application/observability/caughtErrorReporter';
import { parseOptionalBody, z } from './requestBody';

/** Every field is type-guarded by the handler, which answers its own
 *  "… are required" — the schema only refuses a non-object body. An older client's
 *  `origin` is not declared, so it is stripped and never trusted. */
const RememberFactBody = z.object({
  key: z.unknown().optional(),
  content: z.unknown().optional(),
  source: z.unknown().optional(),
  fileAnchors: z.unknown().optional(),
  /** The conversation the fact came from — its usage row is the fact's origin cost. */
  chatId: z.unknown().optional(),
});

const CacheAnswerBody = z.object({
  question: z.unknown().optional(),
  answer: z.unknown().optional(),
  fileAnchors: z.unknown().optional(),
  /** The conversation whose turn produced `answer` — its usage row prices the replays. */
  chatId: z.unknown().optional(),
});

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const pid = (c: Context): number => Number(c.req.param('projectId'));

/**
 * Who a Q&A cache row belongs to: the authenticated subject (a person, or the
 * `agentHost:<id>` subject the host door publishes) under its role. Unlike `personOf`
 * (null for a host), a host is NOT null here — a host's answers are its own, not the tenant's.
 */
const cachePrincipal = (c: Context): CachePrincipal => ({
  userId: (c.get('userId') as string | undefined) ?? null,
  role: (c.get('role') as string | undefined) ?? null,
});

/**
 * The chat a memory request acts for. `absent` when none was named; `refused` carries
 * the response for a chat that cannot be acted for (malformed → 400, unknown or not
 * accessible → 404, memory switched off → the caller's own "nothing to do" body).
 */
type ChatGate =
  | { kind: 'absent' }
  | { kind: 'ok'; chatId: number }
  | { kind: 'refused'; response: Response };

async function gateChat(
  db: Db, tenantId: number, userId: string | null, raw: unknown, memoryOff: () => Response,
): Promise<ChatGate> {
  if (raw == null || raw === '') return { kind: 'absent' };
  const chatId = parseAnswerChatId(raw);
  if (chatId == null) return { kind: 'refused', response: json({ error: 'invalid chatId' }, 400) };
  const chat = await resolveAnswerChat(db, { tenantId, userId, chatId });
  if (!chat) return { kind: 'refused', response: json({ error: 'chat not found' }, 404) };
  if (!chat.memoryEnabled) return { kind: 'refused', response: memoryOff() };
  return { kind: 'ok', chatId };
}

/** The origin cost for a write: the gated chat's own usage row, else none. */
async function serverOrigin(db: Db, tenantId: number, userId: string | null, gate: ChatGate): Promise<FactOriginCost | null> {
  return gate.kind === 'ok' ? chatAnswerOrigin(db, { tenantId, chatId: gate.chatId, userId }) : null;
}

async function recallCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const query = c.req.query('query') ?? undefined;
  const limitQ = Number(c.req.query('limit'));
  const facts = await recallProjectFacts(env, db, tenantId, projectId, {
    ...(query ? { query } : {}),
    ...(Number.isFinite(limitQ) && limitQ > 0 ? { limit: limitQ } : {}),
    readFileHash: hostDirectoryHashReader(db, tenantId),
  });
  return json({ facts });
}

async function rememberCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context, userId: string | null): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const body = await parseOptionalBody(c, RememberFactBody);
  const key = typeof body.key === 'string' ? body.key : '';
  const content = typeof body.content === 'string' ? body.content : '';
  if (!key.trim() || !content.trim()) return json({ error: 'key and content are required' }, 400);
  if (isImportedProjectMemoryKey(key) && content.trim().length > MAX_PROJECT_MEMORY_STATEMENT_CHARS) {
    return json({ error: `project memory facts are limited to ${MAX_PROJECT_MEMORY_STATEMENT_CHARS} characters` }, 400);
  }
  const gate = await gateChat(db, tenantId, userId, body.chatId, () => json({ ok: false, key: key.trim(), reason: 'memory-off' }));
  if (gate.kind === 'refused') return gate.response;
  const fileAnchors = parseFactFileAnchors(body.fileAnchors);
  const originExecutionId = cloudExecutionIdFromRequest((name) => c.req.header(name));
  // No chat-derived origin => the store fills it from the execution's own trace, or
  // leaves it unknown — never from a figure the caller asserted.
  const origin = await serverOrigin(db, tenantId, userId, gate);
  // Through the ONE knowledge writer (PRD 38 §4.2), with this route's long-standing fact
  // semantics: server-side provenance and the single-subject anchor correction.
  const written = await mutateProjectMemoryFact({ db, env, tenantId, projectId, key, actorId: userId }, async (handle, inMemoryTransaction) => {
    const ports = knowledgeWritePortsFor(env, handle, tenantId, projectId);
    const importedSource = inMemoryTransaction && (await ports.store.factSources([key.trim()])).get(key.trim()) === IMPORTED_PROJECT_MEMORY_SOURCE;
    const source = importedSource ? IMPORTED_PROJECT_MEMORY_SOURCE : typeof body.source === 'string' ? body.source : 'agent';
    const result = await writeKnowledge(
      {
        env, db: handle, tenantId, projectId, store: ports.store, blobs: ports.extracted, userId,
        legacyFact: { originExecutionId, origin, retireByAnchor: true },
        ...(inMemoryTransaction ? { skipVersionBump: true, embedFacts: false } : {}),
      },
      { facts: [{ key, content, source, fileAnchors: fileAnchors ?? [] }] },
    );
    return { result, changed: result.factsWritten > 0 };
  });
  return json({ ok: written.factsWritten > 0, key: key.trim() });
}

/**
 * Retire one fact by key, with every knowledge relation that names it (PRD 38 §8.3). A
 * person's fact may be deleted only by its author or a project admin; an agent's (no
 * recorded author) by any caller, as before. `removed` says whether a fact was removed
 * (absent is not an error).
 */
async function forgetCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context, userId: string | null): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const key = decodeURIComponent(c.req.param('key') ?? '');
  if (!key.trim()) return json({ error: 'key is required' }, 400);
  const result = await mutateProjectMemoryFact({ db, env, tenantId, projectId, key, actorId: userId }, async (handle, inOwnerTransaction) => {
    const { store } = knowledgeWritePortsFor(env, handle, tenantId, projectId);
    const result = await deleteKnowledgeFact(
      { env, db: handle, tenantId, projectId, store, ...(inOwnerTransaction ? { inOwnerTransaction: true } : {}) },
      { userId, role: (c.get('role') as string | undefined) ?? null },
      key,
    );
    return { result, changed: result.ok && (result.removed || result.relationsRemoved > 0) };
  });
  if (!result.ok) return json({ error: result.error }, result.status);
  return json({ ok: true, removed: result.removed, relationsRemoved: result.relationsRemoved, key: key.trim() });
}

/**
 * Memory-first "answer without the LLM" resolver. Consults the ONE shared capability
 * (`resolveMemoryAnswer`): the exact-repeat Q&A cache first (an O(1), read-through-cached
 * PK lookup), then — only when the project opted into inference — the project's Evermind
 * SSM run DIRECTLY (`evermindGenerate`, no gateway / no paid model). Returns `{ answer:null }`
 * when memory can't confidently answer, so the caller runs its normal loop. The cheap path
 * is cached; the Evermind path is bounded by the `inferenceEnabled` opt-in and is followed
 * by a write-through to the Q&A cache (the caller's cache step), so repeats become O(1).
 *
 * `?tools=0` declares a caller with NO tools available — the only case where the Evermind
 * leg may pre-empt the model (it cannot call a tool, so it must never short-circuit a run
 * that could fetch the real answer). Absent/anything else = tools available = cache only.
 *
 * `?probe=1` is a verification read (the compaction recall probe): answered as usual, but
 * no saving is recorded — no model call was ever going to happen.
 */
async function resolveAnswerCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context, userId: string | null): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const question = c.req.query('query') ?? '';
  if (!question.trim()) return json({ error: 'query is required' }, 400);
  // A named chat must be one this caller may act for, and its Memory switch wins: a
  // conversation with memory off never has an answer replayed into it.
  const gate = await gateChat(db, tenantId, userId, c.req.query('chatId'), () => json({ answer: null }));
  if (gate.kind === 'refused') return gate.response;
  const chatId = gate.kind === 'ok' ? gate.chatId : null;
  const store = env.UPLOADS as ArtifactStore | undefined;
  const runEvermind = store
    ? async (ref: string, q: string): Promise<string | null> => {
        try {
          const gen = await evermindGenerate(store, ref, [{ role: 'user', content: q }], { maxTokens: 400 });
          return gen.content ?? null;
        } catch (err) {
          // SSM miss/error → fall through to the LLM; reported so a broken head is visible.
          reportCaughtError(err, { source: 'project-facts-routes', operation: 'evermind-answer', level: 'warning', context: { tenantId, projectId } });
          return null;
        }
      }
    : undefined;
  const toolsAvailable = c.req.query('tools') !== '0';
  const answer = await resolveMemoryAnswer(env, db, tenantId, projectId, question, {
    ...(runEvermind ? { runEvermind } : {}),
    toolsAvailable,
    principal: cachePrincipal(c),
  });
  if (!answer) return json({ answer: null });
  // A hit is a model call that did not happen — record what it would have cost. Off the
  // response path: the person is waiting for the answer, not for the bookkeeping. The
  // model an ESTIMATED saving is priced at is the chat's own served model when the chat
  // is known; the caller's hint only stands in for a chat-less call (capped either way).
  const recordSaving = async (): Promise<void> => {
    const served = chatId != null ? await chatAnswerOrigin(db, { tenantId, chatId, userId }) : null;
    await recordMemoryAnswerSavings(env, db, {
      tenantId,
      userId,
      projectId,
      chatId,
      surface: normalizeUsageSurface(c.req.query('surface')),
      model: served?.model ?? (chatId == null ? c.req.query('model') ?? null : null),
      question,
      answer,
    });
  };
  if (c.req.query('probe') !== '1') {
    c.executionCtx.waitUntil(recordSaving().catch((err: unknown) => {
      reportCaughtError(err, { source: 'project-facts-routes', operation: 'record-memory-answer-savings', level: 'warning', context: { tenantId, projectId } });
    }));
  }
  // `costBasis` is the ledger's input, not the client's business.
  const { costBasis: _costBasis, ...publicAnswer } = answer;
  return json({ answer: publicAnswer });
}

/** Write-through a (question → answer) pair to the Q&A cache so the next exact repeat
 *  short-circuits (no LLM). Best-effort — never fails the caller's reply. */
async function cacheAnswerCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context, userId: string | null): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const body = await parseOptionalBody(c, CacheAnswerBody);
  const question = typeof body.question === 'string' ? body.question : '';
  const answer = typeof body.answer === 'string' ? body.answer : '';
  if (!question.trim() || !answer.trim()) return json({ error: 'question and answer are required' }, 400);
  const gate = await gateChat(db, tenantId, userId, body.chatId, () => json({ ok: false, reason: 'memory-off' }));
  if (gate.kind === 'refused') return gate.response;
  await cacheProjectAnswer(
    env, db, tenantId, projectId, question, answer,
    // The cost basis replays are priced from: the chat's own usage row, or none (then
    // every replay is recorded as an estimate).
    await serverOrigin(db, tenantId, userId, gate),
    parseFactFileAnchors(body.fileAnchors),
    cloudExecutionIdFromRequest((name) => c.req.header(name)),
    cachePrincipal(c),
  );
  return json({ ok: true });
}

// ── ONE router, two front doors (JWT at /api/projects, host key at /api/agent/projects) ──
export function createProjectFactsRoutes(db: Db, door: FrontDoor = tenantDoor): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  // Scoped to this surface's own paths: a catch-all `use('*')` would also gate every
  // other router sharing the mount (run-context accepts JWT on the agent prefix too).
  for (const path of ['/:projectId/facts', '/:projectId/facts/*', '/:projectId/answer']) router.use(path, door.auth);
  const t = (c: Context) => c.get('tenantId') as number;
  // A host key or machine token acts for a machine, not a person: no user to attribute
  // savings to, and no authorship (PRD 38 §8.3).
  const person = (c: Context) => personOf(c, door);

  router.get('/:projectId/facts', (c) => recallCore(c.env as Env, db, t(c), pid(c), c));
  router.post('/:projectId/facts', (c) => rememberCore(c.env as Env, db, t(c), pid(c), c, person(c)));
  router.delete('/:projectId/facts/:key', (c) => forgetCore(c.env as Env, db, t(c), pid(c), c, person(c)));
  // Memory-first: resolve an answer from memory (skip the LLM) / cache a Q&A pair.
  router.get('/:projectId/answer', (c) => resolveAnswerCore(c.env as Env, db, t(c), pid(c), c, person(c)));
  router.post('/:projectId/answer', (c) => cacheAnswerCore(c.env as Env, db, t(c), pid(c), c, person(c)));
  return router;
}
