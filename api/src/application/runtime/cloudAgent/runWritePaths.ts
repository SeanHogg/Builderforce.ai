/**
 * A run's write-path allowlist (HOST-G015, M7).
 *
 * Some runs may write ONE kind of file — the server-conversion agent writes handler
 * proposals under `.builderforce/conversion/proposed/` and nothing else. Saying so in
 * the brief is not enforcement: a model that writes `handlers/` anyway would put an
 * unreviewed handler live. So the cloud run host scopes every execution that has an
 * allowlist, by an ALLOWLIST of what it may hold, never a list of what to take away:
 * a scoped run reads files and writes through `repoWrite` — which refuses a write,
 * edit or delete outside the prefixes with a worded error the model can act on — and
 * holds NOTHING else ({@link SCOPED_RUN_CAPABILITIES} here; its platform tools are cut to
 * `cloudAdapterTools.SCOPED_RUN_PLATFORM_TOOLS`).
 * No shell, no git, no PRD, memory or skill writers, no delegation: a capability added
 * to the platform later is out of a scoped run until it is listed here.
 *
 * Where the allowlist comes from — {@link resolveRunWritePaths}, asked for EVERY cloud
 * execution in `openCloudRunHost`, the one seam every dispatcher's run passes through:
 *   1. the execution's TASK row (`tasks.write_paths`, stored in the insert that created a
 *      server-conversion ticket), whoever dispatched it — the lane trigger, a resident
 *      backfill, a manual Run, triage, an approval replay or self-heal;
 *   2. the execution's payload (`writePaths`), stamped by the dispatcher and inherited by
 *      a sub-agent's payload (`cloudChildSpec.childPayload`). A client never sets it — the
 *      routes strip it (`runDispatchPayload.stripClientPolicyGates`) — and on a ticket that
 *      has a scope it can only NARROW it: the two are intersected (round 5, M1).
 * An execution with neither is an ordinary run: nothing is wrapped. A prefix that
 * normalises to nothing (`./`, `/`, ``) or climbs (`..`) is never part of an allowlist.
 */

import { and, eq } from 'drizzle-orm';
import type { Capability, CapabilityProvider, RepoWriteCapability } from '@builderforce/agent-tools';
import type { Db } from '../../../infrastructure/database/connection';
import { executions, tasks } from '../../../infrastructure/database/schema';
import { RUN_WRITE_PATHS_KEY as PAYLOAD_KEY } from '../runDispatchPayload';

/** EVERY capability a write-scoped run may hold: read the tree, and write it through the scoped `repoWrite`. */
export const SCOPED_RUN_CAPABILITIES: ReadonlySet<Capability> = new Set<Capability>([
  'repo.read', 'repo.search', 'repo.symbols', 'repo.semantic', 'repo.write', 'repo.edit', 'repo.delete',
]);

/** A capability set cut down to {@link SCOPED_RUN_CAPABILITIES}. */
const scopedRunCapabilities = (caps: ReadonlySet<Capability>): ReadonlySet<Capability> =>
  new Set([...caps].filter((c) => SCOPED_RUN_CAPABILITIES.has(c)));

/**
 * What `openCloudRunHost` composes a run from, given its allowlist: an ordinary run
 * (null) keeps its sandbox, capabilities and delegation; a write-scoped run gets NO
 * sandbox (a shell writes wherever it likes), only {@link SCOPED_RUN_CAPABILITIES}, and
 * no spawner. The host's one decision, kept here so it is tested apart from the host.
 */
export function runScopeInputs<S>(writePaths: readonly string[] | null, sandbox: S | undefined): {
  scoped: boolean;
  sandbox: S | undefined;
  capabilities: (runCaps: ReadonlySet<Capability>) => ReadonlySet<Capability>;
  mayDelegate: boolean;
} {
  const scoped = writePaths !== null;
  return {
    scoped,
    sandbox: scoped ? undefined : sandbox,
    capabilities: scoped ? scopedRunCapabilities : (caps) => caps,
    mayDelegate: !scoped,
  };
}

/** Merge an allowlist onto a dispatch payload, preserving everything already on it. */
export function stampRunWritePaths(payload: string, prefixes: readonly string[]): string {
  // Not caught: a payload that is not a JSON object cannot carry an allowlist without
  // being discarded, and a run that should be scoped must never start unscoped.
  const base: unknown = JSON.parse(payload);
  if (!base || typeof base !== 'object' || Array.isArray(base)) throw new Error('A write-path allowlist needs a JSON object dispatch payload');
  return JSON.stringify({ ...(base as Record<string, unknown>), [PAYLOAD_KEY]: [...prefixes] });
}

/** Normalise a path or prefix the way the workspace does before comparing it. */
const normalised = (path: string): string => path.replace(/\\/g, '/').replace(/^(\.?\/+)+/, '').replace(/^\.$/, '');

/**
 * An allowlist value (a payload's or a task row's), normalised, or null when it is none.
 * A prefix that normalises to nothing (`./`, `/`) or climbs out (`..`) would allow the
 * whole tree, so it is dropped. An empty list allows nothing — never "everything".
 */
function allowlistOf(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw
    .filter((p): p is string => typeof p === 'string')
    .map(normalised)
    .filter((p) => p.length > 0 && !p.split('/').includes('..'));
}

/**
 * The allowlist of a run whose ticket has `task` and whose payload has `payload`. The
 * ticket's scope is the ceiling: a payload can only narrow it, so the result keeps the
 * payload prefixes inside a ticket prefix, and the ticket prefixes inside a payload
 * prefix. Without a ticket scope the payload's stands; without either, null.
 */
function combinedAllowlist(task: string[] | null, payload: string[] | null): string[] | null {
  if (task === null) return payload;
  if (payload === null) return task;
  const inside = (p: string, outer: readonly string[]) => outer.some((o) => p.startsWith(o));
  return [...new Set([...payload.filter((p) => inside(p, task)), ...task.filter((t) => inside(t, payload))])];
}

/** The allowlist on a payload, or null for an ordinary (unscoped) run. */
function readRunWritePaths(payload: string | null | undefined): string[] | null {
  if (!payload) return null;
  try {
    return allowlistOf((JSON.parse(payload) as Record<string, unknown>)[PAYLOAD_KEY]);
  } catch {
    // A non-JSON payload is an ordinary run's free-text instructions — never a scoped
    // run, which `stampRunWritePaths` only ever writes as JSON.
    return null;
  }
}

/** True when `path` is inside one of the prefixes (and does not climb out of it). An empty prefix allows nothing. */
function isAllowedWritePath(path: string, prefixes: readonly string[]): boolean {
  const p = normalised(path);
  if (p.split('/').includes('..')) return false;
  return prefixes.some((prefix) => normalised(prefix).length > 0 && p.startsWith(normalised(prefix)));
}

/** Wrap a run's `repoWrite` so every write outside the allowlist is refused. */
function scopeRepoWrite(repoWrite: RepoWriteCapability, prefixes: readonly string[]): RepoWriteCapability {
  const refusal = (path: string) => ({
    ok: false as const,
    error: `This run may only write under ${prefixes.join(', ')}; ${path} is outside it. Write your result there instead.`,
  });
  return {
    writeFile: (path, content, summary) =>
      isAllowedWritePath(path, prefixes) ? repoWrite.writeFile(path, content, summary) : Promise.resolve(refusal(path)),
    editFile: (path, oldString, newString, replaceAll) =>
      isAllowedWritePath(path, prefixes) ? repoWrite.editFile(path, oldString, newString, replaceAll) : Promise.resolve(refusal(path)),
    deleteFile: (path, reason) =>
      isAllowedWritePath(path, prefixes) ? repoWrite.deleteFile(path, reason) : Promise.resolve(refusal(path)),
  };
}

/**
 * The allowlist a run carrying `payload` of a ticket whose `tasks.write_paths` is
 * `taskWritePaths` has: the ticket's, narrowed by the payload's ({@link combinedAllowlist}).
 * Pure — the caller already holds both (the dispatcher's task row, the run host's one
 * select), so no extra query.
 */
export function taskRunWritePaths(payload: string | null | undefined, taskWritePaths: unknown): string[] | null {
  return combinedAllowlist(allowlistOf(taskWritePaths), readRunWritePaths(payload));
}

/**
 * A ticket's stored allowlist (`tasks.write_paths`), for a caller whose task row was
 * loaded without it. One indexed primary-key read.
 */
async function loadTaskWritePaths(db: Db, tenantId: number, taskId: number): Promise<unknown> {
  const [row] = await db
    .select({ writePaths: tasks.writePaths })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.tenantId, tenantId)));
  return row?.writePaths ?? null;
}

/** Whether a ticket's stored `tasks.write_paths` scopes its runs (an empty list scopes them to nothing). */
export function isWriteScopedTicket(taskWritePaths: unknown): boolean {
  return allowlistOf(taskWritePaths) !== null;
}

/** {@link isWriteScopedTicket} for a caller holding only the ticket id: one indexed primary-key read. */
export async function taskIsWriteScoped(db: Db, tenantId: number, taskId: number): Promise<boolean> {
  return isWriteScopedTicket(await loadTaskWritePaths(db, tenantId, taskId));
}

/**
 * THE write-scope question asked BEFORE a run starts — by the dispatcher's routing
 * (`startDispatchedExecution`), the merge-grant pre-check (`runHostBinding.wouldRunOnHost`)
 * and the host broadcast (`taskBroadcast`): the ticket's allowlist narrowed by the
 * payload's, the ticket's read from `taskRow.writePaths` when the caller loaded it and
 * from the ticket otherwise.
 */
export async function dispatchWritePaths(
  db: Db, tenantId: number, taskRow: { id: number; writePaths?: unknown }, payload: string | null | undefined,
): Promise<string[] | null> {
  const ticket = 'writePaths' in taskRow ? taskRow.writePaths : await loadTaskWritePaths(db, tenantId, taskRow.id);
  return taskRunWritePaths(payload, ticket);
}

/**
 * The allowlist of one execution: its ticket's (`tasks.write_paths`), which the payload's
 * can only NARROW, never widen ({@link taskRunWritePaths}); a payload's alone when the
 * ticket is unscoped. Null only for an ordinary (unscoped) run. Throws when the execution
 * row is missing: a run whose scope cannot be read must not start unscoped, so the
 * failure fails the run start like any other host-composition error.
 */
export async function resolveRunWritePaths(db: Db, tenantId: number, executionId: number): Promise<string[] | null> {
  const [row] = await db
    .select({ payload: executions.payload, taskWritePaths: tasks.writePaths })
    .from(executions)
    .leftJoin(tasks, eq(tasks.id, executions.taskId))
    .where(and(eq(executions.id, executionId), eq(executions.tenantId, tenantId)))
    .limit(1);
  if (!row) throw new Error(`Cannot resolve the write scope: execution ${executionId} not found in tenant ${tenantId}`);
  return taskRunWritePaths(row.payload, row.taskWritePaths);
}

/**
 * A provider limited to the allowlist: ONLY the read services and the scoped
 * `repoWrite`, with capabilities cut to {@link SCOPED_RUN_CAPABILITIES}. Every other
 * service the provider carried is dropped, not just hidden. Null = unchanged.
 */
export function scopeRunProvider<P extends CapabilityProvider>(provider: P, prefixes: readonly string[] | null): P {
  if (prefixes === null) return provider;
  const { repoRead, symbols, semantic, repoWrite } = provider;
  const scoped: CapabilityProvider = {
    capabilities: scopedRunCapabilities(provider.capabilities),
    ...(repoRead ? { repoRead } : {}),
    ...(symbols ? { symbols } : {}),
    ...(semantic ? { semantic } : {}),
    ...(repoWrite ? { repoWrite: scopeRepoWrite(repoWrite, prefixes) } : {}),
  };
  return scoped as P;
}
