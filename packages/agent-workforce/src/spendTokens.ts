/**
 * Per-agent TOKEN spend: an agent's `budget.tokens` is a hard per-UTC-day cap. This only remembers the day's tokens per agent
 * (and which agents' stop was already announced); `spendLimits.ts` decides what a reached cap means. The bucket rolls at the
 * UTC day boundary, like the ledger's day bucket.
 */
import { dayOf } from "./spendClock.js";

export function createTokenBook(now: () => number) {
  let dayKey = dayOf(now());
  let used = new Map<string, number>();
  /** The agents whose stop this day was already announced (an announcement is said once per day). */
  let announced = new Set<string>();

  const roll = (): void => {
    const key = dayOf(now());
    if (key === dayKey) return;
    dayKey = key;
    used = new Map();
    announced = new Set();
  };

  return {
    /** Count `tokens` against the agent's day; returns what the agent has used today. Non-positive or non-finite counts add nothing. */
    record(agentId: string, tokens: number): number {
      roll();
      const add = Number.isFinite(tokens) && tokens > 0 ? Math.floor(tokens) : 0;
      const total = (used.get(agentId) ?? 0) + add;
      if (add > 0) used.set(agentId, total);
      return total;
    },
    /** The tokens the agent has used today. */
    used(agentId: string): number {
      roll();
      return used.get(agentId) ?? 0;
    },
    /** What is left of `cap` today (never below 0); absent when the agent has no cap. */
    remaining(agentId: string, cap: number | undefined): number | undefined {
      if (cap === undefined) return undefined;
      roll();
      return Math.max(0, cap - (used.get(agentId) ?? 0));
    },
    /** At or over its cap today. An agent without a cap is never exhausted. */
    exhausted(agentId: string, cap: number | undefined): boolean {
      if (cap === undefined) return false;
      roll();
      return (used.get(agentId) ?? 0) >= cap;
    },
    /** True the FIRST time per day it is asked for this agent (the caller announces the stop then). */
    firstAnnounce(agentId: string): boolean {
      roll();
      if (announced.has(agentId)) return false;
      announced.add(agentId);
      return true;
    },
    /** The day's tokens by agent for the saved ledger; absent when nothing was used. */
    snapshot(): Record<string, number> | undefined {
      roll();
      return used.size > 0 ? Object.fromEntries(used) : undefined;
    },
    /** Restore a saved ledger's tokens (`savedDay`: the day the ledger was saved on). A snapshot from before token caps (absent) is empty; a saved day that is not today's is dropped. */
    restore(saved: Record<string, number> | undefined, savedDay: string): void {
      dayKey = savedDay;
      used = new Map(Object.entries(saved ?? {}).filter(([, tokens]) => Number.isFinite(tokens) && tokens > 0));
      announced = new Set();
      roll();
    },
  };
}

export type TokenBook = ReturnType<typeof createTokenBook>;
