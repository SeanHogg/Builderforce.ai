/**
 * Recall — Validate (rank the learned memories for a prompt), the reply-time recall the
 * Brain run loop consumes, and the cloud-run "prior lessons" prompt block.
 */
import { rankEvermindRecall, hashRecallQuery, type RankedEvermindRecall } from '@seanhogg/builderforce-memory/evermind';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { getOrSetCached, getCacheVersion } from '../../../infrastructure/cache/readThroughCache';
import { readJsonResponse } from '../../shared/readJsonResponse';
import { tierRecallByChat } from '../evermindChatTiering';
import { getProjectEvermindHead, versionKey, type ProjectEvermindMode } from './head';
import { resolveEffectiveEvermindProjectId } from './grouping';
import { coordinatorStub } from './coordinator';
import { getProjectEvermindContributions } from './contributions';

/** A scored recall match — a recent contribution plus its 0..1 relevance to a task. */
type ProjectEvermindValidateMatch = RankedEvermindRecall;

/** How a Validate ranking was produced: the model's own SSM embedding (semantic recall,
 *  matching what inference actually retrieves) or a lexical TF-cosine fallback used when
 *  the model/coordinator can't be reached. */
type ProjectEvermindRecallMethod = 'embedding' | 'lexical';

/**
 * The Validate result: for a candidate task prompt, which of the project Evermind's
 * learned memories would answer it (ranked, best first), plus the id of the top
 * match. Read-only preview — never teaches or merges.
 */
interface ProjectEvermindValidateResult {
  prompt: string;
  version: number;
  seeded: boolean;
  matches: ProjectEvermindValidateMatch[];
  /** Id of the best match (the memory most likely used to respond), or null if none. */
  primaryId: number | null;
  /** Which ranker produced these matches (surfaced so the UI can be honest about it). */
  method: ProjectEvermindRecallMethod;
}

/**
 * Ask the coordinator for SSM-embedding recall over the learned ring: it embeds the
 * query with the current model and cosine-ranks each memory's stored embedding.
 * Returns `{ matches:{id,score}[], method }`, or null when the binding is unset / the
 * call fails, so the caller falls back to lexical recall.
 */
async function dispatchProjectEvermindRecall(
  env: Env,
  tenantId: number,
  projectId: number,
  query: string,
): Promise<{ matches: Array<{ id: number; score: number }>; method: string } | null> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return null;
  try {
    const res = await stub.fetch('https://coordinator/recall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    if (!res.ok) return null;
    const body = await readJsonResponse<{ matches?: unknown; method?: unknown }>(res);
    if (!body || !Array.isArray(body.matches)) return null;
    const matches = body.matches.filter(
      (m): m is { id: number; score: number } =>
        !!m && typeof (m as { id?: unknown }).id === 'number' && typeof (m as { score?: unknown }).score === 'number',
    );
    return { matches, method: typeof body.method === 'string' ? body.method : 'embedding' };
  } catch {
    return null;
  }
}

/**
 * Validate: given a candidate task prompt, rank the project Evermind's recent learned
 * memories by how well each would answer it — the "which memory would be used to
 * respond?" preview behind the console's Validate button (and the reply-time grounding
 * in {@link recallProjectEvermindMemory}). Prefers the model's own SSM-EMBEDDING recall
 * (so the preview matches what inference actually retrieves) and falls back to the
 * lexical TF-cosine ranker when the coordinator/model can't be reached. Cached behind
 * the head version token + a prompt hash so a re-validate is free until the model
 * learns something new.
 */
export async function validateProjectEvermindRecall(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  prompt: string,
  opts: { limit?: number } = {},
): Promise<ProjectEvermindValidateResult> {
  const clean = prompt.trim().slice(0, 2000);
  // The console's Validate wants the top few; reply-time recall wants a POOL wide
  // enough that chat-tiering has something to promote from (a chat's own memory that
  // ranks 11th project-wide must still be reachable). The size is part of the cache
  // key — two callers asking for different depths are different questions.
  const limit = Math.max(1, Math.trunc(opts.limit ?? DEFAULT_VALIDATE_MATCHES));
  const token = await getCacheVersion(env, versionKey(tenantId, projectId));
  return getOrSetCached(
    env,
    `project_evermind:validate:${tenantId}:${projectId}:v:${token}:n${limit}:${hashRecallQuery(clean)}`,
    async (): Promise<ProjectEvermindValidateResult> => {
      const contrib = await getProjectEvermindContributions(env, db, tenantId, projectId);
      const base = { prompt: clean, version: contrib.version, seeded: contrib.seeded };

      // Prefer the model's own embedding recall (semantic, matches inference-time
      // retrieval). `method === 'embedding'` means it ran — even an empty match list is
      // an authoritative "nothing learned matches". Anything else → lexical fallback.
      const emb = await dispatchProjectEvermindRecall(env, tenantId, projectId, clean);
      if (emb && emb.method === 'embedding') {
        const byId = new Map(contrib.recent.map((e) => [e.id, e]));
        const matches: ProjectEvermindValidateMatch[] = emb.matches
          .map(({ id, score }): ProjectEvermindValidateMatch | null => {
            const e = byId.get(id);
            return e ? { ...e, score } : null;
          })
          .filter((m): m is ProjectEvermindValidateMatch => m != null)
          .slice(0, limit);
        return { ...base, matches, primaryId: matches[0]?.id ?? null, method: 'embedding' };
      }

      const matches = rankEvermindRecall(clean, contrib.recent, { limit });
      return { ...base, matches, primaryId: matches[0]?.id ?? null, method: 'lexical' };
    },
    { kvTtlSeconds: 30 },
  );
}

/** One recalled memory for a Brain reply — a learned exemplar + its relevance. */
interface ProjectEvermindRecallItem {
  id: number;
  text: string;
  score: number;
  /** Which tier this memory came from: `chat` = contributed by THIS conversation,
   *  `project` = the wider project (including memories with no chat recorded). */
  tier: 'chat' | 'project';
}

/** The reply-time recall payload the Brain run loop consumes (mirrors brain-embedded
 *  `EvermindRecallResult`): the project's learning posture + the recalled memories. */
interface ProjectEvermindRecallResult {
  seeded: boolean;
  version: number;
  mode: ProjectEvermindMode;
  items: ProjectEvermindRecallItem[];
  /** How the returned memories split across the two tiers. Surfaced so a recall is
   *  explainable — "6 from this chat, 2 from the project" — instead of the user having
   *  to guess why the assistant knows something. Both 0 when nothing was recalled. */
  tiers: { fromChat: number; fromProject: number };
}

/** Snippet length for a recalled memory shown in the chat (keeps the prompt block small). */
const RECALL_SNIPPET_CHARS = 240;

/** Matches the console's Validate preview returns when a caller does not say. */
const DEFAULT_VALIDATE_MATCHES = 8;

/** Memories a reply-time recall injects into the prompt. Unchanged by tiering — the
 *  tiers decide WHICH memories fill this budget, never how many. */
const RECALL_LIMIT = 8;

/**
 * Candidates ranked before chat-tiering picks {@link RECALL_LIMIT} of them.
 *
 * It has to exceed the return budget or tiering cannot do its job: a memory from THIS
 * chat that ranks below the top 8 project-wide would never enter the pool to be
 * promoted, and the chat would keep being answered with other conversations' memories
 * — the exact bug. Wide enough to reach a chat's own history, bounded so the cached
 * ranking stays small.
 */
const RECALL_CANDIDATE_POOL = 32;

/**
 * Recall the project Evermind's learned memories most relevant to `query`, for a
 * project-scoped Brain reply. Wraps {@link validateProjectEvermindRecall} (the same
 * cached lexical ranker the console's Validate uses) and adds the head's learning
 * posture (mode/version) so the run loop knows whether the turn will also be
 * contributed back. Returns an unseeded result (no items) when the project has no
 * base model, so the caller can always render.
 */
export async function recallProjectEvermindMemory(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  query: string,
  opts: { chatId?: number | null } = {},
): Promise<ProjectEvermindRecallResult> {
  const empty = { fromChat: 0, fromProject: 0 };
  const head = await getProjectEvermindHead(env, db, tenantId, projectId);
  if (head.version < 1) return { seeded: false, version: 0, mode: head.mode, items: [], tiers: empty };
  const clean = query.trim();
  if (!clean) return { seeded: true, version: head.version, mode: head.mode, items: [], tiers: empty };

  // Rank a WIDE pool project-wide, then let the chat's own memories take precedence
  // within the reply budget. Ranking stays project-wide on purpose: the tier decides
  // precedence, not eligibility, so a new chat is still answered from what the project
  // knows instead of from nothing. See `evermindChatTiering` for the argument in full.
  const validate = await validateProjectEvermindRecall(
    env, db, tenantId, projectId, clean, { limit: RECALL_CANDIDATE_POOL },
  );
  const usable = validate.matches
    .map((m) => ({
      id: m.id,
      text: ((m.text ?? m.prompt ?? '') as string).replace(/\s+/g, ' ').trim().slice(0, RECALL_SNIPPET_CHARS),
      score: m.score,
      chatId: m.chatId,
    }))
    .filter((it) => it.text.length > 0);

  const chatId = opts.chatId ?? null;
  const tiered = tierRecallByChat(usable, chatId, RECALL_LIMIT);
  const items: ProjectEvermindRecallItem[] = tiered.items.map(({ chatId: source, ...rest }) => ({
    ...rest,
    tier: chatId != null && source === chatId ? 'chat' : 'project',
  }));
  return {
    seeded: true,
    version: head.version,
    mode: head.mode,
    items,
    tiers: { fromChat: tiered.fromChat, fromProject: tiered.fromProject },
  };
}

/**
 * Recall the project's Evermind lessons relevant to `query` and render them as a cloud-
 * run prompt block, so an agent is grounded in prior experience — past run outcomes AND
 * the causes of past incidents (contributed by incident post-mortems) — and does not
 * repeat mistakes that caused incidents. Best-effort '' when unseeded / empty / failed.
 */
export async function buildEvermindLessonsBlock(
  env: Env,
  db: Db,
  tenantId: number,
  projectId: number,
  query: string,
  topK = 4,
): Promise<string> {
  try {
    // Resolve FIRST: a raw projectId can point at the CONTAINER's default head rather
    // than this project's real build, so a cloud ticket would be grounded on a different
    // Evermind than the chat that dispatched it. Every other reader here resolves
    // (projectEvermindRoutes, projectMemory, brainEvermindLearning) — this was the one
    // that did not. Unresolvable falls through to the raw id; the catch returns ''.
    const effectiveId = await resolveEffectiveEvermindProjectId(env, db, tenantId, projectId);
    const res = await recallProjectEvermindMemory(env, db, tenantId, effectiveId, query);
    if (!res.seeded || res.items.length === 0) return '';
    const lines = res.items.slice(0, topK).map((i) => `- ${i.text.slice(0, 320)}`);
    if (lines.length === 0) return '';
    return `## Prior lessons for this work (from past runs & incident post-mortems)\n\n`
      + `The project's Evermind memory recalled these lessons relevant to this task. Apply them, and do NOT repeat the mistakes or incident causes described:\n\n`
      + lines.join('\n');
  } catch {
    return '';
  }
}
