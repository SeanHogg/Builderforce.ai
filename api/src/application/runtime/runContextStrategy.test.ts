import { describe, expect, it } from 'vitest';
import { loadStrategyContext as fromSource } from './runContextSource';
import { loadStrategyContext } from './runContextStrategy';

describe('runContextStrategy', () => {
  it('runContextSource re-exports the one strategy loader (no second copy)', () => {
    expect(fromSource).toBe(loadStrategyContext);
  });

  it('regression: a failing read yields an empty block instead of failing the run', async () => {
    const failing = { select: () => { throw new Error('db down'); } } as never;
    await expect(loadStrategyContext({} as never, failing, 1, 2, 3)).resolves.toBe('');
  });
});
