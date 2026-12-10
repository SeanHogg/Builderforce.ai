/**
 * A draft agent card's persona is the prompt the same personality renders as a manifest agent (front matter) — the
 * card's role, personality and psychometric through the ONE builder (`manifestAgentSpec` → `lowerAgentSpec`).
 */
import { describe, expect, it } from 'vitest';
import { lowerAgentSpec, manifestAgentSpec, PERSONA_BLOCK_HEADER } from '@builderforce/agent-tools';
import { canvasDraftPersona } from './canvasAiSystemPrompt';

describe('canvasDraftPersona', () => {
  it('renders the same prompt as the equivalent manifest agent file', () => {
    const card = {
      role: 'Chief Marketing Officer',
      personality: 'Blunt and curious.',
      instructions: 'Own the launch plan.',
      psychometric: { vector: { 'hexaco.openness': 85 } },
    };
    const manifestFile = ['---', 'title: Chief Marketing Officer', 'bio: Blunt and curious.', 'psychometric:', '  vector:', '    hexaco.openness: 85', '---', 'Own the launch plan.'].join('\n');
    const persona = canvasDraftPersona('Maya', card);
    expect(persona).toBe(lowerAgentSpec(manifestAgentSpec({ name: 'Maya', instructions: manifestFile })).systemPrompt);
    expect(persona.startsWith('You are Maya, Chief Marketing Officer. Blunt and curious.')).toBe(true);
    expect(persona).toContain(PERSONA_BLOCK_HEADER);
    expect(persona.endsWith('Own the launch plan.')).toBe(true);
  });

  it("falls back to the card's subtitle for direction and ignores an unusable psychometric", () => {
    expect(canvasDraftPersona('Draft specialist', { subtitle: 'Review the pricing page.', psychometric: 'not json', personality: 42 }))
      .toBe('You are Draft specialist.\n\nReview the pricing page.');
  });
});
