import { type ReactNode, useLayoutEffect, useState } from 'react';
import { indexedDB } from 'fake-indexeddb';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { commitBoardDiff, createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { boardOf, openTestBlobs, openTestLocks, openTestStore, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { keepImportBytes } from '@/domains/canvas/infrastructure/localFirst/importReceipts';

/*
 * regression: a file dropped on a board was lost when the page was reloaded while it was being read, or before the result was
 * saved: the stored card still said "Reading the file…", nothing read it again, and its bytes were gone.
 */

const runtime = vi.hoisted(() => ({ current: undefined as unknown }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => runtime.current }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { importPhase } from '../importActivity';
import { useCanvasFileIntake } from './useCanvasFileIntake';
import { resumeRetryMs, useInterruptedImports } from './useInterruptedImports';

const TEXT = 'Offline figure report';
const composer = { setPrompt: vi.fn(), openBrainDock: vi.fn(), setSelectedId: vi.fn(), setSelectedIds: vi.fn() };
const setNotice = vi.fn();
const label = (key: string) => key;
const boardState = { setPrompt: composer.setPrompt, t: label, importLabel: label } as never;
const attachmentBytesStrategy = vi.fn(async () => null);
const mediaSink = vi.fn(async () => ({ url: 'blob:page/1', reference: 'media:1' }));

let shown: CanvasObject[] = [];
let store: ReturnType<typeof openTestStore>;
let blobs: ReturnType<typeof openTestBlobs>;
let locks: ReturnType<typeof openTestLocks>;
let boardId: string;
let cardId: string;

const stub = (id: string): CanvasObject => ({
  id, type: 'creation', position: { x: 40, y: 80 },
  data: { kind: 'file', title: 'report.md', fileName: 'report.md', mimeType: 'text/markdown', importPending: true, importStartedAt: new Date().toISOString() },
});

function Board({ initial, canEdit, stageActive, children }: { initial: CanvasObject[]; canEdit: boolean; stageActive: boolean; children: ReactNode }) {
  const [nodes, setNodes] = useState(initial);
  const [session] = useState(() => ({ sessionId: boardId }));
  useLayoutEffect(() => { shown = nodes; }, [nodes]);
  return (
    <CanvasTestValues
      board={{ nodes, setNodes, setNotice, setSelectedId: composer.setSelectedId, setSelectedIds: composer.setSelectedIds } as never}
      boardState={boardState}
      session={canEdit ? session : { ...session, canEdit }}
      host={{ stageActive }}
    >{children}</CanvasTestValues>
  );
}

/** The page after a load: the board as stored, the real intake, and the resume of what a reload interrupted. */
function openPage(initial: CanvasObject[], { canEdit = true, stageActive = true } = {}) {
  const view = { stageActive };
  const page = renderHook(() => {
    const intake = useCanvasFileIntake({ addAtCenter: vi.fn(), attachmentBytesStrategy, mediaSink, openBrainDock: composer.openBrainDock, seatTeammate: vi.fn() });
    useInterruptedImports({ boardLoaded: true, importCard: intake.importCard });
    return intake;
  }, { wrapper: ({ children }) => <Board initial={initial} canEdit={canEdit} stageActive={view.stageActive}>{children}</Board> });
  return { ...page, showStage: () => { view.stageActive = true; page.rerender(); } };
}

const dataOf = (id: string) => shown.find((node) => node.id === id)?.data;
const kept = () => blobs.ids('import-');
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 60); }); });

beforeEach(async () => {
  [boardId, cardId] = [uuid(), uuid()];
  store = openTestStore(indexedDB, `interrupted-${boardId}`);
  blobs = openTestBlobs(indexedDB, `interrupted-${boardId}-blobs`);
  locks = openTestLocks();
  runtime.current = { store, blobs };
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
  await createBoard(testContext(store), { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' }, board: boardOf([stub(cardId)]) });
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(navigator, 'locks');
  store.close();
  blobs.close();
  vi.clearAllMocks();
});

describe('a board reopened with an interrupted import', () => {
  it('regression: reads the file again into the same card, and leaves the composer, Brain and the selection alone', async () => {
    await keepImportBytes(blobs, cardId, new File([TEXT], 'report.md', { type: 'text/markdown' }));
    openPage([stub(cardId)]);
    await waitFor(() => expect(dataOf(cardId)).toMatchObject({ kind: 'document', markdown: TEXT, importPending: false }));
    expect(shown).toHaveLength(1);
    expect(shown[0]!.position).toEqual({ x: 40, y: 80 });
    for (const seize of Object.values(composer)) expect(seize).not.toHaveBeenCalled();

    // The bytes outlive the read: only the saved card makes them unnecessary.
    await waitFor(() => expect(importPhase(cardId)).toBe('ended'));
    await settle();
    expect(await kept()).toHaveLength(1);
    await commitBoardDiff(testContext(store), boardId, boardOf([stub(cardId)]), boardOf(shown));
    await waitFor(async () => expect(await kept()).toEqual([]));
    await waitFor(() => expect(locks.held.size).toBe(0));
  });

  it('leaves a card alone whose bytes are not on this device', async () => {
    const card = stub(cardId);
    openPage([card]);
    await settle();
    await waitFor(() => expect(importPhase(cardId)).toBeUndefined());
    expect(shown[0]).toBe(card);
  });

  it('does not resume for a person who cannot edit', async () => {
    await keepImportBytes(blobs, cardId, new File([TEXT], 'report.md'));
    openPage([stub(cardId)], { canEdit: false });
    await settle();
    expect(dataOf(cardId)).toMatchObject({ importPending: true });
    expect(await kept()).toHaveLength(1);
  });

  it('waits for a hidden board to be shown', async () => {
    await keepImportBytes(blobs, cardId, new File([TEXT], 'report.md'));
    const page = openPage([stub(cardId)], { stageActive: false });
    await settle();
    expect(dataOf(cardId)).toMatchObject({ importPending: true });
    page.showStage();
    await waitFor(() => expect(dataOf(cardId)).toMatchObject({ markdown: TEXT }));
  });

  it('does not import a card another tab is importing', async () => {
    await keepImportBytes(blobs, cardId, new File([TEXT], 'report.md'));
    locks.held.add(`builderforce:canvas-import:${cardId}`);
    openPage([stub(cardId)]);
    await waitFor(() => expect(importPhase(cardId)).toBe('elsewhere'));
    expect(dataOf(cardId)).toMatchObject({ importPending: true });
  });
});

describe('a board that closes during an import, without a page reload', () => {
  /** A file whose text is there only once `open` is called. */
  const slowFile = (name: string) => {
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    const file = new File([TEXT], name, { type: 'text/markdown' });
    return { file: Object.assign(file, { text: () => gate.then(() => TEXT) }), open };
  };

  it('regression: its cards, the one being read and the one still waiting, finish when it is opened again', async () => {
    const reading = slowFile('report.md');
    const first = openPage([]);
    act(() => { void first.result.current.addFilesToCanvas([reading.file, new File([TEXT], 'second.md', { type: 'text/markdown' })], { x: 0, y: 0 }); });
    const stored = shown;
    expect(stored).toHaveLength(2);
    await act(async () => { await commitBoardDiff(testContext(store), boardId, boardOf([stub(cardId)]), boardOf(stored)); });
    first.unmount();

    openPage(stored);
    const texts = () => shown.map((node) => node.data.markdown);
    await waitFor(() => expect(texts()).toEqual([TEXT, TEXT]), { timeout: 4_000 });
    // The first board's read ends at last: it no longer has a card to fill.
    const finished = shown;
    reading.open();
    await settle();
    expect(shown.map(({ id, data }) => [id, data.markdown])).toEqual(finished.map(({ id, data }) => [id, data.markdown]));

    await commitBoardDiff(testContext(store), boardId, boardOf(stored), boardOf(shown));
    await waitFor(async () => expect(await kept()).toEqual([]));
    await waitFor(() => expect(locks.held.size).toBe(0));
  });

  it('regression: asks again soon for a card whose claim the page just left still held', async () => {
    await keepImportBytes(blobs, cardId, new File([TEXT], 'report.md'));
    const lock = `builderforce:canvas-import:${cardId}`;
    locks.held.add(lock);
    openPage([stub(cardId)]);
    await waitFor(() => expect(importPhase(cardId)).toBe('elsewhere'));
    locks.held.delete(lock);
    await waitFor(() => expect(dataOf(cardId)).toMatchObject({ markdown: TEXT }), { timeout: 2_000 });
    expect([0, 1, 2, 9].map(resumeRetryMs)).toEqual([250, 1_000, 5_000, 5_000]);
  });
});

describe('a file dropped on the board', () => {
  it('regression: its bytes are kept for its card until the finished card is saved', async () => {
    const { result } = openPage([]);
    let imported: Promise<void> | undefined;
    act(() => { imported = result.current.addFilesToCanvas([new File([TEXT], 'report.md', { type: 'text/markdown' })], { x: 0, y: 0 }); });
    // The card is there before anything was kept or read.
    expect(shown[0]!.data).toMatchObject({ importPending: true, mimeType: 'text/markdown', importStartedAt: expect.any(String) });
    const dropped = shown[0]!;
    await act(async () => { await imported; });
    await waitFor(async () => expect(await kept()).toEqual([`import-${dropped.id}`]));
    expect(dataOf(dropped.id)).toMatchObject({ markdown: TEXT, importPending: false });
    expect(composer.openBrainDock).toHaveBeenCalled();
    await commitBoardDiff(testContext(store), boardId, boardOf([]), boardOf(shown));
    await waitFor(async () => expect(await kept()).toEqual([]));
  });

  it('is imported all the same when its bytes cannot be kept', async () => {
    runtime.current = { store, blobs: { ...blobs, put: async () => { throw new Error('storage_full'); } } };
    const { result } = openPage([]);
    await act(async () => { await result.current.addFilesToCanvas([new File([TEXT], 'report.md')], { x: 0, y: 0 }); });
    expect(shown[0]!.data).toMatchObject({ markdown: TEXT, importPending: false });
  });
});
