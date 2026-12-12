import { describe, expect, it } from 'vitest';
import { WORKFORCE_AGENT_REF_MAX, workforceAgentRef } from './workforceAgentRef';

describe('workforceAgentRef', () => {
  it('qualifies the agent id by its workspace scope', () => {
    expect(workforceAgentRef('proj-1', 'writer')).toBe('wf:proj-1:writer');
  });

  it('regression: two scopes\' `writer` agents never share a ref', () => {
    expect(workforceAgentRef('proj-1', 'writer')).not.toBe(workforceAgentRef('proj-2', 'writer'));
  });

  it('is stable and trims its parts', () => {
    expect(workforceAgentRef(' proj-1 ', ' writer ')).toBe(workforceAgentRef('proj-1', 'writer'));
  });

  it('fits agent_ref (64) for a long pair and keeps distinct pairs distinct', () => {
    const long = 'x'.repeat(100);
    const a = workforceAgentRef(`${long}a`, 'writer');
    const b = workforceAgentRef(`${long}b`, 'writer');
    expect(a.length).toBeLessThanOrEqual(WORKFORCE_AGENT_REF_MAX);
    expect(a).not.toBe(b);
    expect(a).toBe(workforceAgentRef(`${long}a`, 'writer'));
  });
});
