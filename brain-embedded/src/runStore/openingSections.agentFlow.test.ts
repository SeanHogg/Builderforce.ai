import { describe, expect, it } from 'vitest';
import { assembleOpening } from './openingSections';

describe('assembleOpening — Agent Flow', () => {
  it('regression: the Agent Flow text follows the host prompt and the project, and adds nothing when absent', () => {
    const out = assembleOpening('HOST', { project: { id: 7, name: 'Acme' }, agentFlow: 'FLOWTEXT' });
    expect(out.indexOf('FLOWTEXT')).toBeGreaterThan(out.indexOf('HOST'));
    expect(out.indexOf('FLOWTEXT')).toBeGreaterThan(out.indexOf('Acme'));
    expect(assembleOpening('HOST', { agentFlow: '' })).toBe('HOST');
  });
});
