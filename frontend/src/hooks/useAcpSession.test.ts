import { describe, expect, it } from 'vitest';
import type { RequestPermissionRequest } from '@agentclientprotocol/sdk';
import { applySessionUpdate, permissionOutcome, type AcpTranscriptEntry } from './useAcpSession';

const text = (t: string) => ({ type: 'text' as const, text: t });

describe('applySessionUpdate', () => {
  it('extends consecutive agent chunks and starts a new entry on a kind change', () => {
    let entries: AcpTranscriptEntry[] = [{ kind: 'user', text: 'hi' }];
    entries = applySessionUpdate(entries, { sessionUpdate: 'agent_message_chunk', content: text('Hel') });
    entries = applySessionUpdate(entries, { sessionUpdate: 'agent_message_chunk', content: text('lo') });
    expect(entries).toEqual([
      { kind: 'user', text: 'hi' },
      { kind: 'agent', text: 'Hello' },
    ]);
  });

  it('adds a tool call and patches it in place', () => {
    let entries = applySessionUpdate([], { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'exec: ls' });
    entries = applySessionUpdate(entries, { sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed' });
    expect(entries).toEqual([{ kind: 'tool', toolCallId: 't1', title: 'exec: ls', status: 'completed' }]);
  });
});

describe('permissionOutcome', () => {
  const request: RequestPermissionRequest = {
    sessionId: 's1',
    toolCall: { toolCallId: 'approval:1', title: 'exec: ls' },
    options: [
      { optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'deny', name: 'Deny', kind: 'reject_once' },
    ],
  };

  it('selects the host option matching the decision', () => {
    expect(permissionOutcome(request, true)).toEqual({ outcome: { outcome: 'selected', optionId: 'allow-once' } });
    expect(permissionOutcome(request, false)).toEqual({ outcome: { outcome: 'selected', optionId: 'deny' } });
  });

  it('cancels when the host offered no matching option', () => {
    expect(permissionOutcome({ ...request, options: [] }, true)).toEqual({ outcome: { outcome: 'cancelled' } });
  });
});
