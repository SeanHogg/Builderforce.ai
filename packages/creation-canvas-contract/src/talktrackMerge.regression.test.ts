import { describe, expect, it } from 'vitest';
import { mergeTalktrackMoments, type TalktrackMoment } from './talktrack';

const at = (atSeconds: number, title: string): TalktrackMoment => ({ atSeconds, title });

describe('mergeTalktrackMoments', () => {
  it('regression: keeps marked moments first on a tie and derived ones in their given order', () => {
    const merged = mergeTalktrackMoments([at(30, 'm1'), at(10, 'm2'), at(30, 'm3')], [at(30, 'd1'), at(10, 'd2'), at(30, 'd3')], 0);
    expect(merged.map((m) => m.title)).toEqual(['m2', 'd2', 'm1', 'm3', 'd1', 'd3']);
  });

  it('regression: drops a derived moment too close to a kept one on either side', () => {
    const merged = mergeTalktrackMoments([at(100, 'mark')], [at(50, 'a'), at(69, 'b'), at(81, 'c'), at(119, 'd'), at(120, 'e'), at(139, 'f')]);
    expect(merged.map((m) => m.title)).toEqual(['a', 'mark', 'e']);
  });

  it('regression: reads each moment a constant number of times as the lists grow', () => {
    const readsAt = (n: number): number => {
      let reads = 0;
      const counted = (seconds: number): TalktrackMoment => ({ get atSeconds() { reads++; return seconds; }, title: '' });
      const marked = Array.from({ length: n / 2 }, (_, i) => counted(i * 80));
      const derived = Array.from({ length: n / 2 }, (_, i) => counted(i * 80 + 40));
      expect(mergeTalktrackMoments(marked, derived)).toHaveLength(n);
      return reads;
    };
    for (const n of [100, 1_000, 10_000]) expect(readsAt(n)).toBeLessThanOrEqual(8 * n);
  });
});
