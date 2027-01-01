/** One answer shared by everyone who asks within `ttlMs`, also while it is still being read. A failed read is not kept. */
export interface RecentRead<T> {
  /** Undefined when {@link drop} was called while this was being read: the answer belongs to what went before. */
  get(): Promise<T | undefined>;
  drop(): void;
}

export function recentRead<T>(read: () => Promise<T>, ttlMs: number): RecentRead<T> {
  let held: { at: number; answer: Promise<T> } | undefined;
  let drops = 0;
  return {
    async get() {
      const before = drops;
      if (!held || Date.now() - held.at >= ttlMs) held = { at: Date.now(), answer: read() };
      const mine = held;
      try {
        const answer = await mine.answer;
        return before === drops ? answer : undefined;
      } catch (error) {
        if (held === mine) held = undefined;
        if (before !== drops) return undefined;
        throw error;
      }
    },
    drop() {
      held = undefined;
      drops++;
    },
  };
}
