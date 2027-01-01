// @vitest-environment jsdom
/**
 * The camera a board opens with in the World: the one this device kept, else the one the server kept for this person, else none,
 * and then the World frames the ground itself. The real open (`useBoardOpen`) over a real store, with the World's camera faked.
 */
import { useEffect, useState } from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorldCamera } from '@builderforce/knowledge-graph-view';
import type { CreationFlowNode } from '../CreationNode';

type Detail = (detail: unknown, objectIds: Set<string>) => void;
const h = vi.hoisted(() => ({ runtime: undefined as unknown, onDetail: undefined as unknown, reconcile: undefined as unknown, destination: undefined as unknown }));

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
import type { BoardCamera } from '../boardCamera';
import { useBoardOpen } from '../hooks/useBoardOpen';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useWorldCamera } from './useWorldCamera';

const PANE = { width: 1200, height: 800 };
const CAMERA = { x: -900, y: -700, zoom: 1.5 };

const noop = () => undefined;
const ref = <T,>(current: T) => ({ current });
const sessionState = { setTimelineOnScreen: noop, setSessionMode_: noop, setPersistedObjectIds: noop };
const controls = { setRole: noop };

let store: ReturnType<typeof openTestStore>;
let ctx: BoardWriteContext;
let boardId: string;
let refs: Record<string, unknown>;
let worldCameraRef: { current: BoardCamera | null };
let flowWrapRef: { current: HTMLElement | null };
let world: WorldCamera;
/** What the World's ground last had on show. */
let onShow = 0;

/** The open, and the World's ground: it takes the camera as `BoardAgentWorld` hands it over. */
function Opener({ nodes }: { nodes: CreationFlowNode[] }) {
  useBoardOpen();
  const onCamera = useWorldCamera(nodes);
  useEffect(() => onCamera(world), [onCamera]);
  useEffect(() => { onShow = nodes.length; }, [nodes]);
  return null;
}

/** The canvas's state as `CanvasBoardProvider` owns it, for what the open writes and the World reads. */
function Canvas({ phone }: { phone: boolean }) {
  const [nodes, setNodes] = useState<CreationFlowNode[]>([]);
  const [cameraStored, setCameraStored] = useState(false);
  const [session] = useState({ sessionId: boardId, persistence: 'server' as const, canEdit: true });
  return (
    <CanvasTestValues
      board={{ nodes, setNodesOnScreen: setNodes, worldCameraRef, flowWrapRef } as never}
      boardState={{ ...refs, cameraStored, setCameraStored, phoneViewport: phone } as never}
      session={session}
      sessionState={sessionState as never}
      controls={controls as never}
    ><Opener nodes={nodes} /></CanvasTestValues>
  );
}

const newBoard = (viewport?: typeof CAMERA) => createBoard(ctx, {
  boardId, destination: ACCOUNT, header: { title: 'Board', ...(viewport ? { viewport } : {}) }, board: boardOf([sticky(uuid(), 1000)]), // in view of CAMERA: a view that shows nothing is not kept (groundOnShow)
});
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
async function openBoard({ phone = false } = {}) {
  render(<Canvas phone={phone} />);
  await waitFor(() => expect(onShow).toBe(1));
}
/** The World looks where the stored camera looked. */
async function expectStored() {
  await waitFor(() => expect(world.look).toHaveBeenCalledTimes(1));
  const shown = worldCameraRef.current!.viewport()!;
  expect(shown.x).toBeCloseTo(CAMERA.x, 0);
  expect(shown.y).toBeCloseTo(CAMERA.y, 0);
  expect(shown.zoom).toBeCloseTo(CAMERA.zoom);
}
/** Nobody left a camera: the World is told nothing, so its own opening frames the ground. */
function expectOwnOpening() {
  expect(world.look).not.toHaveBeenCalled();
  expect(world.focus).not.toHaveBeenCalled();
  expect((refs.pendingViewportRef as { current: unknown }).current).toBeNull();
}

beforeEach(() => {
  store = openTestStore(indexedDB, `stored-camera-${uuid()}`);
  ctx = testContext(store);
  boardId = uuid();
  h.runtime = { store, ctx, blobs: {}, transport: {} };
  h.reconcile = async () => ({ kind: 'offline' });
  h.destination = { kind: 'unbound' };
  onShow = 0;
  let view = { x: 0, z: 0, width: 20 };
  world = { groundAt: () => null, focus: vi.fn(), view: () => view, look: vi.fn((next: typeof view) => { view = next; }), zoom: noop, fromAbove: noop };
  worldCameraRef = ref(null);
  const pane = document.createElement('div');
  Object.defineProperties(pane, { clientWidth: { value: PANE.width }, clientHeight: { value: PANE.height } });
  flowWrapRef = ref(pane);
  refs = {
    t: (key: string) => key, setTitle: noop, setBranchParentId: noop, settleLoadedPhase: noop, commitRevision: noop,
    currentGraphRef: ref(''), hydratedRef: ref(false), lastSavedGraphRef: ref(''), sessionOpenCorrelationRef: ref('c'), viewportRef: ref(null),
    pendingViewportRef: ref(null), pendingFocusRef: ref(null),
  };
});
afterEach(() => { cleanup(); store.close(); });

describe('the camera a board opens with in the World', () => {
  it('regression: the one stored on this device', async () => {
    await newBoard(CAMERA);
    await openBoard();
    await expectStored();
  });

  it('regression: the one the server keeps for this person, on a device that never held the board', async () => {
    seedFromServer(CAMERA);
    await openBoard();
    await expectStored();
  });

  it('with none stored, the World opens by itself', async () => {
    await newBoard();
    await openBoard();
    expectOwnOpening();
  });

  it('regression: the default the server answers when nobody set a camera is none', async () => {
    seedFromServer(DEFAULT_BOARD_CAMERA);
    await openBoard();
    expectOwnOpening();
  });

  it('regression: a default stored on this device does not keep out the camera the server has', async () => {
    const asked = await heldBoard(DEFAULT_BOARD_CAMERA, CAMERA);
    await openBoard();
    await waitFor(() => expect(asked.answered).toBe(true));
    await expectStored();
  });

  it('regression: a default on this device and on the server is no camera', async () => {
    const asked = await heldBoard(DEFAULT_BOARD_CAMERA, DEFAULT_BOARD_CAMERA);
    await openBoard();
    await waitFor(() => expect(asked.answered).toBe(true));
    expectOwnOpening();
  });

  it('on a phone a stored camera frames the objects instead: it was left in another screen\'s px', async () => {
    await newBoard(CAMERA);
    await openBoard({ phone: true });
    await waitFor(() => expect(world.focus).toHaveBeenCalledTimes(1));
    expect(world.look).not.toHaveBeenCalled();
  });
});
