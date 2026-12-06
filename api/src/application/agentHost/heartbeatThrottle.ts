/**
 * Agent-host heartbeat write helpers.
 *
 * Liveness is the relay DO's (`agentHostPresence`); a heartbeat writes `agent_hosts`
 * only when its capabilities / machine profile differ from the last ones written
 * ({@link heartbeatPayloadChanged}). {@link throttledWriteDue} is the shared throttle
 * rule used by the other heartbeat writers.
 */
import type { CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { peekCached, setCached } from '../../infrastructure/cache/readThroughCache';

/** In-process (L1) lifetime of the last-write record. */
const STATE_L1_TTL_MS = 7 * 60_000;

/** How long the last-write record is remembered. Long, because a beat rewrites it each
 *  time the row is written — a miss just costs one extra row write. */
const STATE_KV_TTL_SECONDS = 24 * 60 * 60;

/** What the last row write left behind: when, and which payload. Kept in the cache so a
 *  beat decides "write or skip" with ZERO database reads (the verifying lookup is cached
 *  too) — a host beating every few minutes no longer keeps Neon awake just to ask. */
export interface HeartbeatState {
  /** Fingerprint last written; null when that write was liveness-only. */
  fingerprint: string | null;
  /** When the row was last written (ms epoch). */
  writtenAtMs: number;
}

export const heartbeatStateCacheKey = (agentHostId: number): string =>
  `agent-host:heartbeat:state:${agentHostId}`;

/** A stable fingerprint of what a beat would write besides `last_seen_at`, or null when
 *  the beat carries nothing but liveness (an empty body). */
export function heartbeatPayloadFingerprint(
  capabilitiesJson: string | undefined,
  machineProfile: object | null,
): string | null {
  if (capabilitiesJson === undefined && !machineProfile) return null;
  return JSON.stringify({ c: capabilitiesJson ?? null, m: machineProfile ?? null });
}

/**
 * THE throttled-liveness rule, shared by every heartbeat writer (this agent-host beat
 * and the cloud execution beat in runtime/cloudAgent/runContext): write when nothing
 * is known to have been written, when the last write is at least `throttleMs` old, or
 * when the beat carries a change a reader can see. Each caller binds `throttleMs` to
 * ITS reader's staleness window; the rule itself is the same.
 */
export function throttledWriteDue(args: {
  /** When the row was last written (ms epoch); null = unknown. */
  lastWrittenAtMs: number | null;
  throttleMs: number;
  /** The beat carries something besides liveness that differs from the last write. */
  changed?: boolean;
  now?: number;
}): boolean {
  const now = args.now ?? Date.now();
  if (args.lastWrittenAtMs == null || now - args.lastWrittenAtMs >= args.throttleMs) return true;
  return args.changed === true;
}

/**
 * Does this beat carry a payload (capabilities / machine profile) that differs from the last
 * one written? The ONLY thing a beat may still write to core: liveness is the relay DO's
 * (`agentHostPresence`), so a liveness-only beat — or a repeat of what is stored — writes nothing.
 * An unknown prior state (cache miss) with a payload counts as changed.
 */
export function heartbeatPayloadChanged(state: HeartbeatState | null, fingerprint: string | null): boolean {
  return fingerprint !== null && fingerprint !== (state?.fingerprint ?? null);
}

/** Read the last-write record for a host (L1, then KV). */
export function readHeartbeatState(env: CacheEnv, agentHostId: number): Promise<HeartbeatState | null> {
  return peekCached<HeartbeatState>(env, heartbeatStateCacheKey(agentHostId));
}

/** Record a row write. A liveness-only write keeps the previously written fingerprint,
 *  so the next beat that still carries it is correctly seen as unchanged. */
export async function rememberHeartbeatWrite(
  env: CacheEnv,
  agentHostId: number,
  fingerprint: string | null,
  previous: HeartbeatState | null,
  now: number = Date.now(),
): Promise<void> {
  await setCached<HeartbeatState>(
    env,
    heartbeatStateCacheKey(agentHostId),
    { fingerprint: fingerprint ?? previous?.fingerprint ?? null, writtenAtMs: now },
    { kvTtlSeconds: STATE_KV_TTL_SECONDS, l1TtlMs: STATE_L1_TTL_MS },
  );
}
