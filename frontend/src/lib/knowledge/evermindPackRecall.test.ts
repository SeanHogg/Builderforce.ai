import { describe, expect, it } from 'vitest';
import { selectedPacksOf } from './evermindPackRecall';

const PACK = 'pack:docs';

describe('Evermind pack selection', () => {
  it('reads the selected packs tolerantly', () => {
    expect(selectedPacksOf({ knowledgePacks: [PACK, 3, ''] })).toEqual([PACK]);
    expect(selectedPacksOf({})).toEqual([]);
  });
});
