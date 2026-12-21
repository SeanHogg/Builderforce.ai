import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import React from 'react';
import { useBrainConversation } from './useBrainConversation';
import { resetBrainRunStore } from './brainRunStore';
import { streamChatCompletion, type StreamChatResult } from './streamChatCompletion';
import { BrainProvider, type BrainConfig, type BrainPersistenceAdapter } from './config';
import type { BrainMessage } from './types';
import { STRING_KEY_CHAT_ID } from './runLineage';

vi.mock('./streamChatCompletion', async original => ({
  ...await original<typeof import('./streamChatCompletion')>(),
  streamChatCompletion: vi.fn(),
}));

const KEY = 'canvas:session-1';
let seq = 0;
const row = (id: number, role: string, content: string): BrainMessage => ({ id, role, content, metadata: null, seq: id, createdAt: '' });

const persistence = {
  getMessages: vi.fn(async (_key: number | string) => [] as BrainMessage[]),
  subscribeMessages: vi.fn(() => () => {}),
  sendMessages: vi.fn(async (_key: number | string, msgs: Array<{ role: string; content: string; metadata?: string }>) =>
    msgs.map((m) => ({ id: ++seq, role: m.role, content: m.content, metadata: m.metadata ?? null, seq, createdAt: '' }))),
  setMessageFeedback: vi.fn(async () => ({ ok: true })),
  markChatRead: vi.fn(async () => ({ lastReadSeq: 0 })),
  requestAgentReply: vi.fn(),
  upload: vi.fn(),
  uploadUrl: (key: string) => `https://x/${key}`,
} as unknown as BrainPersistenceAdapter;

const config: BrainConfig = {
  transport: { baseUrl: 'https://gw.example', getToken: () => null },
  persistence,
  resolveSystemPrompt: () => 'You are Brain.',
};
const wrapper = ({ children }: { children: React.ReactNode }) => <BrainProvider config={config}>{children}</BrainProvider>;
const mockStream = vi.mocked(streamChatCompletion);
const result = (partial: Partial<StreamChatResult>): StreamChatResult => ({ text: '', toolCalls: [], finishReason: 'stop', ...partial });

beforeEach(() => {
  seq = 0;
  mockStream.mockReset();
  vi.mocked(persistence.getMessages).mockReset().mockResolvedValue([]);
  vi.mocked(persistence.sendMessages).mockClear();
  resetBrainRunStore();
});

describe('regression: useBrainConversation accepts a string RunKey (the Canvas session)', () => {
  it('loads and subscribes to the transcript under the string key', async () => {
    vi.mocked(persistence.getMessages).mockResolvedValue([row(1, 'user', 'draw a box'), row(2, 'assistant', 'done')]);
    const { result: hook } = renderHook(
      () => useBrainConversation({ entryPoint: 'canvas', chatId: KEY }),
      { wrapper },
    );
    await waitFor(() => expect(hook.current.messages.map((m) => m.content)).toEqual(['draw a box', 'done']));
    expect(persistence.getMessages).toHaveBeenCalledWith(KEY);
    expect(persistence.subscribeMessages).toHaveBeenCalledWith(KEY, expect.any(Function));
  });

  it('a host-stored transcript is the conversation, with no provider, no load and no auto-answer of its trailing turn', async () => {
    const hostRows = [row(1, 'user', 'draw a box')];
    // No BrainProvider wrapper: the Canvas mounts bare.
    const { result: hook } = renderHook(() => useBrainConversation({ entryPoint: 'canvas', chatId: KEY, hostTranscript: hostRows }));
    await new Promise((r) => setTimeout(r, 30));
    expect(hook.current.messages).toBe(hostRows);
    expect(hook.current.loadingMessages).toBe(false);
    expect(persistence.getMessages).not.toHaveBeenCalled();
    expect(mockStream).not.toHaveBeenCalled();
    expect(hook.current.buildTriageReport()).toContain('draw a box');
  });

  it('regression: a thumb on a host-stored transcript is filed through the host rating persistence, not the provider chat rows', async () => {
    const hostRows = [row(3, 'assistant', 'done')];
    const hostRating = { setMessageFeedback: vi.fn(async () => ({ ok: true })) };
    vi.mocked(persistence.setMessageFeedback).mockClear();
    const { result: hook } = renderHook(
      () => useBrainConversation({ entryPoint: 'canvas', chatId: KEY, hostTranscript: hostRows, hostRatingPersistence: hostRating }),
      { wrapper },
    );
    await act(async () => { await hook.current.rateMessage(hostRows[0]!, 1); });
    expect(hostRating.setMessageFeedback).toHaveBeenCalledWith(3, 'up', expect.objectContaining({ chatId: KEY }));
    expect(persistence.setMessageFeedback).not.toHaveBeenCalled();
    expect(hook.current.ratings).toEqual({ 3: 1 });
  });

  it('still requires a provider when the host stores no transcript', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useBrainConversation({ entryPoint: 'canvas', chatId: KEY }))).toThrow(/BrainProvider/);
    quiet.mockRestore();
  });

  it('send persists and runs under the string key, and the chat-row callbacks stay out of it', async () => {
    mockStream.mockResolvedValueOnce(result({ text: 'hello there' }));
    const onActivity = vi.fn();
    const onFirstUserTurn = vi.fn();
    const { result: hook } = renderHook(
      () => useBrainConversation({ entryPoint: 'canvas', chatId: KEY, onActivity, onFirstUserTurn }),
      { wrapper },
    );
    await act(async () => { await hook.current.send('Explain this project'); });
    expect(mockStream).toHaveBeenCalledTimes(1);
    // The person's turn is saved under the session key; the RUN's own rows go through `savedChatOf` (a string key has no server chat: STRING_KEY_CHAT_ID, which the host's port ignores).
    const keys = vi.mocked(persistence.sendMessages).mock.calls.map(([key]) => key);
    expect(keys[0]).toBe(KEY);
    expect(keys.slice(1).every((key) => key === STRING_KEY_CHAT_ID)).toBe(true);
    expect(onActivity).not.toHaveBeenCalled();
    expect(onFirstUserTurn).not.toHaveBeenCalled();
    // A session is not a chat row: the triage report names no chat id.
    expect(hook.current.buildTriageReport()).not.toContain('Chat:      #');
  });
});
