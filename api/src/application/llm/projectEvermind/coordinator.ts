/**
 * Coordinator doors — how this layer talks to a project's ProjectEvermindCoordinator
 * Durable Object (the single serialized writer): the stub lookup, the learn-text
 * producer entry point, and the maintenance doors (flush / reindex / discard / forget).
 */
import { stripReasoningScratchpad } from '@builderforce/agent-loop';
import type { Env } from '../../../env';

/** Durable Object instance name for a project's coordinator (single writer). */
export function coordinatorName(tenantId: number, projectId: number): string {
  return `proj:${tenantId}:${projectId}`;
}

/** Resolve the coordinator DO stub for a project, or null when the binding is unset.
 *  Exported for the sibling dispatchers (e.g. `evermindDeltaDispatch`) so the ONE
 *  binding lookup is shared rather than re-derived per door. */
export function coordinatorStub(env: Env, tenantId: number, projectId: number): DurableObjectStub | null {
  const ns = env.PROJECT_EVERMIND;
  if (!ns) return null;
  return ns.get(ns.idFromName(coordinatorName(tenantId, projectId)));
}

export interface LearnDispatchResult {
  ok: boolean;
  status: number;
  body: Record<string, unknown>;
}

/**
 * The UNIFIED producer entry point: push RAW RUN TEXT to a project's coordinator.
 * The coordinator (single writer) adapts the base on the text and merges the delta
 * IN ITS ALARM — off the request path — so every surface (IDE, cloud, on-prem) is a
 * cheap text-poster and none pays training CPU on its own request/tick. This is why
 * the cloud finalize (a CF Worker/DO with a tight CPU budget) can contribute at all.
 * Best-effort: no-op (503) when the coordinator binding is unset; the DO gates
 * seeded/frozen itself.
 */
export async function dispatchProjectEvermindLearnText(
  env: Env,
  tenantId: number,
  projectId: number,
  text: string,
  weight?: number,
  prompt?: string | null,
  /** Provenance for the contribution. An options bag rather than a seventh positional:
   *  only the Brain chat path has a `chatId`, and the other five producers (agent runs,
   *  incident post-mortems, analyzer corrections, imports) legitimately have none. */
  opts: { chatId?: number | null } = {},
): Promise<LearnDispatchResult> {
  // Teach the ANSWER, never the working-out. Every producer funnels through here, so
  // this is the one place that has to know that a frontier turn can carry a `<think>`
  // block — and adapting the head on deliberation, often truncated mid-sentence by the
  // 8k cap below, is what filled a project's recall ring with half-thoughts.
  const trimmed = stripReasoningScratchpad(text ?? '');
  if (trimmed.length < 20) {
    return {
      ok: false,
      status: 400,
      body: { error: trimmed.length === 0 && (text ?? '').trim().length >= 20 ? 'nothing to learn — the turn was reasoning scratchpad with no answer' : 'text too short' },
    };
  }
  const promptTrimmed = (prompt ?? '').trim();
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return { ok: false, status: 503, body: { error: 'concurrent learning not configured (no coordinator binding)' } };
  const res = await stub.fetch('https://coordinator/learn-text', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tenantId,
      projectId,
      text: trimmed.slice(0, 8000),
      ...(promptTrimmed ? { prompt: promptTrimmed.slice(0, 8000) } : {}),
      ...(weight != null ? { weight } : {}),
      ...(opts.chatId != null ? { chatId: opts.chatId } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body };
}

/**
 * The ONE way this module talks to a project's coordinator: resolve the stub, POST,
 * parse. Every maintenance door (flush / reindex / discard-pending / forget) rides it,
 * so "what happens when the binding is unset" is answered in exactly one place.
 */
async function dispatchCoordinator(
  env: Env,
  tenantId: number,
  projectId: number,
  path: string,
  body?: Record<string, unknown>,
): Promise<LearnDispatchResult> {
  const stub = coordinatorStub(env, tenantId, projectId);
  if (!stub) return { ok: false, status: 503, body: { error: 'concurrent learning not configured (no coordinator binding)' } };
  const res = await stub.fetch(`https://coordinator${path}`, {
    method: 'POST',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const parsed = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { ok: res.ok, status: res.status, body: parsed };
}

/**
 * Force the coordinator to merge its queued contributions NOW ("Learn now" /
 * distill), instead of waiting out the debounce window. Returns how many merged +
 * the resulting version. No-op (503) when the coordinator binding is unset; the DO
 * gates seeded/frozen itself, so a frozen model simply merges nothing.
 */
export async function flushProjectEvermind(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/flush');
}

/**
 * Recompute every learned memory's recall embedding against the CURRENT head. Memories
 * are embedded at merge time with the model as it was then, while recall embeds the
 * QUERY with today's model — so recall quality decays silently as the head learns.
 * This is the "reindex" the console exposes.
 */
export async function reindexProjectEvermindRecall(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/reindex');
}

/** Drop queued-but-unmerged contributions (a bad import/teach batch) without touching
 *  anything already learned. */
export async function discardProjectEvermindPending(
  env: Env,
  tenantId: number,
  projectId: number,
): Promise<LearnDispatchResult> {
  return dispatchCoordinator(env, tenantId, projectId, '/discard-pending');
}

/** Remove specific learned memories from the recall ring so they can no longer be
 *  recalled or used to ground a reply. Used by the knowledge analyzer's repair pass. */
export async function forgetProjectEvermindMemories(
  env: Env,
  tenantId: number,
  projectId: number,
  ids: number[],
): Promise<LearnDispatchResult> {
  if (ids.length === 0) return { ok: true, status: 200, body: { forgotten: 0 } };
  return dispatchCoordinator(env, tenantId, projectId, '/forget', { ids });
}
