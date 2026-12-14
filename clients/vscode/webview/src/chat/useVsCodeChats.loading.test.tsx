// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { BrainProvider, type BrainChat } from '@seanhogg/builderforce-brain-embedded';
import { ChatHistoryList } from '@seanhogg/builderforce-brain-ui';
import { request, type InitData } from '../bridge/vscodeBridge';
import { createHostPersistence } from '../bridge/hostPersistence';
import { useVsCodeChats } from './useVsCodeChats';

vi.mock('../bridge/vscodeBridge', () => ({
  onHostMessage: () => () => {}, onRefresh: () => () => {}, post: vi.fn(), request: vi.fn(),
}));
vi.mock('../bridge/hostPersistence', () => ({
  createHostPersistence: () => ({ getMessages: async () => [] }),
}));

const chat = { id: 7, title: 'Saved conversation', projectId: null } as BrainChat;
function History() {
  const { chats, loading } = useVsCodeChats({ autoArchiveAfterDays: 0 } as InitData, 'New chat');
  return <ChatHistoryList loading={loading} total={chats.length} labels={{ loading: 'Lädt…', empty: 'Leer' }}>
    {chats.map((row) => <span key={row.id}>{row.title}</span>)}
  </ChatHistoryList>;
}

describe('history while the local store opens', () => {
  it.each([true, false])('regression: a timed-out list shows loading through recovery when readiness arrives first=%s', async (readyFirst) => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    let opened!: () => void;
    let failList!: (error: Error) => void;
    let reply!: (rows: BrainChat[]) => void;
    vi.mocked(request).mockImplementation(() => new Promise<void>((resolve) => { opened = resolve; }) as never);
    const listChats = vi.fn<() => Promise<BrainChat[]>>()
      .mockImplementationOnce(() => new Promise((_resolve, reject) => { failList = reject; }))
      .mockImplementationOnce(() => new Promise((resolve) => { reply = resolve; }));
    const container = document.createElement('div');
    const root = createRoot(container);
    try {
      await act(async () => root.render(
        <BrainProvider config={{ transport: {} as never, persistence: { ...createHostPersistence(), listChats } }}>
          <History />
        </BrainProvider>,
      ));
      expect(request).toHaveBeenCalledWith('local.historyReady');
      expect(container.textContent).toBe('Lädt…');
      const timeout = () => failList(new Error('Timed out waiting for the store'));
      await act(async () => (readyFirst ? opened : timeout)());
      expect(container.textContent).toBe('L�dt�');
      expect(listChats).toHaveBeenCalledTimes(1);
      await act(async () => (readyFirst ? timeout : opened)());
      expect(listChats).toHaveBeenCalledTimes(2);
      expect(container.textContent).toBe('Lädt…');
      await act(async () => reply([chat]));
      expect(container.querySelector('[role="list"]')?.textContent).toBe(chat.title);
      expect(container.querySelector('[role="status"]')).toBeNull();
    } finally {
      act(() => root.unmount());
    }
  });
});
