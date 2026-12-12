import { describe, expect, it } from 'vitest';
import { CHART_FENCE_GUIDE } from '@builderforce/agent-loop';
import { ideSystemPromptBase } from './ideSystemPrompt';

describe('ideSystemPromptBase chart fences', () => {
  it.each([true, false])('regression: the capabilities text carries the chart fence guide (workspace=%s)', (hasWorkspace) => {
    const prompt = ideSystemPromptBase(hasWorkspace);
    expect(prompt).toContain(CHART_FENCE_GUIDE);
    expect(prompt).toContain('```chart3d');
  });
});
