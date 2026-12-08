import { describe, expect, it } from 'vitest';
import { specialistPrompt, synthesisPrompt } from './runCanvasGroupTurn';

describe('runCanvasGroupTurn prompts', () => {
  it('the synthesis prompt embeds each specialist reply under their own name', () => {
    const prompt = synthesisPrompt('plan the launch', [{ name: 'Ada', text: 'use a timeline' }, { name: 'Bo', text: 'add a budget' }]);
    expect(prompt).toContain('plan the launch');
    expect(prompt).toContain('Ada: use a timeline');
    expect(prompt).toContain('Bo: add a budget');
  });

  it('regression: the synthesis prompt never asks the Brain to speak for an agent who did not reply', () => {
    expect(synthesisPrompt('x', [{ name: 'Ada', text: 'y' }])).toMatch(/never speak for an agent who did not reply/);
  });

  it('the specialist prompt carries the request', () => {
    expect(specialistPrompt('plan it')).toContain('plan it');
  });
});
