import { describe, expect, it } from 'vitest';
import { filterByStage, stageMatchesFilter } from './studioAppFilter';

describe('studioAppFilter', () => {
  it('Making is idea | make, Live is run | measure | reach, All is everything', () => {
    expect((['idea', 'make'] as const).map((stage) => stageMatchesFilter(stage, 'making'))).toEqual([true, true]);
    expect((['run', 'measure', 'reach'] as const).map((stage) => stageMatchesFilter(stage, 'making'))).toEqual([false, false, false]);
    expect((['run', 'measure', 'reach'] as const).map((stage) => stageMatchesFilter(stage, 'live'))).toEqual([true, true, true]);
    expect((['idea', 'make'] as const).map((stage) => stageMatchesFilter(stage, 'live'))).toEqual([false, false]);
    expect((['idea', 'make', 'run', 'measure', 'reach'] as const).every((stage) => stageMatchesFilter(stage, 'all'))).toBe(true);
  });

  it('treats an app with no known stage as Making', () => {
    expect(stageMatchesFilter(undefined, 'making')).toBe(true);
    expect(stageMatchesFilter(undefined, 'live')).toBe(false);
    expect(stageMatchesFilter(undefined, 'all')).toBe(true);
  });

  it('keeps order and narrows a list', () => {
    const cards = [{ key: 'a', stage: 'make' as const }, { key: 'b', stage: 'run' as const }, { key: 'c' }, { key: 'd', stage: 'reach' as const }];
    expect(filterByStage(cards, 'all').map((c) => c.key)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterByStage(cards, 'making').map((c) => c.key)).toEqual(['a', 'c']);
    expect(filterByStage(cards, 'live').map((c) => c.key)).toEqual(['b', 'd']);
  });
});
