import { describe, it, expect } from 'vitest';
import { parseMachineSubject, isMachineSubject } from './machineSubject';

describe('machineSubject', () => {
  it('parses agent-host subjects', () => {
    expect(parseMachineSubject('agentHost:5')).toEqual({ kind: 'agent_host', agentHostId: 5, suffix: '5' });
    expect(parseMachineSubject('agentHost:mcp')).toEqual({ kind: 'agent_host', agentHostId: null, suffix: 'mcp' });
    expect(isMachineSubject('agentHost:5')).toBe(true);
  });

  it('regression: the retired `embed:` prefix is not a machine subject', () => {
    expect(parseMachineSubject('embed:k1')).toBeNull();
    expect(isMachineSubject('embed:k1')).toBe(false);
  });

  it('leaves ordinary and empty subjects alone', () => {
    expect(parseMachineSubject('user-1')).toBeNull();
    expect(parseMachineSubject(null)).toBeNull();
    expect(parseMachineSubject(undefined)).toBeNull();
  });
});
