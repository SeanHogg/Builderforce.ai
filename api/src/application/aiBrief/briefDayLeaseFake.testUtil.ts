/**
 * An in-memory `BriefDayLeasePort` that models the SQL claim's ATOMICITY: `claim` checks and takes the lease in one
 * synchronous step (no await in between), exactly what the single conditional upsert guarantees, so two concurrent
 * callers can never both win. It also models the refusals (done day, backoff not elapsed, live lease) and the
 * release's backoff arithmetic (`least(60 min, 2^fail_count min)` from the OLD count; success resets it).
 */
import type { BriefDayLeasePort, BriefLeaseRelease } from './briefPorts';

export const LEASE_MS = 60_000;

export interface FakeDay {
  leasedUntil: number | null;
  owner: string | null;
  doneAt: number | null;
  failCount: number;
  nextAttemptAt: number | null;
}

export class FakeDayLease implements BriefDayLeasePort {
  days = new Map<string, FakeDay>();
  claimAttempts: string[] = [];
  releases: Array<{ date: string; owner: string; outcome: BriefLeaseRelease }> = [];

  constructor(public clock: () => number = () => Date.now()) {}

  async claim(date: string, owner: string): Promise<boolean> {
    this.claimAttempts.push(owner);
    const now = this.clock();
    const day = this.days.get(date);
    if (!day) {
      this.days.set(date, { leasedUntil: now + LEASE_MS, owner, doneAt: null, failCount: 0, nextAttemptAt: null });
      return true;
    }
    const free = day.leasedUntil === null || day.leasedUntil < now;
    if (!free || day.doneAt !== null || (day.nextAttemptAt !== null && day.nextAttemptAt > now)) return false;
    day.leasedUntil = now + LEASE_MS;
    day.owner = owner;
    return true;
  }

  async release(date: string, owner: string, outcome: BriefLeaseRelease): Promise<void> {
    this.releases.push({ date, owner, outcome });
    const day = this.days.get(date);
    if (!day || day.owner !== owner) return;
    day.leasedUntil = null;
    day.owner = null;
    if (outcome.failed) {
      day.nextAttemptAt = this.clock() + Math.min(60, 2 ** Math.min(day.failCount, 6)) * 60_000;
      day.failCount += 1;
      return;
    }
    day.failCount = 0;
    day.nextAttemptAt = outcome.retryAt?.getTime() ?? null;
    if (outcome.done) day.doneAt = this.clock();
  }
}
