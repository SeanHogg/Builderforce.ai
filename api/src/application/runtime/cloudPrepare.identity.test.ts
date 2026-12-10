/**
 * A registered agent's cloud identity is lowered by the ONE builder (`manifestAgentSpec` → `lowerAgentSpec`), so it is
 * the prompt the same personality renders as a manifest agent or a canvas card — and the agent's own personality is
 * rendered there once, not again by the capability block.
 */
import { describe, expect, it } from 'vitest';
import { lowerAgentSpec, manifestAgentSpec, PERSONA_BLOCK_HEADER } from '@builderforce/agent-tools';
import { cloudAgentIdentityPrompt } from './cloudPrepare';

const psychometric = { enneagramType: 5, vector: { 'hexaco.openness': 80 } };

describe('cloudAgentIdentityPrompt', () => {
  it('renders the same prompt as the equivalent manifest agent', () => {
    const prompt = cloudAgentIdentityPrompt({ name: 'Rhea', title: 'Head of Research', bio: 'Finds what matters.' }, JSON.stringify(psychometric), 'fallback');
    const manifestFile = ['---', 'name: Rhea', 'title: Head of Research', 'bio: Finds what matters.', `psychometric: ${JSON.stringify(psychometric)}`, '---'].join('\n');
    expect(prompt).toBe(lowerAgentSpec(manifestAgentSpec({ name: 'research', instructions: manifestFile })).systemPrompt);
    expect(prompt).toContain(PERSONA_BLOCK_HEADER);
  });

  it('is empty for a run with no agent, and names the run label when the definition is missing', () => {
    expect(cloudAgentIdentityPrompt(null, null, 'Auto')).toBe('');
    expect(cloudAgentIdentityPrompt(null, JSON.stringify(psychometric), 'Auto').startsWith('You are Auto.')).toBe(true);
  });
});
