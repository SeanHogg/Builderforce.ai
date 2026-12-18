/** Parity rule 10 (pipeline-bench D4): a temperature equal to the role table's value for the request's role is its absence. */
import { describe, expect, it } from 'vitest';
import { wireEquivalent } from './normalise';

describe('wireEquivalent: rule 10, the role table temperature', () => {
  it('regression: the table value for the role is the body its absence builds', () => {
    expect(wireEquivalent({ role: 'plan', temperature: 0 })).not.toHaveProperty('temperature');
    expect(wireEquivalent({ role: 'code', temperature: 0.2 })).not.toHaveProperty('temperature');
    expect(wireEquivalent({ temperature: 0.3 })).not.toHaveProperty('temperature');
  });

  it('reads a summary against its utility role before rule 9 drops the role', () => {
    const out = wireEquivalent({ summary: true, role: 'utility', temperature: 0.2 });
    expect(out).not.toHaveProperty('temperature');
    expect(out).not.toHaveProperty('role');
  });

  it('keeps a different value, and any value beside a topP', () => {
    expect(wireEquivalent({ role: 'plan', temperature: 0.7 })).toMatchObject({ temperature: 0.7 });
    expect(wireEquivalent({ role: 'plan', temperature: 0, topP: 0.9 })).toMatchObject({ temperature: 0, topP: 0.9 });
  });
});
