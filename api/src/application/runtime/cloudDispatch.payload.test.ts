import { describe, expect, it } from 'vitest';
import {
  payloadObject, readPayload, trimmedString, parseExecutor, withExecutor, parseRunSandbox, withRunSandbox,
  parseFollowUp, parsePolicyGates, parseRoleInstruction, markReaperRequeued, wasReaperRequeued,
} from './cloudDispatch';

describe('cloudDispatch payload helpers', () => {
  it('readPayload returns the fallback for missing, garbage or throwing reads', () => {
    expect(readPayload(null, () => 1, 0)).toBe(0);
    expect(readPayload('{bad', () => 1, 0)).toBe(0);
    expect(readPayload('{"a":2}', (p) => p.a as number, 0)).toBe(2);
    expect(readPayload('{"a":2}', () => { throw new Error('x'); }, 9)).toBe(9);
  });

  it('payloadObject is {} for missing or garbage payloads', () => {
    expect(payloadObject(undefined)).toEqual({});
    expect(payloadObject('nope')).toEqual({});
    expect(payloadObject('{"k":1}')).toEqual({ k: 1 });
  });

  it('trimmedString trims and rejects blanks and non-strings', () => {
    expect(trimmedString('  x ')).toBe('x');
    expect(trimmedString('   ')).toBeUndefined();
    expect(trimmedString(3)).toBeUndefined();
  });

  it('stamps round-trip and preserve other keys', () => {
    expect(parseExecutor(withExecutor('{"a":1}', 'durable'))).toBe('durable');
    expect(JSON.parse(withExecutor('{"a":1}', 'github_actions')).a).toBe(1);
    expect(parseExecutor('{"executor":"container"}')).toBe('durable');
    expect(parseRunSandbox(withRunSandbox(null, 'actions'))).toBe('actions');
    expect(wasReaperRequeued(markReaperRequeued('{"a":1}'))).toBe(true);
  });

  it('regression: garbage payloads keep each parser at its original fallback', () => {
    expect(parsePolicyGates('garbage')).toEqual([]);
    expect(parseRoleInstruction('garbage')).toBeNull();
    expect(parseRoleInstruction('{"reviewInstruction":"  "}')).toBeNull();
    expect(parseFollowUp('garbage')).toBeNull();
    expect(parseFollowUp('{"followUp":{"directive":" go ","priorExecutionId":4}}')).toEqual({ directive: 'go', priorExecutionId: 4 });
    expect(parseRunSandbox('garbage')).toBeUndefined();
  });
});
