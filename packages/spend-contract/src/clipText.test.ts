import { describe, expect, it } from 'vitest';
import { TEXT_LIMIT, clipText } from './clipText.js';

describe('clipText', () => {
  it('flattens whitespace and clips long text with an ellipsis (moved from protocol.test.ts / the workforce event log)', () => {
    expect(clipText('a \n  b\tc')).toBe('a b c');
    const long = clipText('x'.repeat(TEXT_LIMIT + 50));
    expect(long).toHaveLength(TEXT_LIMIT);
    expect(long.endsWith('…')).toBe(true);
    expect(clipText('short', 10)).toBe('short');
  });
});
