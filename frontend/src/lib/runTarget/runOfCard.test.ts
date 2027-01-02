import { describe, expect, it } from 'vitest';
import { cardKey, ofCard } from './runOfCard';

const a = { projectId: '7', siteId: 'a' };
const b = { projectId: '7', siteId: 'b' };
const whole = { projectId: '7' };

describe('whose run a run is', () => {
  it('a card gets its own, and never another card\'s', () => {
    expect(ofCard([a, b], '7', 'a')).toBe(a);
    expect(ofCard([a, b], '7', 'c')).toBeUndefined();
    expect(ofCard([a, b], '8', 'a')).toBeUndefined();
  });

  it('one that names no card answers for a card that has none of its own', () => {
    expect(ofCard([whole, b], '7', 'a')).toBe(whole);
    expect(ofCard([whole, b], '7', 'b')).toBe(b);
  });

  it('without a card, the project\'s latest answers', () => {
    expect(ofCard([a, b], '7')).toBe(b);
    expect(ofCard([a, b], '7', null)).toBe(b);
    expect(ofCard([], '7')).toBeUndefined();
  });

  it('two cards of one project have a key each', () => {
    expect([a, b, whole].map(cardKey)).toEqual(['7:a', '7:b', '7']);
  });
});
