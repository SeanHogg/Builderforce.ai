import { describe, expect, it, vi } from 'vitest';
import { requestAddressedReplies } from './requestAddressedReplies';
import type { BrainPersistenceAdapter } from './config';

const agent = { kind: 'agent' as const, ref: 'agent:1', name: 'Ada' };

describe('requestAddressedReplies', () => {
  it('asks each addressed agent and hands every posted reply back', async () => {
    const reply = { id: 4, role: 'assistant', content: 'hi', metadata: null, seq: 4, createdAt: '' };
    const requestAgentReply = vi.fn(async () => reply);
    const onReply = vi.fn();
    await requestAddressedReplies({ persistence: { requestAgentReply } as unknown as BrainPersistenceAdapter, chatId: 3, addressedTo: agent as never, onReply, onError: vi.fn() });
    expect(requestAgentReply).toHaveBeenCalledWith(3, { agentRef: 'agent:1', agentName: 'Ada' });
    expect(onReply).toHaveBeenCalledWith(reply);
  });

  it('says so when the session cannot ask an agent, instead of skipping silently', async () => {
    const onError = vi.fn();
    await requestAddressedReplies({ persistence: {} as BrainPersistenceAdapter, chatId: 3, addressedTo: agent as never, onReply: vi.fn(), onError });
    expect(onError).toHaveBeenCalledWith('This session cannot ask an agent to reply.');
  });

  it('reports one agent failing and still asks the rest', async () => {
    const requestAgentReply = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(null);
    const onError = vi.fn();
    await requestAddressedReplies({
      persistence: { requestAgentReply } as unknown as BrainPersistenceAdapter,
      chatId: 3,
      addressedTo: [agent, { ...agent, ref: 'agent:2' }] as never,
      onReply: vi.fn(),
      onError,
    });
    expect(onError).toHaveBeenCalledWith('down');
    expect(requestAgentReply).toHaveBeenCalledTimes(2);
  });
});
