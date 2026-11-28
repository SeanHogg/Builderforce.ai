/**
 * Project Evermind routes — the surface-agnostic seam for the per-project
 * self-learning model ([[evermind-learning-architecture]]).
 *
 * Two auth front doors are ONE router built with a different {@link FrontDoor}: the
 * web UI and any JWT caller reach `/api/projects/:projectId/evermind/*`; on-prem agents
 * (which authenticate with their agentHost key, not a JWT) reach the read/learn subset
 * at `/api/agent/projects/:projectId/evermind/*`. Both resolve to the same
 * tenant-scoped service functions, so the replica-sync logic is defined once.
 *
 *   GET  /head        — current { version, ref, mode } to compare a replica against
 *   GET  /model       — download a version's `.evermind` bytes (replica refresh)
 *   GET  /tokenizer    — download a version's tokenizer.json
 *   POST /learn        — push a weight delta (→ coordinator DO, the single writer); a delta
 *                        whose `target` names a federated ML head merges into THAT head
 *   GET  /ml-head      — a federated ML head's merged parameters (`?target=ml:<task>`)
 *   GET  /contribution/:id — poll ONE contribution from enqueue to merged provenance
 *   POST /seed         — initialize the project's base model (manager, JWT only)
 *   PATCH /mode        — connected | offline-frozen (manager, JWT only)
 */
import { statusResponse } from '../middleware/errorResponse';
import { Hono } from 'hono';
import { PROJECT_MEMORY_FACT_KIND, readProjectMemoryFact } from '@builderforce/local-first';
import type { Context } from 'hono';
import { EvermindModelPackage } from '@seanhogg/builderforce-memory-engine';
import { requireRole } from '../middleware/authMiddleware';
import { tenantDoor, type FrontDoor } from '../middleware/frontDoor';
import { requireFrontierAccess } from '../middleware/featureGate';
import { TenantRole } from '../../domain/shared/types';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { seedProjectEvermindFromPublished } from '../../application/llm/evermindRecipes';
import {
  assessEvermindCoherence,
  probeEvermindGeneration,
  type ArtifactStore,
} from '../../application/llm/evermindRuntime';
import {
  analyzeProjectEvermindKnowledge,
  applyKnowledgeRepairs,
  type KnowledgeFinding,
} from '../../application/llm/evermindAnalyzer';
import { purgeProjectQaCache } from '../../application/llm/projectFactsAnswerCache';
import { isRoutableModel } from '../../application/llm/vendors/registry';
import {
  getProjectEvermindHead,
  resolveEvermindTargets,
  contributeTextToProjectEverminds,
  seedProjectEvermind,
  setProjectEvermindMode,
  setProjectEvermindInference,
  setProjectEvermindTeacher,
  dispatchProjectEvermindLearnText,
  getProjectEvermindContributions,
  getProjectEvermindContributionStatus,
  validateProjectEvermindRecall,
  recallProjectEvermindMemory,
  flushProjectEvermind,
  extractMemoriesToEvermind,
  MEMORY_EXTRACT_MAX_ENTRIES,
  projectEvermindRef,
  type ProjectEvermindMode,
  type MemoryExtractEntry,
  resolveEffectiveEvermindProjectId,
  reindexProjectEvermindRecall,
  discardProjectEvermindPending,
  reseedProjectEvermind,
  generateDefaultEvermindBase,
} from '../../application/llm/projectEvermind';
import { captureLearningBaseline, learningPipelineReport, recordLearningRun, reviewLearningCandidate, transferLearningCandidate } from '../../application/llm/evermindLearningPipeline';
import { projectInTenantCached } from '../../application/project/projectOwnership';
import { MAX_DELTA_B64_CHARS, parseDeltaLearnPayload } from '@seanhogg/builderforce-memory-engine';
import { deltaParseRefusal } from '../../application/llm/evermindDeltaLearn';
import { dispatchProjectEvermindLearn } from '../../application/llm/evermindDeltaDispatch';
import { mlHeadDoorFor } from '../../application/llm/evermindMlHeads';
import { mlHeadLearnCore, mlHeadReadCore } from './projectEvermindMlHeadCores';
import { codingEvalFromReports, evermindQualifiesForCoding } from '../../application/llm/evermindCodingGate';
import { recordProjectEvermindCodingEval } from '../../application/llm/evermindCodingEvalStore';
import { parseOptionalBody, z, zJsonObject } from './requestBody';

// ── Request bodies ────────────────────────────────────────────────────────────
// Every handler type-guards its fields one by one and answers its own sentence for a
// miss, so fields stay `unknown`: the schemas refuse only a body that is not an object.
const PromptBody = z.object({ prompt: z.unknown().optional() });
const RecallBody = z.object({ query: z.unknown().optional(), chatId: z.unknown().optional() });
const LearnTextBody = z.object({ text: z.unknown().optional(), weight: z.unknown().optional(), prompt: z.unknown().optional() });
const ExtractMemoriesBody = z.object({ persistProjectFacts: z.boolean().optional(), syncProjectFacts: z.boolean().optional(), entries: z.unknown().optional() });
const SeedBody = z.object({ model: z.unknown().optional(), tokenizer: z.unknown().optional(), name: z.unknown().optional() });
/** `/seed-from-model` and `/reseed`: a published Studio model slug + optional display name. */
const SlugNameBody = z.object({ slug: z.unknown().optional(), name: z.unknown().optional() });
const ModeBody = z.object({ mode: z.unknown().optional() });
const InferenceBody = z.object({ enabled: z.unknown().optional(), force: z.unknown().optional() });
const TeacherBody = z.object({ model: z.unknown().optional() });
const ProbeBody = z.object({
  prompt: z.unknown().optional(), maxTokens: z.unknown().optional(), temperature: z.unknown().optional(), seed: z.unknown().optional(),
});
const CleanupBody = z.object({ pending: z.unknown().optional(), qaCache: z.unknown().optional() });
const AnalyzeBody = z.object({ apply: z.unknown().optional(), limit: z.unknown().optional(), findings: z.unknown().optional() });

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/**
 * REFUSE A WRITE TO AN EVERMIND THIS PROJECT DOES NOT OWN.
 *
 * The defect this closes was an affordance that silently did nothing. An IDE build
 * with no Evermind of its own INHERITS its container project's for reads — every read
 * path resolves `resolveEffectiveEvermindProjectId` — so the console showed
 * `seeded: true`, a version, contributions, the lot. Every WRITE, though, posted to
 * the raw project id, matched zero rows, and returned 200. Seeding "succeeded" and
 * nothing changed. Teaching "succeeded" and nothing was learned. The console was later
 * made read-only for that case, which hid the buttons but left the endpoints accepting
 * the writes — so anything that is not the console (the agent front door, the on-prem
 * runtime, a script, a curl) still got a cheerful lie.
 *
 * 409 CONFLICT, not 403 or 404: the caller is authorised and the project exists. What
 * is wrong is the TARGET — this project has no Evermind of its own, and the one it
 * reads from belongs to another project. The response names that project so the caller
 * can retry against it, which is the difference between a refusal and a dead end.
 *
 * Reads deliberately do NOT go through this: inheriting a container's Evermind for
 * reads is the intended behaviour and is why an IDE build gets useful recall at all.
 */
async function refuseInheritedWrite(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
): Promise<Response | null> {
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  if (effectiveId === projectId) return null;
  return json({
    error: 'This build has no Evermind of its own — it reads the one belonging to its '
      + 'container project. Write to that project instead, or seed an Evermind here first.',
    code: 'evermind_inherited_read_only',
    projectId,
    inheritedFromProjectId: effectiveId,
  }, 409);
}

// ── Shared core handlers (auth-agnostic) ──────────────────────────────────────

async function headCore(env: Env, db: Db, tenantId: number, projectId: number): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  // An IDE build without its own Evermind inherits its container project's.
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  const head = await getProjectEvermindHead(env, db, tenantId, effectiveId);
  const inherited = effectiveId !== projectId;
  return json({ version: head.version, ref: head.ref, mode: head.mode, name: head.name, contributions: head.contributions, inferenceEnabled: head.inferenceEnabled, teacherModel: head.teacherModel, lastLearnedAt: head.lastLearnedAt, seeded: head.version > 0, quarantinedAt: head.quarantinedAt, quarantineReason: head.quarantineReason, codingGate: evermindQualifiesForCoding(head), inherited, ...(inherited ? { inheritedFromProjectId: effectiveId } : {}) });
}

/**
 * List ALL Everminds this project targets — its own head plus the heads of the IDE
 * builds grouped under it (`resolveEvermindTargets`). The one enumeration a surface uses
 * to show/triage "which Everminds does this project have"; each carries its id + ref +
 * version so a fan-out is legible. Cached via the resolver.
 */
async function targetsCore(env: Env, db: Db, tenantId: number, projectId: number): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const heads = await resolveEvermindTargets(env, db, tenantId, projectId);
  return json({
    targets: heads.map((h) => ({
      projectId: h.projectId,
      ref: h.ref,
      version: h.version,
      name: h.name,
      mode: h.mode,
      inferenceEnabled: h.inferenceEnabled,
      seeded: h.version > 0,
    })),
  });
}

/** Read the inspection console payload: head summary + queued depth + recent-learned ring. */
async function contributionsCore(env: Env, db: Db, tenantId: number, projectId: number): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  // Same inheritance as headCore — the console must not report "Not set up" for an
  // IDE build whose container project has a live Evermind.
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  const payload = await getProjectEvermindContributions(env, db, tenantId, effectiveId);
  // Tell the console WHOSE Evermind it is looking at.
  //
  // Inheritance is the intended model for non-`evermind` builds (see the decision
  // note on `ideProjectRoutes`' create handler), but until now it was invisible: the
  // console read the CONTAINER's head — so `seeded: true`, stats rendered — while
  // every mutation on that panel (seed-from-model, mode, inference, teacher, teach,
  // flush) posts to the RAW project id, which has no `project_evermind` row. Those
  // writes updated zero rows and returned OK, so the panel offered management
  // controls that silently did nothing.
  //
  // Surfacing `inherited` lets the console render read-only and point at the owner
  // instead. This is a projection, not a change to the cached payload — the cache
  // key is the effective project's version token and must stay that way.
  const inherited = effectiveId !== projectId;
  return json({
    ...payload,
    inherited,
    ...(inherited ? { inheritedFromProjectId: effectiveId } : {}),
  });
}

/**
 * Poll ONE enqueued contribution's outcome.
 *
 * `/learn-text` returns the moment the contribution is queued — the frontier teacher
 * only runs later, in the coordinator's debounced merge alarm — so the POST's 200 can
 * only ever mean "accepted", never "taught". This is the read that lets a surface
 * resolve its optimistic state into the real one: still pending, merged (with the
 * teacher provenance the ring recorded), or dropped without becoming a memory.
 *
 * Follows the same inheritance as the console's other reads: an IDE build with no
 * Evermind of its own polls its container's coordinator, which is where its
 * contribution was actually enqueued.
 */
async function contributionStatusCore(env: Env, db: Db, tenantId: number, projectId: number, contributionId: number): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  if (!Number.isInteger(contributionId) || contributionId <= 0) return json({ error: 'contributionId must be a positive integer' }, 400);
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  return json(await getProjectEvermindContributionStatus(env, tenantId, effectiveId, contributionId));
}

/**
 * Validate: rank which learned memories would answer a candidate task prompt (the
 * "what would this recall?" preview). Read-only — never teaches or merges; the
 * result is cached behind the head version token + a prompt hash.
 */
async function validateCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const body = await parseOptionalBody(c, PromptBody);
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  if (!prompt.trim()) return json({ error: 'prompt is required' }, 400);
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  return json(await validateProjectEvermindRecall(env, db, tenantId, effectiveId, prompt));
}

/**
 * Reply-time recall — for a project-scoped Brain turn, return the learned memories
 * most relevant to the user's message plus the project's learning posture, so the
 * run loop can ground the answer on them and surface recall/learn/reconcile steps.
 * Read-only (never teaches); reuses the cached lexical ranker. An empty/absent
 * query yields an empty (non-error) result so the loop just skips the memory steps.
 */
async function recallCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const body = await parseOptionalBody(c, RecallBody);
  const query = typeof body.query === 'string' ? body.query : '';
  // The ASKING conversation. Optional: a global chat, or a caller that tracks none,
  // recalls project-wide exactly as before. When present, this chat's own memories
  // take precedence over the rest of the project's — see `evermindChatTiering`.
  const chatId = Number.isInteger(body.chatId) && (body.chatId as number) > 0 ? (body.chatId as number) : null;
  // Recall from the Evermind this project actually reads — the one its head badge and
  // Evermind view show. Recalling the raw id named the container's own default head
  // ("v115") while every other surface showed the project's Evermind build ("v10217").
  const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
  return json(await recallProjectEvermindMemory(env, db, tenantId, effectiveId, query, { chatId }));
}

async function artifactCore(env: Env, db: Db, tenantId: number, projectId: number, versionQ: string | undefined, file: 'model.evermind' | 'tokenizer.json'): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  if (!env.UPLOADS) return json({ error: 'R2 artifact storage not configured' }, 503);
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  const qv = Number(versionQ);
  const version = Number.isInteger(qv) && qv > 0 ? qv : head.version;
  if (version <= 0) return json({ error: 'project Evermind not seeded' }, 404);
  const obj = await env.UPLOADS.get(`${projectEvermindRef(tenantId, projectId, version)}/${file}`);
  if (!obj) return json({ error: `${file} version ${version} not found` }, 404);
  return new Response(obj.body, {
    headers: {
      'Content-Type': file === 'model.evermind' ? 'application/octet-stream' : 'application/json',
      'X-Evermind-Version': String(version),
      // Immutable per version — safe to cache hard on the client (pull-on-boundary).
      'Cache-Control': 'private, max-age=86400, immutable',
    },
  });
}

/** Bytes of JSON envelope allowed around the base64 delta before the body is refused
 *  unread — the declared length is checked BEFORE parsing, so a runaway push costs a
 *  header read, not an 8 MiB+ JSON parse on the request path. */
const DELTA_ENVELOPE_BYTES = 64 * 1024;

/**
 * Delta-path learn — the ON-PREM RUNNER's door (agent-runtime `project-evermind-delta`).
 * The host pulled the head PINNED to a version, fitted a private copy on its run, and
 * pushes only the sparse diff `{ diff, baseVersion, weight?, label? }`; the coordinator
 * merely FedAvg-merges it. Contract (shape, cap, unseeded/frozen/stale refusals) lives
 * in `evermindDeltaLearn`; the coordinator's answer is returned verbatim so the
 * producer can branch on 409 + `headVersion` (rebase) vs everything else.
 *
 * Single-target on BOTH front doors — never fanned out like the text door: a delta is
 * only meaningful against the exact head it was diffed from, and a sibling Evermind has
 * different weights.
 */
async function learnCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const declared = Number(c.req.header('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > MAX_DELTA_B64_CHARS + DELTA_ENVELOPE_BYTES) {
    return json({ error: `delta too large (max ${MAX_DELTA_B64_CHARS} base64 characters)` }, 413);
  }
  const body = await parseOptionalBody(c, zJsonObject);
  // A delta aimed at a FEDERATED ML HEAD (its `target` names a registered head) merges
  // into that head, through its own door — see `projectEvermindMlHeadCores`.
  const headDoor = mlHeadDoorFor(body.target);
  if (headDoor) return mlHeadLearnCore(env, tenantId, projectId, body, headDoor);
  const inheritedBlock = await refuseInheritedWrite(env, db, tenantId, projectId);
  if (inheritedBlock) return inheritedBlock;
  // The engine's `parseDeltaLearnPayload` owns the delta contract (and reads an absent
  // body as `{}`); the route only refuses a body that is not a JSON object.
  // It also refuses any other ML-head target (`ml:<task>` with no head door): this door
  // merges into the model checkpoint only. The refusal has the coordinator's `{ ok: false, error }` shape.
  const parsed = parseDeltaLearnPayload(body);
  if (!parsed.ok) {
    const refused = deltaParseRefusal(parsed);
    return json(refused.body, refused.status);
  }
  const result = await dispatchProjectEvermindLearn(env, tenantId, projectId, parsed.payload);
  return json(result.body, result.status);
}

/**
 * Text-path learn — the UNIFIED producer door. A surface (IDE/cloud/on-prem) POSTs
 * raw run text; the coordinator adapts+diffs it IN ITS ALARM, so no caller pays
 * training CPU. `{ text, weight? }`.
 */
/**
 * Contribute run/teach text to a project's Evermind. `fanOut` distinguishes the two
 * callers of this door: the on-prem RUN contribution (agent front door) targets the
 * project's WHOLE Evermind set (self + IDE builds) via {@link contributeTextToProjectEverminds};
 * the explicit "Teach a task" UI (JWT front door) targets the ONE Evermind in the URL.
 */
async function learnTextCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context, fanOut = false): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const inheritedBlock = await refuseInheritedWrite(env, db, tenantId, projectId);
  if (inheritedBlock) return inheritedBlock;
  const body = await parseOptionalBody(c, LearnTextBody);
  const text = typeof body.text === 'string' ? body.text : '';
  if (!text.trim()) return json({ error: 'text is required' }, 400);
  const prompt = typeof body.prompt === 'string' ? body.prompt : undefined;
  const weight = typeof body.weight === 'number' ? body.weight : undefined;
  if (fanOut) {
    const contributed = await contributeTextToProjectEverminds(env, db, tenantId, projectId, text, weight, prompt);
    // The pipeline ledger is the extraction-rate denominator. A failed insert must
    // not turn an accepted teach into a 500 — the weight write already happened —
    // and it is not on the response path (it reports its own failures).
    c.executionCtx.waitUntil(recordLearningRun(env, db, tenantId, projectId, text));
    // `baseVersion` kept for on-prem back-compat (it reads a single version); `contributed`
    // names every Evermind that received the text.
    return json({ ok: true, contributed, ...(contributed[0] ? { baseVersion: contributed[0].version } : {}) });
  }
  const result = await dispatchProjectEvermindLearnText(env, tenantId, projectId, text, weight, prompt);
  if (result.status < 300) c.executionCtx.waitUntil(recordLearningRun(env, db, tenantId, projectId, text));
  return json(result.body, result.status);
}

/**
 * Batch "Import from builderforce-memory" — the VS Code Evermind console reads the
 * local memory snapshot and POSTs its entries `{ entries: [{ key, text, prompt? }] }`.
 * Each is folded into THIS Evermind and a single flush merges them, so the editor can
 * then compact the absorbed entries to stubs. Manager-gated (a training write).
 */
async function extractMemoriesCore(env: Env, db: Db, tenantId: number, projectId: number, c: Context): Promise<Response> {
  if (!(await projectInTenantCached(env, db, tenantId, projectId))) return json({ error: 'project not found' }, 404);
  const inheritedBlock = await refuseInheritedWrite(env, db, tenantId, projectId);
  if (inheritedBlock) return inheritedBlock;
  const body = await parseOptionalBody(c, ExtractMemoriesBody);
  if (!Array.isArray(body.entries)) return json({ error: 'entries[] is required' }, 400);
  const entries: MemoryExtractEntry[] = [];
  for (const raw of body.entries) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const key = typeof r.key === 'string' ? r.key : '';
    const text = typeof r.text === 'string' ? r.text : '';
    if (!key || !text.trim()) continue;
    entries.push({
      key,
      text,
      ...(typeof r.prompt === 'string' ? { prompt: r.prompt } : {}),
      ...(typeof r.weight === 'number' ? { weight: r.weight } : {}),
    });
  }
  if (entries.length === 0) return json({ error: 'no valid entries (each needs a key + non-empty text)' }, 400);
  if (entries.length > MEMORY_EXTRACT_MAX_ENTRIES) return json({ error: `too many entries (max ${MEMORY_EXTRACT_MAX_ENTRIES})` }, 400);
  const syncFacts = body.persistProjectFacts === true && body.syncProjectFacts === true
    && entries.every(({ key, text }) => readProjectMemoryFact({ kind: PROJECT_MEMORY_FACT_KIND, key, statement: text.trim() }, false));
  const out = await extractMemoriesToEvermind(env, db, tenantId, projectId, entries, { persistProjectFacts: body.persistProjectFacts && !syncFacts });
  if (!out.ok) return json({ error: out.error }, out.status);
  return json({ ...out.result, ...(syncFacts ? { projectFactDelivery: 'outbox' } : {}) });
}

const pid = (c: Context): number => Number(c.req.param('projectId'));

/** Wall-clock budget for one test-bench generation. Well inside a Worker's CPU
 *  allowance, so an over-long run returns a flagged partial rather than being killed
 *  mid-request with a 5xx the operator cannot interpret. */
const PROBE_DEADLINE_MS = 8000;

/**
 * ONE router for both front doors. The JWT door (`/api/projects`) serves everything;
 * the agent-host door (`/api/agent/projects`) serves only the replica-sync + learn
 * subset, and its learn-text fans out (an on-prem RUN contributes to the whole set).
 */
export function createProjectEvermindRoutes(db: Db, door: FrontDoor = tenantDoor): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();
  // Scoped to the evermind paths: a catch-all `use('*')` would also gate the other
  // routers sharing this mount (run-context accepts a JWT on the agent prefix too).
  router.use('/:projectId/evermind/*', door.auth);
  const t = (c: Context) => c.get('tenantId') as number;

  router.get('/:projectId/evermind/head', (c) => headCore(c.env as Env, db, t(c), pid(c)));
  router.get('/:projectId/evermind/targets', (c) => targetsCore(c.env as Env, db, t(c), pid(c)));
  router.get('/:projectId/evermind/model', (c) => artifactCore(c.env as Env, db, t(c), pid(c), c.req.query('version'), 'model.evermind'));
  router.get('/:projectId/evermind/tokenizer', (c) => artifactCore(c.env as Env, db, t(c), pid(c), c.req.query('version'), 'tokenizer.json'));
  // On-prem RUNNER delta push (the host ran the fit itself) — see learnCore.
  router.post('/:projectId/evermind/learn', (c) => learnCore(c.env as Env, db, t(c), pid(c), c));
  // A federated ML head's merged parameters (a host's fleet head) — see projectEvermindMlHeadCores.
  router.get('/:projectId/evermind/ml-head', async (c) => {
    if (!(await projectInTenantCached(c.env as Env, db, t(c), pid(c)))) return json({ error: 'project not found' }, 404);
    return mlHeadReadCore(c.env as Env, t(c), pid(c), c.req.query('target'));
  });
  router.post('/:projectId/evermind/learn-text', (c) => learnTextCore(c.env as Env, db, t(c), pid(c), c, door.agentHost));
  if (door.agentHost) return router;

  router.get('/:projectId/evermind/contributions', (c) => contributionsCore(c.env as Env, db, t(c), pid(c)));
  router.get('/:projectId/evermind/contribution/:contributionId', (c) => contributionStatusCore(c.env as Env, db, t(c), pid(c), Number(c.req.param('contributionId'))));
  router.post('/:projectId/evermind/validate', (c) => validateCore(c.env as Env, db, t(c), pid(c), c));
  router.post('/:projectId/evermind/recall', (c) => recallCore(c.env as Env, db, t(c), pid(c), c));
  /** Import a batch of raw memories (VS Code "Import from builderforce-memory") + flush. */
  router.post('/:projectId/evermind/extract-memories', requireRole(TenantRole.MANAGER), (c) => extractMemoriesCore(c.env as Env, db, t(c), pid(c), c));

  /** Seed the base model (version 1) from a published `.evermind` blob (manager). */
  // Deliberately NOT guarded by `refuseInheritedWrite`: seeding is precisely how an
  // inheriting build STOPS inheriting. Refusing it would make inheritance a one-way
  // trap — the build could never get an Evermind of its own.
  router.post('/:projectId/evermind/seed', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    if (!c.env.UPLOADS) return c.json({ error: 'R2 artifact storage not configured' }, 503);

    const body = await parseOptionalBody(c, SeedBody);
    const modelB64 = typeof body.model === 'string' ? body.model : '';
    const tokenizer = body.tokenizer as { vocab?: unknown; merges?: unknown } | undefined;
    if (!modelB64) return c.json({ error: 'model (base64 .evermind) is required' }, 400);
    if (!tokenizer || typeof tokenizer.vocab !== 'object' || !Array.isArray(tokenizer.merges)) {
      return c.json({ error: 'tokenizer { vocab, merges } is required' }, 400);
    }

    let modelBlob: ArrayBuffer;
    try {
      const bin = atob(modelB64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      modelBlob = bytes.buffer;
      const verdict = EvermindModelPackage.fromBlob(modelBlob).validate();
      if (!verdict.ok) return c.json({ error: `invalid .evermind artifact: ${verdict.errors.join('; ')}` }, 400);
    } catch (err) {
      return c.json({ error: `could not parse .evermind artifact: ${err instanceof Error ? err.message : String(err)}` }, 400);
    }

    const head = await seedProjectEvermind(c.env as Env, db, c.env.UPLOADS, {
      tenantId, projectId,
      ...(typeof body.name === 'string' ? { name: body.name } : {}),
      modelBlob,
      tokenizer: { vocab: tokenizer.vocab as Record<string, number>, merges: tokenizer.merges as string[] },
    });
    return c.json({ seeded: true, version: head.version, ref: head.ref, mode: head.mode }, 201);
  });

  /**
   * Seed the base model from an ALREADY-PUBLISHED Studio Evermind model (manager).
   * Body: { slug, name? }. Server-side copy — reads the published model's two R2
   * objects (`<ref>/model.evermind` + `<ref>/tokenizer.json`) and seeds the project
   * base, so the browser never round-trips the model blob. This is the practical
   * "Enable project Evermind" path the UI drives.
   */
  // Same exemption as `/seed` above — this is the other way a project acquires its own
  // Evermind, so it must remain reachable while the project is still inheriting.
  router.post('/:projectId/evermind/seed-from-model', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const env = c.env as Env;

    const body = await parseOptionalBody(c, SlugNameBody);
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!slug) return c.json({ error: 'slug (a published Evermind model) is required' }, 400);

    // Shared server-side R2 copy → project base (same path the create-time recipe uses).
    // A refusal (unknown slug, broken artifact, unconfigured store) is a
    // `SeedFromPublishedError` carrying its own status; `app.onError` renders it
    // through `statusOf` — no handler here catches anything.
    await seedProjectEvermindFromPublished(
      env, db, tenantId, projectId, slug,
      typeof body.name === 'string' ? body.name : undefined,
    );
    const head = await getProjectEvermindHead(env, db, tenantId, projectId);
    return c.json({ seeded: true, version: head.version, ref: head.ref, mode: head.mode, inferenceEnabled: head.inferenceEnabled }, 201);
  });

  /** Set the learning mode (manager). Body: { mode: 'connected' | 'offline-frozen' }. */
  router.patch('/:projectId/evermind/mode', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const body = await parseOptionalBody(c, ModeBody);
    const mode = body.mode === 'offline-frozen' || body.mode === 'connected' ? (body.mode as ProjectEvermindMode) : null;
    if (!mode) return c.json({ error: "mode must be 'connected' or 'offline-frozen'" }, 400);
    await setProjectEvermindMode(c.env as Env, db, tenantId, projectId, mode);
    const head = await getProjectEvermindHead(c.env as Env, db, tenantId, projectId);
    return c.json({ ok: true, mode: head.mode });
  });

  /** Toggle whether this project's agent runs execute ON its Evermind (manager).
   *  Body: { enabled: boolean }. The emitter of the `project_evermind:<id>` pin.
   *  ENABLING is BENCHMARK-GATED: the head must pass a coherence probe (it can't be
   *  promoted to serve while it produces gibberish) — a 422 with the probe samples
   *  explains a refusal. `force:true` bypasses the probe (deliberate operator override). */
  router.patch('/:projectId/evermind/inference', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const body = await parseOptionalBody(c, InferenceBody);
    if (typeof body.enabled !== 'boolean') return c.json({ error: 'enabled (boolean) is required' }, 400);
    const head = await getProjectEvermindHead(env, db, tenantId, projectId);
    if (body.enabled && head.version <= 0) {
      return c.json({ error: 'seed a base model before enabling inference' }, 409);
    }
    // Gate the enable on the coherence probe unless the operator forces it. The probe
    // needs the R2 store; if it isn't bound we allow the toggle (serve-time gate + the
    // auto-quarantine still protect users).
    const store = env.UPLOADS as ArtifactStore | undefined;
    const assessReadiness = body.enabled && body.force !== true && store
      ? (ref: string) => assessEvermindCoherence(store, ref)
      : undefined;
    const result = await setProjectEvermindInference(env, db, tenantId, projectId, body.enabled, { ...(assessReadiness ? { assessReadiness } : {}) });
    if (!result.ok) {
      return c.json({
        error: 'This Evermind is not coherent enough to serve yet — it produced gibberish on the readiness probe. Retrain or set a frontier teacher, then try again (or force to override).',
        reason: result.reason,
        readiness: result.readiness,
      }, 422);
    }
    return c.json({ ok: true, inferenceEnabled: result.inferenceEnabled });
  });

  /**
   * RECORD A CODING EVAL (manager) — the write path from builderforce-memory's
   * `EvalHarness` into the Evermind coding-quality gate (operator decision 2026-09-12:
   * Evermind serves IDE coding turns only at ≥ 90% of the frontier baseline).
   *
   * Body: `{ version, evermind: EvalReport, baseline: EvalReport, baselineModel? }` —
   * the same coding dataset run through the harness against this head and against the
   * frontier baseline. Both reports must be the SAME eval (dataset + case count) or the
   * ratio compares nothing (400). `version` must still be the head: a merge in between
   * makes the eval stale, so it is refused with 409 + `headVersion` rather than vouching
   * for weights it never scored. Returns the gate's new verdict. Recording an eval never
   * turns inference ON — it only lets an already-enabled head serve coding turns.
   */
  router.post('/:projectId/evermind/coding-eval', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    // `codingEvalFromReports` owns the report contract; the route only refuses a non-object.
    const body = await parseOptionalBody(c, zJsonObject);
    const parsed = codingEvalFromReports({
      version: typeof body.version === 'number' ? body.version : Number.NaN,
      evermind: body.evermind,
      baseline: body.baseline,
      baselineModel: body.baselineModel,
      evaluatedAt: new Date(),
    });
    if (!parsed.ok) return c.json({ error: parsed.error }, 400);
    const result = await recordProjectEvermindCodingEval(env, db, tenantId, projectId, parsed.eval);
    if (!result.ok) return c.json({ error: result.error, headVersion: result.headVersion }, 409);
    return c.json({ ok: true, codingGate: result.gate });
  });

  /** Pin/clear the frontier-LLM TEACHER (manager). Body: { model: string | null }.
   *  A non-empty model id makes the coordinator distill runs through that frontier
   *  model; null/empty clears it (self-learning on raw run text only). */
  router.patch('/:projectId/evermind/teacher', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const body = await parseOptionalBody(c, TeacherBody);
    if (body.model != null && typeof body.model !== 'string') {
      return c.json({ error: 'model must be a string or null' }, 400);
    }
    const model = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : null;
    if (model) {
      // Refuse an id that routes nowhere. Dispatch would silently fall back to the
      // default vendor, which has never heard of it, so EVERY coordinator alarm
      // would 503 forever with nothing to self-correct it (see isRoutableModel).
      if (!isRoutableModel(model)) {
        return c.json({
          error: `'${model}' is not a routable model id. Use a catalog id or an explicit vendor prefix (e.g. 'direct/xai/grok-4.6', 'xai-oauth/grok-4.6').`,
        }, 400);
      }
      // Setting a frontier teacher IS frontier use — gate it on frontier access
      // (paid plan OR a connected BYO account OR superadmin). Clearing (model=null)
      // stays open so a downgraded tenant can always turn distillation off.
      const gate = await requireFrontierAccess(c);
      if (gate) return gate;
      // Only meaningful once seeded — a teacher distils INTO a base model.
      const head = await getProjectEvermindHead(c.env as Env, db, tenantId, projectId);
      if (head.version <= 0) return c.json({ error: 'seed a base model before setting a teacher' }, 409);
    }
    await setProjectEvermindTeacher(c.env as Env, db, tenantId, projectId, model);
    return c.json({ ok: true, teacherModel: model });
  });

  /**
   * TEST BENCH — run a prompt through the head and see EXACTLY what it produces,
   * graded by the same gate the serve path applies (manager; it costs CPU).
   *
   * This is the answer to "how does a person validate what the model will produce?".
   * `validate` only ever previewed which learned MEMORIES would be recalled — it never
   * generated a single token, so the only way to discover that a head emitted gibberish
   * was for a user to receive some. Body: `{ prompt?, maxTokens?, temperature?, seed? }`.
   * With no prompt it runs the standard readiness suite (the identical probe the
   * enable-inference gate uses), so "will this pass the gate?" is answerable up front.
   */
  // POST, but a READ: it samples the head this project actually serves from and
  // mutates nothing, so it follows the same inheritance every other read does.
  router.post('/:projectId/evermind/probe', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const store = env.UPLOADS as ArtifactStore | undefined;
    if (!store) return c.json({ error: 'R2 artifact storage not configured' }, 503);
    // Reads inherit (an IDE build probes the head it actually serves from).
    const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
    const head = await getProjectEvermindHead(env, db, tenantId, effectiveId);
    if (head.version <= 0 || !head.ref) return c.json({ error: 'this project’s Evermind is not set up yet' }, 409);

    const body = await parseOptionalBody(c, ProbeBody);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
    const opts = {
      ...(typeof body.maxTokens === 'number' ? { maxTokens: Math.min(Math.max(16, body.maxTokens), 512) } : {}),
      ...(typeof body.temperature === 'number' ? { temperature: Math.min(Math.max(0, body.temperature), 2) } : {}),
      ...(typeof body.seed === 'number' ? { seed: body.seed } : {}),
      // Generation is synchronous CPU on THIS request. The token clamp above bounds
      // how much work is asked for, but not how long it takes — a large head on a
      // slow isolate could approach the Worker CPU limit and die with no message and
      // no output. The budget turns that into a partial answer flagged `truncated`.
      deadlineMs: PROBE_DEADLINE_MS,
    };

    try {
      if (!prompt) {
        // Readiness suite — the same verdict the enable gate will reach.
        const readiness = await assessEvermindCoherence(store, head.ref);
        return c.json({
          version: head.version, projectId: effectiveId, mode: 'readiness' as const,
          ready: readiness.ready, passRate: readiness.passRate, samples: readiness.samples,
        });
      }
      const sample = await probeEvermindGeneration(store, head.ref, prompt, opts);
      return c.json({
        version: head.version, projectId: effectiveId, mode: 'prompt' as const,
        ready: sample.coherent, passRate: sample.coherent ? 1 : 0, samples: [sample], usage: sample.usage,
        // A run cut short by the budget is reported as such: an incoherent verdict on
        // a half-finished generation says something about the CLOCK, not the model.
        truncated: sample.truncated, elapsedMs: sample.elapsedMs,
      });
    } catch (err) {
      // A broken/absent artifact is an operator-visible condition, not a 500 mystery.
      return c.json({ error: err instanceof Error ? err.message : 'could not run the model' }, 422);
    }
  });

  /**
   * RE-SEED — replace this Evermind's weights with a fresh base, as a new version
   * (manager). Body: `{ slug? }` — a published Studio model, or omitted for a fresh
   * starter base.
   *
   * The repair door for a head that trained itself into gibberish. Until now
   * `seedProjectEvermind` deliberately refused to clobber an existing head, so a bad
   * model could be quarantined but never fixed from the product — "retrain or re-seed"
   * was an operator action with nowhere to perform it. Inference is left OFF: a fresh
   * base has proven nothing and must re-earn the right to serve through the same
   * benchmark gate as any other enable.
   */
  router.post('/:projectId/evermind/reseed', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    if (!env.UPLOADS) return c.json({ error: 'R2 artifact storage not configured' }, 503);

    const body = await parseOptionalBody(c, SlugNameBody);
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    const name = typeof body.name === 'string' ? body.name : undefined;

    if (slug) {
      // Refusals carry their own status (`SeedFromPublishedError`); the global
      // handler renders them through `statusOf` — nothing is caught here.
      await seedProjectEvermindFromPublished(env, db, tenantId, projectId, slug, name, { replace: true });
    } else {
      // No slug → a fresh STARTER base. Deliberately allowed: a project whose model is
      // unusable is better off back at a clean learnable substrate than stuck on it.
      const { modelBlob, tokenizer } = generateDefaultEvermindBase();
      await reseedProjectEvermind(env, db, env.UPLOADS, { tenantId, projectId, ...(name ? { name } : {}), modelBlob, tokenizer });
    }
    const head = await getProjectEvermindHead(env, db, tenantId, projectId);
    return c.json({ ok: true, version: head.version, ref: head.ref, inferenceEnabled: head.inferenceEnabled, quarantinedAt: head.quarantinedAt });
  });

  /**
   * REINDEX — recompute every learned memory's recall embedding against the CURRENT
   * head (manager). Embeddings are computed at merge time with the model as it was
   * then, while recall embeds the QUERY with today's model, so retrieval quality decays
   * silently as the model learns. Nothing re-derived them until now.
   */
  router.post('/:projectId/evermind/reindex', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const result = await reindexProjectEvermindRecall(c.env as Env, tenantId, projectId);
    return statusResponse(c, result.body, result.status, { source: 'presentation/routes/projectEvermindRoutes.ts', operation: 'reindexRecall' });
  });

  /**
   * CLEAN UP — drop queued-but-unmerged contributions and/or purge the memory-first
   * Q&A cache (manager). Body: `{ pending?: boolean, qaCache?: boolean }`, both default
   * true. Durable facts and everything already LEARNED are never touched here; use the
   * knowledge analyzer to repair learned knowledge.
   */
  router.post('/:projectId/evermind/cleanup', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const body = await parseOptionalBody(c, CleanupBody);
    const doPending = body.pending !== false;
    const doQa = body.qaCache !== false;

    let discarded = 0;
    if (doPending) {
      const res = await discardProjectEvermindPending(env, tenantId, projectId);
      discarded = typeof res.body['discarded'] === 'number' ? (res.body['discarded'] as number) : 0;
    }
    const cachedAnswers = doQa ? await purgeProjectQaCache(env, db, tenantId, projectId) : 0;
    return c.json({ ok: true, discarded, cachedAnswers });
  });

  /**
   * ANALYZE — audit what this Evermind has learned and (optionally) fix it (manager).
   *
   * GET-shaped POST with `{ apply?: boolean, findings?: [...] }`:
   *   - no `apply` → read-only review; returns per-memory verdicts + proposed corrections
   *     so the operator sees what would change before anything does;
   *   - `apply: true` → repairs. With `findings` supplied, exactly those are applied
   *     (the operator's selection); without, the analysis is re-run and every actionable
   *     finding applied.
   *
   * Frontier-gated when it reaches a frontier model: reviewing knowledge with Opus is
   * frontier use. The local coherence screen alone needs no gate, but the endpoint runs
   * both, so the gate is applied up front for honesty about what it will spend.
   */
  // The learning-pipeline ledger (roadmap 07bc5793). Manager-only: it is the
  // curation surface, not a second weight store.
  router.get('/:projectId/evermind/learning', requireRole(TenantRole.MANAGER), async (c) => {
    const projectId = pid(c);
    if (!projectId) return c.json({ error: 'invalid project id' }, 400);
    if (!(await projectInTenantCached(c.env as Env, db, t(c), projectId))) return c.json({ error: 'project not found' }, 404);
    return c.json(await learningPipelineReport(db, t(c), projectId));
  });

  router.post('/:projectId/evermind/learning/baseline', requireRole(TenantRole.MANAGER), async (c) => {
    const projectId = pid(c);
    if (!projectId) return c.json({ error: 'invalid project id' }, 400);
    if (!(await projectInTenantCached(c.env as Env, db, t(c), projectId))) return c.json({ error: 'project not found' }, 404);
    return c.json(await captureLearningBaseline(c.env as Env, db, t(c), projectId));
  });

  const CandidateBody = z.object({
    verdict: z.enum(['approved', 'rejected']).optional(),
    benchBefore: z.number().finite().optional(),
    benchAfter: z.number().finite().optional(),
  });

  router.post('/:projectId/evermind/learning/candidates/:candidateId', requireRole(TenantRole.MANAGER), async (c) => {
    const projectId = pid(c);
    if (!projectId) return c.json({ error: 'invalid project id' }, 400);
    const candidateId = Number(c.req.param('candidateId'));
    if (!Number.isInteger(candidateId) || candidateId <= 0) return c.json({ error: 'invalid candidate id' }, 400);
    if (!(await projectInTenantCached(c.env as Env, db, t(c), projectId))) return c.json({ error: 'project not found' }, 404);
    const body = await parseOptionalBody(c, CandidateBody);
    const reviewer = c.get('userId');
    const reviewed = await reviewLearningCandidate(
      db, t(c), projectId, candidateId, body?.verdict ?? 'approved',
      typeof reviewer === 'string' ? reviewer : null,
    );
    if (!reviewed) return c.json({ error: 'candidate not found' }, 404);
    return c.json(reviewed);
  });

  router.post('/:projectId/evermind/learning/candidates/:candidateId/transfer', requireRole(TenantRole.MANAGER), async (c) => {
    const projectId = pid(c);
    if (!projectId) return c.json({ error: 'invalid project id' }, 400);
    const candidateId = Number(c.req.param('candidateId'));
    if (!Number.isInteger(candidateId) || candidateId <= 0) return c.json({ error: 'invalid candidate id' }, 400);
    if (!(await projectInTenantCached(c.env as Env, db, t(c), projectId))) return c.json({ error: 'project not found' }, 404);
    const body = await parseOptionalBody(c, CandidateBody);
    const transferred = await transferLearningCandidate(
      c.env as Env, db, t(c), projectId, candidateId,
      { before: body?.benchBefore, after: body?.benchAfter, reviewerId: c.get('userId') as string | undefined },
    );
    if (!transferred.ok) return c.json({ error: transferred.error, ...(transferred.code ? { code: transferred.code } : {}) }, transferred.status as 404 | 409 | 503);
    return c.json(transferred);
  });

  router.post('/:projectId/evermind/analyze', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    const env = c.env as Env;
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const gate = await requireFrontierAccess(c);
    if (gate) return gate;

    const body = await parseOptionalBody(c, AnalyzeBody);
    const limit = typeof body.limit === 'number' ? body.limit : undefined;
    // Analysis + repair both operate on the head this project actually serves from.
    const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);

    if (body.apply !== true) {
      return c.json(await analyzeProjectEvermindKnowledge(env, db, tenantId, effectiveId, { ...(limit ? { limit } : {}) }));
    }

    // Apply: prefer the operator's explicit selection; otherwise re-analyze and fix all.
    let findings: KnowledgeFinding[];
    if (Array.isArray(body.findings)) {
      findings = body.findings.filter((f): f is KnowledgeFinding =>
        !!f && typeof f === 'object' && typeof (f as KnowledgeFinding).id === 'number' && typeof (f as KnowledgeFinding).verdict === 'string');
      if (findings.length === 0) return c.json({ error: 'findings[] contained no applicable entries' }, 400);
    } else {
      findings = (await analyzeProjectEvermindKnowledge(env, db, tenantId, effectiveId, { ...(limit ? { limit } : {}) })).findings;
    }
    const repair = await applyKnowledgeRepairs(env, db, tenantId, effectiveId, findings);
    return c.json({ ok: true, ...repair });
  });

  /** Force a merge NOW ("Learn now" / distill) instead of waiting out the debounce
   *  window (manager). The coordinator gates seeded/frozen itself, so a frozen model
   *  simply merges nothing. Returns { merged, version, pending }. */
  router.post('/:projectId/evermind/flush', requireRole(TenantRole.MANAGER), async (c) => {
    const tenantId = t(c);
    const projectId = pid(c);
    if (!(await projectInTenantCached(c.env as Env, db, tenantId, projectId))) return c.json({ error: 'project not found' }, 404);
    const inheritedBlock = await refuseInheritedWrite(c.env as Env, db, tenantId, projectId);
    if (inheritedBlock) return inheritedBlock;
    const result = await flushProjectEvermind(c.env as Env, tenantId, projectId);
    return statusResponse(c, result.body, result.status, { source: 'presentation/routes/projectEvermindRoutes.ts', operation: 'flush' });
  });

  return router;
}
