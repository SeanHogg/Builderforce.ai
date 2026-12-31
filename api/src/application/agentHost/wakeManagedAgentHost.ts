/**
 * Wake a sleeping managed AgentHost — the ONE function every host dispatch calls.
 *
 * A managed host's container sleeps after its idle window (ManagedAgentHostContainerDO
 * `sleepAfter`); provisioning started it once and nothing did again, so the host showed
 * offline and dispatch to it fell through to the cloud forever. This starts it through the
 * same seam provisioning uses (`managedAgentHostContainerRuntime(env).start`), then waits,
 * bounded, for the host to attach to its relay. The attach signal is the one the relay DO
 * already emits: `recordHostPresence` stamps `agent_hosts.connected` once per attach.
 *
 * Idempotent across concurrent dispatches: a burst shares one in-flight start, and a short-lived
 * marker (cache L1 + L2) stops the next dispatch re-starting a container that is still
 * booting — it only waits for the attach. An online host, an unmanaged host and an unknown
 * host are never started.
 */
import { createBoundedSingleFlight } from '@builderforce/read-through-cache';
import { and, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import { buildDatabase } from '../../infrastructure/database/connection';
import { agentHosts, managedAgentHostRequests } from '../../infrastructure/database/schema';
import { invalidateCached, peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import { isAgentHostOnline } from '../../domain/agentHost/onlineStatus';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { managedAgentHostContainerRuntime } from '../tenant/managedAgentHostRuntime';

/** How long a dispatch waits for a woken host to attach to its relay. */
export const MANAGED_HOST_WAKE_WAIT_MS = 60_000;

/** Presence poll interval while waiting for the attach. */
export const MANAGED_HOST_WAKE_POLL_MS = 2_000;

/** How long a start is remembered, so a burst of dispatches starts the container once. */
export const MANAGED_HOST_WAKE_MARKER_TTL_MS = 30_000;

export interface ManagedHostSnapshot {
  online: boolean;
  /** The active hosting request that owns this host; null = not a managed host. */
  managed: { requestId: number; tenantId: number; region: string } | null;
}

export interface WakeResult {
  managed: boolean;
  /** This call started the container (false: already online, unmanaged, or another dispatch started it). */
  woke: boolean;
  /** The host is attached to its relay now. */
  online: boolean;
}

export interface WakeDeps {
  loadHost(env: Env, hostId: number): Promise<ManagedHostSnapshot | null>;
  start(env: Env, input: { requestId: number; tenantId: number; region: string }): Promise<{ ok: true } | { ok: false; reason: string }>;
  sleep(ms: number): Promise<void>;
  now(): number;
}

const wakeMarkerKey = (hostId: number): string => `agent-host:wake:${hostId}`;

async function loadHostSnapshot(env: Env, hostId: number): Promise<ManagedHostSnapshot | null> {
  const [row] = await buildDatabase(env)
    .select({
      connected: agentHosts.connected,
      connectedAt: agentHosts.connectedAt,
      lastSeenAt: agentHosts.lastSeenAt,
      requestId: managedAgentHostRequests.id,
      tenantId: agentHosts.tenantId,
      region: managedAgentHostRequests.region,
    })
    .from(agentHosts)
    .leftJoin(
      managedAgentHostRequests,
      and(eq(managedAgentHostRequests.agentHostId, agentHosts.id), eq(managedAgentHostRequests.status, 'active')),
    )
    .where(eq(agentHosts.id, hostId))
    .limit(1);
  if (!row) return null;
  return {
    online: isAgentHostOnline(row),
    managed: row.requestId == null ? null : { requestId: row.requestId, tenantId: row.tenantId, region: row.region ?? 'us-east' },
  };
}

const defaultDeps: WakeDeps = {
  loadHost: loadHostSnapshot,
  start: (env, input) => managedAgentHostContainerRuntime(env).start(input),
  sleep: (ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
};

/**
 * In-flight starts by host: concurrent dispatches in one isolate share ONE start. The wait is
 * bounded, because the start can belong to a dispatch that was cancelled. A replacement attempt
 * inside the marker's life finds the marker and does not start the container a second time.
 */
const starts = createBoundedSingleFlight();

function startOnce(env: Env, hostId: number, managed: NonNullable<ManagedHostSnapshot['managed']>, deps: WakeDeps): Promise<boolean> {
  return starts.run(String(hostId), async () => {
    if (await peekCached<{ at: number }>(env, wakeMarkerKey(hostId))) return false;
    await setCached(env, wakeMarkerKey(hostId), { at: deps.now() }, { kvTtlSeconds: 60, l1TtlMs: MANAGED_HOST_WAKE_MARKER_TTL_MS });
    const started = await deps.start(env, managed);
    if (!started.ok) {
      // A failed start must not block the next dispatch's retry.
      await invalidateCached(env, wakeMarkerKey(hostId));
      reportCaughtError(new Error(started.reason), {
        source: 'application/agentHost/wakeManagedAgentHost.ts',
        operation: 'start',
        context: { hostId, requestId: managed.requestId },
        level: 'warning',
      });
      return false;
    }
    return true;
  });
}

export async function wakeManagedAgentHost(
  env: Env,
  hostId: number,
  opts: { waitMs?: number; deps?: Partial<WakeDeps> } = {},
): Promise<WakeResult> {
  const deps: WakeDeps = { ...defaultDeps, ...opts.deps };
  const waitMs = opts.waitMs ?? MANAGED_HOST_WAKE_WAIT_MS;
  const host = await deps.loadHost(env, hostId);
  if (!host?.managed) return { managed: false, woke: false, online: host?.online ?? false };
  if (host.online) return { managed: true, woke: false, online: true };

  const woke = await startOnce(env, hostId, host.managed, deps);

  const deadline = deps.now() + waitMs;
  for (;;) {
    const current = await deps.loadHost(env, hostId);
    if (current?.online) return { managed: true, woke, online: true };
    if (deps.now() + MANAGED_HOST_WAKE_POLL_MS > deadline) return { managed: true, woke, online: false };
    await deps.sleep(MANAGED_HOST_WAKE_POLL_MS);
  }
}
