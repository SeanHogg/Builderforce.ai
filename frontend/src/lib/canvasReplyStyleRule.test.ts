import { describe, expect, it } from 'vitest';
import { canvasSystemMessages, promptNamedTools } from './canvasAiSystemPrompt';
import { AGENT_TEAM_MODEL_NOTE, REPLY_STYLE_RULE, STARTER_FILES_NEXT, manifestInvalidError } from './canvasReplyStyleRule';

const IDENTIFIER = /\b(?:canvas|builtin)_[a-z0-9_]+\b/;

describe('the Brain talks about its work in plain words', () => {
  it('regression: the canvas system prompt forbids naming tools and inventing an agent model', () => {
    const messages = canvasSystemMessages({ prompt: 'create an agent workforce', canvasSnapshot: '{}', persistence: 'local', memoryBlock: '' });
    const contents = messages.map((message) => String(message.content));
    expect(contents).toContain(REPLY_STYLE_RULE);
    expect(REPLY_STYLE_RULE).toMatch(/Never name a tool/);
    expect(REPLY_STYLE_RULE).toMatch(/workspace's default model/);
  });

  it('the rule itself names no tool, so it never adds a tool the turn must be given', () => {
    expect(REPLY_STYLE_RULE).not.toMatch(IDENTIFIER);
    expect(promptNamedTools([{ role: 'system', content: REPLY_STYLE_RULE }]).size).toBe(0);
  });

  it('regression: tool-result texts the model may repeat carry no tool identifiers', () => {
    for (const text of [AGENT_TEAM_MODEL_NOTE, STARTER_FILES_NEXT, manifestInvalidError('builderforce.json')]) {
      expect(text).not.toMatch(IDENTIFIER);
    }
  });

  it('regression: the team result states the agents use the default model, and names no invented model', () => {
    expect(AGENT_TEAM_MODEL_NOTE).toMatch(/workspace's default model/);
    expect(AGENT_TEAM_MODEL_NOTE).not.toMatch(/gpt-4o/i);
  });
});
