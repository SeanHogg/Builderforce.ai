/**
 * One container span and its billable minutes — the pure half of container-minute accounting.
 *
 * A leaf module on purpose: the container Durable Objects' time recorder needs only this, and they
 * are exported from the Worker entry, while `containerMinutes.ts` (the ledger write) reaches the
 * database schema; importing that from the recorder put the whole schema into Worker startup
 * (Cloudflare's 10021 startup CPU limit).
 */

/** One start-to-stop stretch of one container instance. */
export interface ContainerSpan {
  /** The container class's own label (`agent`, `qa-runner`, …). */
  kind: string;
  /** The Durable Object name (`exec:<id>`), when it has one. */
  instance: string | null;
  startedAtMs: number;
  stoppedAtMs: number;
  /** Billable minutes: whole minutes, rounded up, at least one. */
  minutes: number;
}

/** Whole billable minutes between two instants; a started container costs at least one. */
export function billableMinutes(startedAtMs: number, stoppedAtMs: number): number {
  return Math.max(1, Math.ceil((stoppedAtMs - startedAtMs) / 60_000));
}
