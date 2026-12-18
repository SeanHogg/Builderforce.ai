/**
 * Memory domain — the PURE rules that govern a remembered fact: how wide it is, where
 * it came from, and when it stops being true. No IO. `application/memory/memoryService`
 * is the only thing that turns these rules into queries.
 *
 * The rules exist because memory had none. A fact written by a run with no project went
 * tenant-wide and was recalled by every later run on every project; nothing recorded
 * who formed a belief; nothing ever lapsed. Three invariants, defined here once:
 *
 *   ISOLATION — recall walks the scope chain OUTWARD from the run's own position
 *   (ticket → project → tenant) and never sideways. Project B cannot see project A's
 *   beliefs because {@link visibleScopeChain} never emits a sibling, not because every
 *   caller remembers to add a predicate.
 *
 *   SPECIFICITY — when the same key exists at several scopes, the NARROWEST wins.
 *   A ticket-local override must beat the workspace default, or scoping is decoration.
 *
 *   EXPIRY — a fact with a lapsed `expiresAt` is already gone as far as recall is
 *   concerned, whether or not the sweep has deleted the row yet. The read is the
 *   authority; the sweep is only housekeeping.
 */

import type { MemoryScopeKind } from '@builderforce/agent-tools';

/** Widest first: a HIGHER index is NARROWER ({@link dedupeBySpecificity} and {@link resolveWriteScope} rank by it).
 *  `agent` is the narrowest — one agent's own memory, recalled only by that agent's runs. */
export const MEMORY_SCOPES: readonly MemoryScopeKind[] = ['tenant', 'project', 'ticket', 'agent'];

export function isMemoryScope(v: unknown): v is MemoryScopeKind {
  return typeof v === 'string' && (MEMORY_SCOPES as readonly string[]).includes(v);
}

/** Provenance markers. Free-form at the column, enumerated here so the UI can label
 *  them and so a writer picks from a known set instead of inventing a synonym. */
export const MEMORY_ORIGINS = ['agent', 'cloud-run', 'on-prem', 'ide', 'brain', 'user', 'ingestion'] as const;
export type MemoryOrigin = (typeof MEMORY_ORIGINS)[number];

export function isMemoryOrigin(v: unknown): v is MemoryOrigin {
  return typeof v === 'string' && (MEMORY_ORIGINS as readonly string[]).includes(v);
}

/** Where a run sits in the scope tree. `projectId`/`ticketId` are absent when the run
 *  has no such context — an un-scoped run is simply tenant-only. */
export interface MemoryScopeContext {
  tenantId: number;
  projectId?: number | null;
  ticketId?: number | null;
  /** The registered agent (`ide_agents.id`) the run executes as — from the AUTHENTICATED run, never from the model.
   *  Absent: the run has no agent memory of its own. */
  agentId?: string | null;
}

/** One resolved position in the chain: a kind plus its concrete owner (0 = tenant; 0 for `agent`, whose owner is `ref`). */
export interface ResolvedScope {
  kind: MemoryScopeKind;
  id: number;
  /** The agent id of an `agent` scope (agent ids are text, so they do not fit `id`). */
  ref?: string;
}

/**
 * The scopes a run may READ, narrowest first. A run on ticket 9 of project 3 sees
 * [ticket:9, project:3, tenant:0]; a project run sees [project:3, tenant:0]; an
 * un-scoped run sees [tenant:0] only. A run AS agent A sees [agent:A, …] in front.
 *
 * Narrowest-first ordering is load-bearing — {@link dedupeBySpecificity} relies on it
 * to resolve a key collision in favour of the more specific fact.
 */
export function visibleScopeChain(ctx: MemoryScopeContext): ResolvedScope[] {
  const chain: ResolvedScope[] = [];
  // An agent's own memory is the narrowest: only that agent's runs see it, never a sibling agent's.
  const agentId = ctx.agentId?.trim();
  if (agentId) chain.push({ kind: 'agent', id: 0, ref: agentId });
  if (ctx.ticketId != null && ctx.ticketId > 0) chain.push({ kind: 'ticket', id: ctx.ticketId });
  if (ctx.projectId != null && ctx.projectId > 0) chain.push({ kind: 'project', id: ctx.projectId });
  chain.push({ kind: 'tenant', id: 0 });
  return chain;
}

/**
 * Resolve the scope a WRITE lands in. `requested` is what the model asked for; the
 * concrete owner always comes from the run, never from the model — which is what makes
 * it impossible for an agent to aim a write at another project.
 *
 * A request the run cannot satisfy DEGRADES OUTWARD to the narrowest scope it does
 * have (asking for `ticket` on a run with no ticket writes at project scope) rather
 * than failing, because the alternative is an agent losing a fact over a technicality.
 */
export function resolveWriteScope(ctx: MemoryScopeContext, requested?: MemoryScopeKind): ResolvedScope {
  const chain = visibleScopeChain(ctx);
  if (requested) {
    const exact = chain.find((s) => s.kind === requested);
    if (exact) return exact;
    // Requested a scope this run doesn't occupy — degrade to the narrowest it has.
    const requestedRank = MEMORY_SCOPES.indexOf(requested);
    const narrower = chain.find((s) => MEMORY_SCOPES.indexOf(s.kind) <= requestedRank);
    if (narrower) return narrower;
  }
  // Default: the narrowest SHARED scope the run occupies. A ticket run's belief is a ticket
  // belief until it explicitly claims to be wider — contamination is opt-in, not free. An
  // agent's own memory is never the default: a belief becomes private only when asked for.
  // `visibleScopeChain` always ends with tenant, so the chain is never empty; the
  // fallback exists only to keep the return type total.
  return chain.find((s) => s.kind !== 'agent') ?? { kind: 'tenant', id: 0 };
}

/** True when a fact has lapsed as of `now`. A null expiry is durable. */
export function isExpired(expiresAt: Date | string | null | undefined, now: Date): boolean {
  if (expiresAt == null) return false;
  const at = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  return Number.isFinite(at.getTime()) && at.getTime() <= now.getTime();
}

/** Turn a TTL in days into an absolute expiry, or null for a durable fact. Clamped to
 *  a sane band so a model cannot store `ttlMs: 1e9 days` (never expires, defeats the
 *  point) or `0.0001` (expires before the next run reads it). */
export function expiryFromTtlDays(ttlDays: number | null | undefined, now: Date): Date | null {
  if (ttlDays == null || !Number.isFinite(ttlDays) || ttlDays <= 0) return null;
  const clamped = Math.min(Math.max(ttlDays, MIN_TTL_DAYS), MAX_TTL_DAYS);
  return new Date(now.getTime() + clamped * 86_400_000);
}

export const MIN_TTL_DAYS = 1;
export const MAX_TTL_DAYS = 365;

/** The minimum a recalled row needs for the specificity rule to apply to it. `scope` is
 *  optional so this matches the wire `MemoryEntry` (whose scope is optional for
 *  backwards compatibility with surfaces that do not report one). */
export interface ScopedEntryLike {
  key: string;
  scope?: MemoryScopeKind;
}

/**
 * Collapse a recall result so each key appears once, keeping the NARROWEST scope —
 * a ticket-local override beats the project default beats the workspace one.
 *
 * The rule is enforced HERE, from each row's own `scope`, rather than assumed from
 * the caller's ordering. It used to be a plain first-wins pass that was correct only
 * while every caller happened to pass rows narrowest-scope-first; the moment recall
 * started ordering by RELEVANCE instead of by scope chain (semantic retrieval, 1134),
 * that assumption silently inverted the override — a workspace-wide fact could
 * outrank the ticket-local one that was meant to supersede it.
 *
 * Everything else about the caller's ordering is preserved: each surviving key keeps
 * the position of its FIRST appearance, so an importance or relevance ranking still
 * decides the order of the result.
 */
export function dedupeBySpecificity<T extends ScopedEntryLike>(entries: readonly T[]): T[] {
  // Lower rank = narrower. An entry with no scope reported is treated as the widest,
  // so a surface that does not report one can never displace a scoped override.
  const rankOf = (entry: T): number => {
    const index = entry.scope ? MEMORY_SCOPES.indexOf(entry.scope) : -1;
    return index === -1 ? -1 : index;
  };
  const bestByKey = new Map<string, { entry: T; rank: number; position: number }>();
  entries.forEach((entry, position) => {
    const rank = rankOf(entry);
    const current = bestByKey.get(entry.key);
    // Strictly narrower wins; a tie keeps the earlier row, so the caller's ordering
    // decides between two rows at the same scope.
    if (!current || rank > current.rank) {
      bestByKey.set(entry.key, { entry, rank, position: current?.position ?? position });
    }
  });
  return [...bestByKey.values()].sort((a, b) => a.position - b.position).map((v) => v.entry);
}
