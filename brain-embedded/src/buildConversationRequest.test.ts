import { describe, expect, it, vi } from 'vitest';
import { buildConversationRequest, type ConversationRequestBase } from './buildConversationRequest';
import type { BrainMessage } from './types';

const base = (over: Partial<ConversationRequestBase> = {}): ConversationRequestBase => ({
  entryPoint: 'canvas',
  fullSystemPrompt: 'system',
  toolSpecs: undefined,
  stream: vi.fn(),
  persistence: { sendMessages: vi.fn() } as never,
  onActivity: undefined,
  ...over,
});
const row = (id: number, role: string, content: string): BrainMessage => ({ id, role, content, metadata: null, seq: id, createdAt: '' });

describe('buildConversationRequest', () => {
  it('carries the entry point, system prompt and the turn', () => {
    const request = buildConversationRequest(base(), [], [], 'hello', 9);
    expect(request.entryPoint).toBe('canvas');
    expect(request.resolvedSystemPrompt).toBe('system');
    expect(request.userTurn).toBe('hello');
    expect(request.userTurnMessageId).toBe(9);
  });

  it('omits tools when none are offered and keeps them when they are', () => {
    expect(buildConversationRequest(base({ toolSpecs: [] }), [], [], 'x').tools).toBeUndefined();
    const tool = { type: 'function' as const, function: { name: 't', description: '', parameters: { type: 'object' } } };
    expect(buildConversationRequest(base({ toolSpecs: [tool] }), [], [], 'x').tools).toEqual([tool]);
  });

  it('seeds the run from the transcript behind the turn', () => {
    const request = buildConversationRequest(base(), [row(1, 'user', 'a'), row(2, 'assistant', 'b')], [], 'c');
    expect(request.seed?.map((m) => m.content)).toEqual(['a', 'b']);
  });

  it('marks an injected turn so no run reads it as the person\'s words', () => {
    const request = buildConversationRequest(base(), [], [], 'continue', 5, true);
    expect(request.injectedTurnIds).toEqual([5]);
  });
});
