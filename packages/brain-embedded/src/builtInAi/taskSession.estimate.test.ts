import { estimateTokens } from '@seanhogg/builderforce-memory/tokens';
import { describe, expect, it } from 'vitest';
import { sessionBudget } from './taskSession';

describe('sessionBudget token estimate', () => {
  it('regression: an unmeasurable session falls back to the shared memory token estimate', async () => {
    const budget = sessionBudget({ inputQuota: 100 });
    const text = 'x'.repeat(41);
    expect(await budget!.measure(text)).toBe(estimateTokens(text));
    expect(estimateTokens(text)).toBe(11);
  });

  it('regression: a throwing measurer also falls back to the shared estimate', async () => {
    const budget = sessionBudget({
      inputQuota: 100,
      measureInputUsage: async () => {
        throw new Error('measure refused');
      },
    });
    expect(await budget!.measure('abcd')).toBe(estimateTokens('abcd'));
  });
});
