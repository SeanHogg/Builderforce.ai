import { describe, expect, it } from 'vitest';
import { LOCAL_AGENT_CHOICE_PREFIX, localAgentIdOf, localAgentPersonaChoice } from './localAgents';

describe('local agent persona choices', () => {
  it('round-trips an id through the choice', () => {
    expect(localAgentPersonaChoice('claude-code')).toBe(`${LOCAL_AGENT_CHOICE_PREFIX}claude-code`);
    expect(localAgentIdOf(localAgentPersonaChoice('claude-code'))).toBe('claude-code');
  });

  it('reads no id from any other persona choice', () => {
    expect(localAgentIdOf('default')).toBeUndefined();
    expect(localAgentIdOf(undefined)).toBeUndefined();
    expect(localAgentIdOf(null)).toBeUndefined();
  });

  it('reads no id from a bare prefix', () => {
    expect(localAgentIdOf(LOCAL_AGENT_CHOICE_PREFIX)).toBeUndefined();
  });
});
