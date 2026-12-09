import { describe, expect, it } from 'vitest';
import { associateBrainWithArtifacts } from './canvasBoard';
import { provenanceTargets } from './canvasProvenance';

describe('provenanceTargets', () => {
  it('drops objects that are the target of an explicit connection, keeping the container', () => {
    const explicit = ['a1', 'a2', 'a3'].map((target) => ({ source: 'team', target }));
    expect(provenanceTargets(['team', 'a1', 'a2', 'a3', 'other'], explicit)).toEqual(['team', 'other']);
  });

  it('regression: a team plus six explicitly connected agents gets one provenance edge, not seven', () => {
    const agents = Array.from({ length: 6 }, (_, i) => `agent-${i}`);
    const explicit = agents.map((target, i) => ({ id: `e${i}`, source: 'team', target }));
    const reviewed = explicit.map((edge) => ({ ...edge, data: { connectionKind: 'reference' } }));
    const next = associateBrainWithArtifacts(reviewed, 'brain', provenanceTargets(['team', ...agents], explicit), 'Changed with Brain');
    expect(next).toHaveLength(7);
    expect(next.filter((edge) => edge.label === 'Changed with Brain').map((edge) => edge.target)).toEqual(['team']);
  });
});
