// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createComposerDraftStore, createLocalComposerHost, isComposerCommandMessage } from '@seanhogg/builderforce-brain-embedded';
import { useComposerCommands } from '@seanhogg/builderforce-brain-ui';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';

vi.mock('@/lib/workspaceFileEvents', () => ({ notifyWorkspaceFilesChanged: vi.fn() }));

import { workspaceStarterKitExecutor } from '@/lib/workspace/workspaceStarterKit';
import { buildWebComposerRegistry } from './useWebComposerRegistry';
import { webComposerChoiceLabels, webComposerCommandText, webComposerReasons, type ComposerTranslate } from './webComposerCommandText';

// The web's own wording, in English: the words are not under test, the pipeline is.
const t: ComposerTranslate = (key, values = {}) => `${key}${Object.keys(values).length ? ` ${JSON.stringify(values)}` : ''}`;

function fakeStore(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const store = {
    id: 3,
    kind: 'server' as const,
    list: async () => [...files.keys()].map((path) => ({ path, content: '', type: 'file' as const })),
    read: async (path: string) => files.get(path) ?? '',
    write: vi.fn(async (path: string, content: string) => { files.set(path, content); }),
    remove: async (path: string) => { files.delete(path); },
    search: async () => ({ matches: [], truncated: false }),
  } as unknown as WorkspaceFileStore;
  return { store, files };
}

function setup(initialFiles: Record<string, string> = {}, approve = true) {
  const { store, files } = fakeStore(initialFiles);
  const text = webComposerCommandText(t);
  const confirm = vi.fn(async () => approve);
  const executors = { 'starter-kit': workspaceStarterKitExecutor({ store, name: 'My app', confirm, text }) };
  const registry = buildWebComposerRegistry({
    registered: executors, environments: [], text, reasons: webComposerReasons(t), choices: webComposerChoiceLabels(t),
  });
  const recorded: Array<{ chatId: number; row: { role: string; content: string; metadata: string } }> = [];
  const sentRows: Array<{ chatId: number; rows: Array<{ role: string; content: string; metadata?: string }> }> = [];
  const persistence = {
    sendMessages: vi.fn(async (chatId: number, rows: Array<{ role: string; content: string; metadata?: string }>) => {
      sentRows.push({ chatId, rows });
      return rows.map((row, index) => ({ id: sentRows.length * 10 + index, ...row }));
    }),
  };
  const host = createLocalComposerHost({
    registry: () => registry,
    executors: () => executors,
    text,
    record: async (chatId, row) => { recorded.push({ chatId, row }); await persistence.sendMessages(chatId, [row]); },
  });
  const draftStore = createComposerDraftStore();
  const sendToModel = vi.fn();
  const view = renderHook(() => useComposerCommands({
    host,
    help: registry.help(),
    draftStore,
    submit: sendToModel,
    seed: (value: string) => draftStore.set(value),
    persistence: persistence as never,
    ensureChatId: async () => 5,
    reloadMessages: () => undefined,
    messages: [],
  }));
  return { view, draftStore, sendToModel, persistence, sentRows, recorded, files, store, confirm };
}

describe('the web composer runs `/` commands', () => {
  it('regression: typing /starter-kit <kit> records the line as a chat row and runs the kit, and the line never reaches a model', async () => {
    const { view, draftStore, sendToModel, sentRows, files, recorded } = setup();
    draftStore.set('/starter-kit react-node');

    await act(async () => { view.result.current.submit(); });

    // The line is the person's message in the chat, a command row (never model input), recorded BEFORE the kit ran.
    await waitFor(() => expect(sentRows.length).toBeGreaterThanOrEqual(1));
    const [first] = sentRows;
    expect(first?.chatId).toBe(5);
    expect(first?.rows[0]).toMatchObject({ role: 'user', content: '/starter-kit react-node' });
    expect(isComposerCommandMessage({ role: 'user', content: '/starter-kit react-node', metadata: first!.rows[0]!.metadata } as never)).toBe(true);

    // The kit ran through the workspace store.
    await waitFor(() => expect(files.size).toBeGreaterThan(0));
    expect([...files.keys()].some((path) => path.endsWith('builderforce.json'))).toBe(true);

    // Its answer is the next row of the chat, from the host, also a command row.
    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(recorded[0]?.chatId).toBe(5);
    expect(recorded[0]?.row.role).toBe('assistant');
    expect(isComposerCommandMessage({ role: 'assistant', content: recorded[0]!.row.content, metadata: recorded[0]!.row.metadata } as never)).toBe(true);

    // Not a model turn.
    expect(sendToModel).not.toHaveBeenCalled();
  });

  it('a line that is not a command goes through the turn door unchanged', async () => {
    const { view, draftStore, sendToModel, sentRows } = setup();
    draftStore.set('/api/users returns 500');

    await act(async () => { view.result.current.submit(); });

    expect(sendToModel).toHaveBeenCalledTimes(1);
    expect(sentRows).toHaveLength(0);
  });

  it('asks before overwriting: a declined approval writes nothing', async () => {
    const { view, draftStore, files, confirm, recorded } = setup({ 'README.md': 'mine', 'package.json': '{"name":"mine"}' }, false);
    draftStore.set('/starter-kit react-node');

    await act(async () => { view.result.current.submit(); });

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(files.get('README.md')).toBe('mine');
    expect(files.get('package.json')).toBe('{"name":"mine"}');
    expect(files.size).toBe(2);
  });

  it('a kit that does not exist is answered as a problem, writes nothing and is not sent to a model', async () => {
    const { view, draftStore, sendToModel, files, recorded } = setup();
    draftStore.set('/starter-kit nope');

    await act(async () => { view.result.current.submit(); });

    await waitFor(() => expect(recorded).toHaveLength(1));
    expect(files.size).toBe(0);
    expect(sendToModel).not.toHaveBeenCalled();
  });
});
