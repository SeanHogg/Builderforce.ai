import { describe, expect, it } from 'vitest';
import { DEFAULT_MODELS, defaultModelFor } from './defaultModels.js';

describe('defaultModelFor', () => {
  it('regression: returns the ids that were previously hard-coded in the frontend', () => {
    expect(defaultModelFor('browserAgent')).toBe('anthropic/claude-3-haiku');
    expect(defaultModelFor('chat')).toBe('openai/gpt-4o-mini');
    expect(defaultModelFor('adminPromptWriter')).toBe('anthropic/claude-3.7-sonnet');
  });

  it('answers a gateway id for every role', () => {
    for (const role of Object.keys(DEFAULT_MODELS) as Array<keyof typeof DEFAULT_MODELS>) {
      expect(defaultModelFor(role)).toMatch(/^[a-z-]+\/[\w.:-]+$/);
    }
  });
});
