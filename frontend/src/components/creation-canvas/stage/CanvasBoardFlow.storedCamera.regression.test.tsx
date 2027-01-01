// @vitest-environment jsdom
/**
 * A signed-in board mounts empty, so React Flow's own fit waited for the first cards to be measured and then ran over the camera the
 * open had just restored. The REAL React Flow and the real open (`useBoardOpen`) over a real store; only the layout jsdom lacks is
 * supplied: element sizes, and a ResizeObserver this test fires by hand.
 */
import { useState, type ReactNode } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { applyNodeChanges, type NodeChange, type ReactFlowInstance } from '@xyflow/react';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreationFlowNode } from '../CreationNode';

type Detail = (detail: unknown, objectIds: Set<string>) => void;
const h = vi.hoisted(() => ({ runtime: undefined as unknown, onDetail: undefined as unknown, reconcile: undefined as unknown, destination: undefined as unknown }));

vi.mock('@/components/canvas/CanvasCommands', () => ({ CANVAS_FIT_MIN_ZOOM: 0.1, CanvasCommands: () => null }));
vi.mock('../RemoteCursors', () => ({ RemoteCursors: () => null }));
vi.mock('../phase/PhaseGhostCard', () => ({ PhaseGhostCard: () => null }));
vi.mock('../canvasRuntimeState', async (importOriginal) => {
  const state = { setAllMembers: () => undefined, setCurrentUserId: () => undefined, setLoadingSession: () => undefined, setMembers: () => undefined };
  return { ...(await importOriginal<object>()), useCanvasRuntimeState: () => state };
});
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => h.runtime, studioDestination: () => h.destination }));
vi.mock('@/lib/pendingWork', () => ({ awaitBoardCreated: async () => undefined, updateLocalCreationSession: async () => undefined, writeLocalCreationSession: async () => undefined }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { recordOutcome: async () => undefined } }));
vi.mock('@/domains/canvas/infrastructure/localFirst/pullBoardSource', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createPullBoardSource: ({ onDetail }: { onDetail: unknown }) => { h.onDetail = onDetail; return {}; },
}));
vi.mock('@/domains/canvas/infrastructure/localFirst/boardOpen', () => ({ reconcileBoard: () => (h.reconcile as () => Promise<unknown>)() }));

import { createBoard, type BoardWriteContext } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { DEFAULT_BOARD_CAMERA } from '@/domains/canvas/infrastructure/localFirst/boardCamera';
import { CANVAS_BOARD } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useBoardOpen } from '../hooks/useBoardOpen';
import { CanvasBoardFlow } from './CanvasBoardFlow';

const PANE = { width: 1200, height: 800 };
const CARD = { width: 200, height: 100 };
const CAMERA = { x: -900, y: -700, zoom: 1.5 };
const CARD_X = 4000;

/** Every live observer; `measure` reports each card React Flow is watching, as the browser does after layout. */
const observers = new Set<{ callback: ResizeObserverCallback; targets: Set<Element> }>();
class ManualResizeObserver {
  private readonly entry: { callback: ResizeObserverCallback; targets: Set<Element> };
  constructor(callback: ResizeObserverCallback) { this.entry = { callback, targets: new Set() }; observers.add(this.entry); }
  observe(target: Element) { this.entry.targets.add(target); }
  unobserve(target: Element) { this.entry.targets.delete(target); }
  disconnect() { observers.delete(this.entry); }
}
const isCard = (element: Element) => element.classList.contains('react-flow__node');
const watchedCards = () => [...observers].flatMap(({ callback, targets }) => [...targets].filter(isCard).map((target) => ({ callback, target })));
async function measure() {
  await waitFor(() => expect(watchedCards()).toHaveLength(1));
  await act(async () => {
    for (const { callback, target } of watchedCards()) callback([{ target } as ResizeObserverEntry], {} as ResizeObserver);
  });
}

const noop = () => undefined;
const ref = <T,>(current: T) => ({ current });
const flowRef = ref<ReactFlowInstance<CreationFlowNode> | null>(null);
/** What each render of the canvas had: its cards, and whether the flow was told there is a stored camera. */
const renders: Array<{ cards: number; cameraStored: boolean }> = [];
const nodeTypes = { creation: () => <div>card</div> };
const framedBoard = { edges: [] };
const sessionState = { setTimelineOnScreen: noop, setSessionMode_: noop, setPersistedObjectIds: noop };
const controls = { setRole: noop };
const runtime = { liveMembers: [], presenceSelfId: null };

let store: ReturnType<typeof openTestStore>;
let ctx: BoardWriteContext;
let boardId: string;
let refs: Record<string, unknown>;

function Opener() {
  useBoardOpen();
  return null;
}

/** The canvas's state as `CanvasBoardProvider` owns it, for what the open writes and the flow reads. */
function Canvas() {
  const [nodes, setNodes] = useState<CreationFlowNode[]>([]);
  const [cameraStored, setCameraStored] = useState(false);
  const [session] = useState({ sessionId: boardId, persistence: 'server' as const, canEdit: true });
  const [onCanvasNodesChange] = useState(() => (changes: NodeChange<CreationFlowNode>[]) => setNodes((current) => applyNodeChanges(changes, current)));
  renders.push({ cards: nodes.length, cameraStored });
  const wrapped: ReactNode = <><Opener /><CanvasBoardFlow /></>;
  return (
    <CanvasTestValues
      board={{ nodes, setNodesOnScreen: setNodes, flowRef } as never}
      boardState={{ ...refs, cameraStored, setCameraStored } as never}
      session={session}
      sessionState={sessionState as never}
      controls={controls as never}
      runtime={runtime as never}
      actions={{
        interaction: { onCanvasNodesChange, onConnect: noop, connectionProps: {}, onNodeClick: noop, onSelectionChange: noop, clearSelection: noop, onViewportChange: noop, interactionProps: {} },
        view: { boardFlowNodes: nodes, framedBoard, canvasNodeTypes: nodeTypes, cleanLayout: noop },
      } as never}
    >{wrapped}</CanvasTestValues>
  );
}

const newBoard = (viewport?: typeof CAMERA) => createBoard(ctx, {
  boardId, destination: ACCOUNT, header: { title: 'Board', ...(viewport ? { viewport } : {}) }, board: boardOf([sticky(uuid(), CARD_X)]),
});
const camera = () => flowRef.current!.getViewport();
/** The server's answer about this person on the board, their camera in it. */
const answerDetail = (personalViewport: typeof CAMERA) =>
  (h.onDetail as Detail)({ session: { canvasRevision: 1 }, members: [], currentUserId: 'u1', role: 'owner', personalViewport }, new Set());
/** The first open of a board this device never held: the server answers with `personalViewport`, then the board is seeded. */
function seedFromServer(personalViewport: typeof CAMERA) {
  h.reconcile = async () => {
    answerDetail(personalViewport);
    await newBoard();
    return { kind: 'seeded', replica: await readBoard(store, boardId), rejected: [] };
  };
}
/** A board this device holds and the server has accepted, so its open asks the server too. `answered` turns true once it did. */
async function heldBoard(viewport: typeof CAMERA, personalViewport: typeof CAMERA) {
  h.destination = ACCOUNT;
  await newBoard(viewport);
  await store.transact((tx) => tx.putMapping({ destination: ACCOUNT, entityType: CANVAS_BOARD, clientEntityId: boardId, serverId: boardId, serverVersion: 1 }));
  const asked = { answered: false };
  h.reconcile = async () => { answerDetail(personalViewport); asked.answered = true; return { kind: 'current' }; };
  return asked;
}
/** The board was fitted: its one card is in the centre of the pane. */
async function expectFitted() {
  await waitFor(() => expect(camera().x).not.toBe(0));
  const { x, y, zoom } = camera();
  expect((CARD_X + CARD.width / 2) * zoom + x).toBeCloseTo(PANE.width / 2, 0);
  expect((CARD.height / 2) * zoom + y).toBeCloseTo(PANE.height / 2, 0);
}
/** The flow is up, the board's card is on it and measured, and any fit that was waiting has had its turn. */
async function openAndMeasure() {
  render(<Canvas />);
  await waitFor(() => expect(flowRef.current).not.toBeNull());
  await measure();
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ManualResizeObserver);
  vi.stubGlobal('DOMMatrixReadOnly', class { m22 = 1; });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return (isCard(this) ? CARD : PANE).width; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return (isCard(this) ? CARD : PANE).height; });
  store = openTestStore(indexedDB, `stored-camera-${uuid()}`);
  ctx = testContext(store);
  boardId = uuid();
  h.runtime = { store, ctx, blobs: {}, transport: {} };
  h.reconcile = async () => ({ kind: 'offline' });
  h.destination = { kind: 'unbound' };
  flowRef.current = null;
  renders.length = 0;
  refs = {
    t: (key: string) => key, setTitle: noop, setBranchParentId: noop, settleLoadedPhase: noop, commitRevision: noop,
    currentGraphRef: ref(''), hydratedRef: ref(false), lastSavedGraphRef: ref(''), pendingViewportRef: ref(null), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
    minimapOpen: false, setMinimapOpen: noop, drawingMode: false, surfaceDef: { showsBoard: true },
  };
});
afterEach(() => {
  cleanup();
  store.close();
  observers.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the camera a board opens with', () => {
  it('regression: the one stored on this device is still on screen once the cards are measured', async () => {
    await newBoard(CAMERA);
    await openAndMeasure();
    expect(camera()).toEqual(CAMERA);
    // No render showed the cards to a flow that would still fit them.
    expect(renders.filter(({ cards, cameraStored }) => cards > 0 && !cameraStored)).toEqual([]);
  });

  it('regression: the one the server keeps for this person is, on a device that never held the board', async () => {
    seedFromServer(CAMERA);
    await openAndMeasure();
    expect(camera()).toEqual(CAMERA);
    expect(renders.filter(({ cards, cameraStored }) => cards > 0 && !cameraStored)).toEqual([]);
  });

  it('with none stored, the board is fitted: its card is centred in the pane', async () => {
    await newBoard();
    await openAndMeasure();
    await expectFitted();
  });

  it('regression: the default the server answers when nobody set a camera is none, so a new device fits the board', async () => {
    seedFromServer(DEFAULT_BOARD_CAMERA);
    await openAndMeasure();
    await expectFitted();
  });

  it('regression: a default stored on this device does not keep out the camera the server has', async () => {
    const asked = await heldBoard(DEFAULT_BOARD_CAMERA, CAMERA);
    await openAndMeasure();
    await waitFor(() => expect(asked.answered).toBe(true));
    await waitFor(() => expect(camera()).toEqual(CAMERA));
  });

  it('regression: a default on this device and on the server is no camera, and the board is fitted', async () => {
    const asked = await heldBoard(DEFAULT_BOARD_CAMERA, DEFAULT_BOARD_CAMERA);
    await openAndMeasure();
    await waitFor(() => expect(asked.answered).toBe(true));
    await expectFitted();
  });
});
