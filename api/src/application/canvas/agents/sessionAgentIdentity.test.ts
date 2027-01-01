import { describe, expect, it } from 'vitest';
import { agentRefsOf, isSeatAgentRef, isSessionAgentRef, manifestIdOfCaller } from './sessionAgentIdentity';

describe('how an agent of a session is spelled', () => {
  it.each([
    ['builtin', 'seat:finance', true],
    ['builtin', 'seat:nobody', false],
    ['builtin', 'seat:constructor', false],
    ['builtin', 'finance', false],
    ['manifest', 'manifest:writer', true],
    ['manifest', 'writer', false],
    ['workforce', '5b2f6a3e-0000-4000-8000-000000000001', true],
    ['workforce', 'seat:finance', false],
    ['registered', 'manifest:writer', false],
    ['workforce', ' padded ', false],
    ['workforce', '', false],
    ['workforce', 'x'.repeat(65), false],
  ] as const)('%s %s → %s', (kind, ref, valid) => {
    expect(isSessionAgentRef(kind, ref)).toBe(valid);
  });

  it('looks a caller up under its own id and, for a bare id, the manifest spelling too', () => {
    expect(agentRefsOf('writer')).toEqual(['manifest:writer', 'writer']);
    expect(agentRefsOf('manifest:writer')).toEqual(['manifest:writer']);
    expect(agentRefsOf('seat:finance')).toEqual(['seat:finance']);
    expect(manifestIdOfCaller('manifest:writer')).toBe('writer');
    expect(manifestIdOfCaller('writer')).toBe('writer');
    expect(isSeatAgentRef('writer')).toBe(false);
  });
});
