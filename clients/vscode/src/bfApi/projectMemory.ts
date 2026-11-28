import type * as vscode from "vscode";
import { randomUUID } from "node:crypto";
import type { EvermindRunHooks, ProjectMemoryRequest } from "@seanhogg/builderforce-brain-embedded";
import { projectMemoryHooks } from "@seanhogg/builderforce-brain-embedded";
import { ttlCache } from "../localFirst/ttlCache";
import { onSessionChange } from "./session";
import { authed } from "./transport";
import { cacheProjectFacts, discardProjectFact, overlayPendingProjectFacts, readOfflineProjectFacts, readProjectFactSnapshot, recallFactSnapshot, settleProjectFact, stageProjectFact, type FactSnapshotScope, type ProjectFact, type ProjectFactChange, type ProjectFactMeta } from "./projectFactSnapshot";
import { projectSnapshotNetworkAllowed, projectSnapshotScope, projectSnapshotSyncAllowed, projectSnapshotUnavailable } from "./projectSnapshotScope";

/**
 * The per-project Evermind head — the self-learning model assigned to a project.
 * Mirrors the api `headCore` response (projectEvermindRoutes.ts). `inferenceEnabled`
 * is the manager opt-in that governs whether the project's agent runs execute ON
 * its Evermind; `seeded` is `version > 0`.
 */
interface BfProjectEvermindHead {
  version: number;
  ref: string | null;
  mode?: string;
  name?: string | null;
  contributions?: number;
  inferenceEnabled: boolean;
  seeded: boolean;
  /** The Evermind CODING gate (api `evermindCodingGate`): may this head serve IDE coding
   *  turns — a coding eval recorded for THIS version ≥ 90% of the frontier baseline.
   *  Absent on an older api, which the chat treats as closed. */
  codingGate?: { qualified: boolean; reason?: string; ratio?: number | null; bar?: number };
}

// Single-process, short-TTL cache (shared ttlCache): the head is slow-changing yet
// read on every chat turn's model resolution. Caches a negative (undefined) head too,
// so an unreachable/unowned project isn't refetched every turn. Busted on sign-out
// (clearJwt) and via invalidateProjectEvermind.
const evermindHeadCache = ttlCache<number, BfProjectEvermindHead | undefined>(60_000);
onSessionChange(() => { evermindHeadCache.invalidate(); });

/**
 * The project's Evermind head (GET /api/projects/:id/evermind/head). Used to decide
 * whether an editor chat turn should run on the project's Evermind — honoring the
 * SAME `inferenceEnabled` opt-in the cloud/on-prem dispatcher uses. Degrades to
 * undefined when the endpoint isn't reachable / project not owned, so chat always
 * falls back to the default model.
 */
export async function getProjectEvermindHead(
  secrets: vscode.SecretStorage,
  projectId: number,
  force = false,
): Promise<BfProjectEvermindHead | undefined> {
  const cached = evermindHeadCache.get(projectId);
  if (!force && cached) return cached.value;
  const scope = await projectSnapshotScope(secrets, projectId);
  const offline = () => scope?.store.read<BfProjectEvermindHead>(scope.key, "evermind-head").catch(() => undefined);
  if (scope && !projectSnapshotNetworkAllowed()) return offline();
  let head: BfProjectEvermindHead | undefined;
  try {
    head = await authed<BfProjectEvermindHead>(secrets, `/api/projects/${projectId}/evermind/head`);
    if (scope && scope.key !== (await projectSnapshotScope(secrets, projectId))?.key) return undefined;
    if (scope && head) await scope.store.update(scope.key, "evermind-head", () => head).catch(() => {});
  } catch (error) {
    if (scope && projectSnapshotUnavailable(error)) return offline();
    head = undefined;
  }
  evermindHeadCache.set(projectId, head);
  return head;
}

/** Invalidate the cached Evermind head (e.g. after toggling inference in the web app). */
export function invalidateProjectEvermind(projectId?: number): void {
  evermindHeadCache.invalidate(projectId);
}

/**
 * Recall project facts from the shared project endpoint when connected. A
 * credential-scoped snapshot and its pending edits serve the offline read.
 */
export async function recallProjectFacts(
  secrets: vscode.SecretStorage,
  projectId: number,
  query?: string,
  limit = 5,
): Promise<ProjectFact[]> {
  const scope = await projectSnapshotScope(secrets, projectId);
  const offline = async () => {
    const snapshot = await readOfflineProjectFacts(scope);
    return scope?.key === (await projectSnapshotScope(secrets, projectId))?.key ? recallFactSnapshot(snapshot, query, limit) : [];
  };
  if (scope && !projectSnapshotNetworkAllowed()) return offline();
  try {
    if (scope) {
      await flushProjectFacts(secrets, projectId, scope).catch(() => {});
      if (scope.key !== (await projectSnapshotScope(secrets, projectId))?.key) return [];
      if (!projectSnapshotNetworkAllowed()) return offline();
    }
    const qs = new URLSearchParams();
    if (query) qs.set('query', query);
    qs.set('limit', String(limit));
    const r = await authed<{ facts: ProjectFact[] }>(secrets, `/api/projects/${projectId}/facts?${qs.toString()}`);
    if (scope && scope.key !== (await projectSnapshotScope(secrets, projectId))?.key) return [];
    if (!r) return scope && !projectSnapshotNetworkAllowed() ? offline() : [];
    await cacheProjectFacts(scope, r.facts);
    return overlayPendingProjectFacts(await readProjectFactSnapshot(scope), r.facts, query, limit);
  } catch (error) {
    return scope && projectSnapshotUnavailable(error) ? offline() : [];
  }
}

async function sendProjectFact(
  secrets: vscode.SecretStorage,
  projectId: number,
  { key, content, meta }: ProjectFactChange,
): Promise<{ ok: boolean; reason?: string }> {
  const base = `/api/projects/${projectId}/facts`;
  const r = content === null
    ? await authed<{ ok?: boolean }>(secrets, `${base}/${encodeURIComponent(key)}`, { method: 'DELETE' })
    : await authed<{ ok?: boolean; reason?: string }>(secrets, base, {
        method: 'POST',
        body: JSON.stringify({
          key,
          content,
          source: 'vscode',
          ...(meta?.chatId != null ? { chatId: meta.chatId } : {}),
          ...(meta?.fileAnchors?.length ? { fileAnchors: meta.fileAnchors } : {}),
        }),
      });
  const reason = r && "reason" in r && typeof r.reason === "string" ? r.reason : undefined;
  return { ok: !!r?.ok, ...(reason ? { reason } : {}) };
}

const factFlushes = new Map<string, Promise<void>>();
const MAX_FACT_REPLAY = 25;

function flushProjectFacts(secrets: vscode.SecretStorage, projectId: number, scope: FactSnapshotScope): Promise<void> {
  const active = factFlushes.get(scope.key);
  if (active) return active;
  const flush = (async () => {
    for (const change of (await readProjectFactSnapshot(scope)).pending.slice(0, MAX_FACT_REPLAY)) {
      if (!projectSnapshotSyncAllowed() || scope.key !== (await projectSnapshotScope(secrets, projectId))?.key) return;
      const result = await sendProjectFact(secrets, projectId, change);
      if (result.ok) await settleProjectFact(scope, change);
      else if (result.reason === "memory-off") await discardProjectFact(scope, change.id);
      else return;
    }
  })().finally(() => factFlushes.delete(scope.key));
  factFlushes.set(scope.key, flush);
  return flush;
}

async function changeProjectFact(secrets: vscode.SecretStorage, projectId: number, input: Pick<ProjectFactChange, "key" | "content" | "meta">): Promise<{ ok: boolean; reason?: string }> {
  const key = input.key.trim();
  const content = input.content?.trim() ?? null;
  if (!key || key.length > 255 || (content !== null && (!content || content.length > 16_000))) return { ok: false };
  const scope = await projectSnapshotScope(secrets, projectId);
  const change = { ...input, key, content, id: randomUUID(), changedAt: new Date().toISOString() };
  const offline = async () => ({ ok: scope ? await stageProjectFact(scope, change) : false });
  if (scope && !projectSnapshotNetworkAllowed()) return offline();
  try {
    if (scope) {
      await flushProjectFacts(secrets, projectId, scope).catch(() => {});
      if (scope.key !== (await projectSnapshotScope(secrets, projectId))?.key) return { ok: false };
      const snapshot = await readProjectFactSnapshot(scope);
      if (!projectSnapshotNetworkAllowed() || snapshot.pending.some((pending) => pending.key === key)) return offline();
    }
    const result = await sendProjectFact(secrets, projectId, change);
    if (result.ok) await settleProjectFact(scope, change);
    return result;
  } catch (error) {
    return scope && projectSnapshotUnavailable(error) ? offline() : { ok: false };
  }
}

/**
 * Remember a belief by stable key. An offline change is journaled to the
 * credential-scoped project snapshot and replayed when sync permits it.
 *
 * `meta` carries what the route records beside the fact (`RememberFactBody`): the server
 * `chatId` it came from (its origin cost, and the chat's Memory gate — a chat with memory
 * off answers `ok:false, reason:'memory-off'`) and the `fileAnchors` it is about.
 */
export async function rememberProjectFact(
  secrets: vscode.SecretStorage,
  projectId: number,
  key: string,
  content: string,
  meta?: ProjectFactMeta,
): Promise<{ ok: boolean; reason?: string }> {
  return changeProjectFact(secrets, projectId, { key, content, ...(meta ? { meta } : {}) });
}

/**
 * Remove one fact from the project's SHARED facts store (DELETE …/facts/:key) — for a
 * writer retiring a fact it owns (e.g. a workspace digest for a sub-project that no
 * longer exists). Best-effort.
 */
export async function forgetProjectFact(
  secrets: vscode.SecretStorage,
  projectId: number,
  key: string,
): Promise<boolean> {
  return (await changeProjectFact(secrets, projectId, { key, content: null })).ok;
}

/**
 * The extension's authenticated JSON transport as the shared `ProjectMemoryRequest` port
 * — so the native participant and the host-owned run build their memory hooks with the
 * SAME factory the webview and the web Brain use (`projectMemoryHooks`), instead of a
 * hand-written copy of the routes that had already drifted (no chat tiering, no model or
 * production cost for the savings ledger).
 */
export function bfApiRequest(secrets: vscode.SecretStorage): ProjectMemoryRequest {
  return <T>(path: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) =>
    authed<T>(secrets, path, init) as Promise<T>;
}

/**
 * The project-Evermind memory hooks for a run loop, bound to one project — the host half
 * of "recall → memory-first answer → cache the answer", built by the shared factory.
 * `chatId` tiers recall on the conversation when it is a server chat.
 *
 * Server tier only, on purpose. This runs in the extension host (Node), which has no
 * WebGPU, so composing `loadOnDeviceAnswerStore` here would be a store that is always
 * null — wiring it would look like on-device memory and never answer. The interactive
 * chat composes that tier in the webview (`vsixWebviewMemoryHooks`). A Node WebGPU
 * store is what would unblock this path; do not fake it.
 */
export function projectEvermindHooks(
  secrets: vscode.SecretStorage,
  projectId: number,
  chatId?: number | null,
): EvermindRunHooks {
  return projectMemoryHooks(projectId, bfApiRequest(secrets), chatId ?? null, 'vsix');
}
