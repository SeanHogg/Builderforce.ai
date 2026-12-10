import { describe, expect, it } from 'vitest';
import { diagnosticsReport } from './report';

const payload = { data: { n: 1 }, compact: () => ({}), note: 'cut' };

describe('blankBeforePayload', () => {
  it('regression: adds one blank line before the appendix without changing how it is sized', () => {
    const plain = diagnosticsReport(null, [{ id: 'a', lines: ['x'] }], { payload });
    const gapped = diagnosticsReport(null, [{ id: 'a', lines: ['x'] }], { payload, blankBeforePayload: true });
    expect(plain).toBe('x\n-- Raw payload (JSON) --\n{\n  "n": 1\n}');
    expect(gapped).toBe('x\n\n-- Raw payload (JSON) --\n{\n  "n": 1\n}');
  });

  it('regression: the blank line is not counted in the body the budget measures', () => {
    const big = { data: 'y'.repeat(44_997), compact: () => 'c', note: 'cut' };
    // body 'x' (1 char) + full JSON (44 999 chars: the string plus two quotes) = exactly the 45 000 budget.
    const kept = diagnosticsReport(null, [{ id: 'a', lines: ['x'] }], { payload: big, blankBeforePayload: true });
    expect(kept).toContain('y'.repeat(44_997));
    const over = diagnosticsReport(null, [{ id: 'a', lines: ['x'] }], { payload: { ...big, data: 'y'.repeat(44_998) }, blankBeforePayload: true });
    expect(over).toContain('cut');
  });
});
