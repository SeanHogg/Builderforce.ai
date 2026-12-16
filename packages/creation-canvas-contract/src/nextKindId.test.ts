import { describe, expect, it } from 'vitest';
import { nextKindId } from './nextKindId.js';

describe('nextKindId', () => {
  it('starts at 1 for a kind not yet used', () => {
    expect(nextKindId([], 'chair')).toBe('chair-1');
    expect(nextKindId([{ id: 'desk-4' }], 'chair')).toBe('chair-1');
  });

  it('goes one past the highest number of that kind, whatever the order or gaps', () => {
    expect(nextKindId([{ id: 'chair-3' }, { id: 'chair-1' }, { id: 'desk-9' }], 'chair')).toBe('chair-4');
  });

  it('ignores ids that only look alike', () => {
    expect(nextKindId([{ id: 'chair-2a' }, { id: 'armchair-7' }, { id: 'chair-' }], 'chair')).toBe('chair-1');
  });
});
