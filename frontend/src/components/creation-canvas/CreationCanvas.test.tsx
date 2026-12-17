import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPhoneViewport } from '@/test/phoneViewport';
import { CREATION_CANVAS_TOUR, CreationCanvas } from './CreationCanvas';
import { scoreAgentTestResponse } from './canvasAgentTest';
import { persistCanonicalProjectPrd, projectEvermindNodePatch } from './canvasProjectSync';
// The five pure rules that used to be asserted HERE — auto-apply, connected actions,
// the object lock, Brain association and the duplicate-vs-update target — moved to
// `domains/canvas/domain/*.test.ts` with their coverage widened. Each one cost a full
// canvas mount in jsdom (~8 s of a 692 s file) to assert something with no DOM in it.
// What remains in this file is what genuinely needs the component rendered.
import { writeSectionTourHistory } from '@/lib/onboarding/browserSectionTourHistory';
import { CreationNode } from './CreationNode';
import { BrainDock } from './BrainDock';
import { specsApi } from '@/lib/builderforceApi';
import type { CreationFlowNode } from './CreationNode';
import type { ProjectEvermindContributions, ProjectEvermindHead } from '@/lib/projectEvermindApi';
import { createLocalCreationSession } from '@/lib/pendingWork';
import { buildBrowserCreativeArtifact } from '@/lib/creationDeliverables';
import { AUTHORED_EVALUATION, answerCanvasTurns, canvasTurnRunner, chooseWhereModelsRun, holdCanvasTurns } from '@/test/canvasTurnRunnerMock';
import { canvasPhaseStorageKey } from '@/lib/canvasPhases';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

// The agent model picker lists the real catalog; a guest canvas has none, so offer one model.
vi.mock('@/lib/useLlmModels', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/useLlmModels')>();
  const models = ['Evermind'];
  return { ...actual, useLlmModels: () => ({ ...actual.useLlmModels(), models }) };
});

vi.mock('@/components/ConfirmProvider', () =>({ useConfirm: () => vi.fn(async () => true) }));

// The model call is the ONE thing replaced in a Brain turn here — see `canvasTurnRunnerMock`.
// Every turn stays in flight unless a test answers it, so nothing leaves jsdom.
vi.mock('@/lib/creationCanvasAi', async (importOriginal) => (await import('@/test/canvasTurnRunnerMock')).canvasTurnRunnerModule(
  await importOriginal<typeof import('@/lib/creationCanvasAi')>(),
));

/**
 * This whole file is written against an ANONYMOUS canvas — every account-gate
 * dialog it asserts on ("Create an account to build/compare/stand up…", "Save
 * this workflow" instead of a fabricated local run) only opens when there is no
 * workspace behind the board. `CreationCanvas` used to answer that off its own
 * `useState`/`getStoredTenantToken()` pair, which the global `@/lib/AuthContext`
 * mock in `src/test/setup.ts` (`hasTenant: true`, for the many RBAC-gated
 * components that need a signed-in default) never touched. Now that it reads
 * `useViewerSession().hasTenant`, that global mock reaches it too — and every
 * gate in this file would silently stop opening. Override it back to anonymous
 * here, the same way `useSampleWorkspace.test.tsx` does.
 */
// AN ANONYMOUS VIEWER, deliberately: these tests assert the ACCOUNT GATES, and a gate
// that never opens proves nothing. The global mock in `src/test/setup.ts` hands every
// suite a signed-in owner (RBAC tests need one), and `useViewerSession` reads it — so
// the board would believe it has a workspace and skip every gate below.
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ ready: true, hasTenant: false, tenantId: null }) }));

/** Stable across renders so a test can assert what the board actually TOLD the user —
 *  a fresh set of spies per `useToast()` call could only ever assert "nothing". */
const toasts = vi.hoisted(() => ({ show: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => toasts }));

/** Delegates to the real canvas section (the part of the ONE shared report that reads the
 *  board) unless a test asks it to fail, so the success path keeps exercising the genuine builder. */
const capture = vi.hoisted(() => ({ failWith: null as string | null }));
vi.mock('@/lib/canvasDiagnosticsSection', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/canvasDiagnosticsSection')>();
  return {
    ...actual,
    canvasDiagnosticsSection: (...args: Parameters<typeof actual.canvasDiagnosticsSection>) => {
      if (capture.failWith) throw new Error(capture.failWith);
      return actual.canvasDiagnosticsSection(...args);
    },
  };
});

/**
 * What React Flow's store would hold about each node.
 *
 * An object reads its authored size off that store (`useAuthoredNodeSize`), so
 * the mock has to be a store and not an empty stub — otherwise every card
 * renders sizeless. The board fills this from the nodes it is handed; a test
 * that renders one object on its own registers it here itself.
 */
const nodeLookup = vi.hoisted(() => new Map<string, { width?: number; height?: number; style?: { width?: number; height?: number } }>());

vi.mock('@xyflow/react', async () => {
  const React = await import('react');
  const inert = () => null;
  return {
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
    ReactFlow: ({ nodes, edges = [], nodeTypes, onNodeClick, children }: { nodes: Array<{ id: string; type?: string; data: unknown; style?: { width?: number; height?: number } }>; edges?: Array<{ id: string; source: string; target: string }>; nodeTypes: Record<string, React.ComponentType<Record<string, unknown>>>; onNodeClick?: (event: unknown, node: unknown) => void; children?: React.ReactNode }) => React.createElement('div', { 'data-testid': 'flow', 'data-edge-pairs': edges.map((edge) => `${edge.source}:${edge.target}`).join(','), 'data-edge-ids': edges.map((edge) => edge.id).join(',') }, children, nodes.map((node) => {
      nodeLookup.set(node.id, node);
      const Component = nodeTypes[node.type || 'creation'];
      return Component ? React.createElement('div', { key: node.id, onClick: (event: React.MouseEvent<HTMLDivElement>) => onNodeClick?.(event, node) }, React.createElement(Component, { id: node.id, data: node.data, selected: false, width: node.style?.width, height: node.style?.height })) : null;
    })),
    useNodesState: (initial: unknown[]) => { const [nodes, setNodes] = React.useState(initial); return [nodes, setNodes, inert] as const; },
    useStore: (selector: (state: { nodeLookup: typeof nodeLookup }) => unknown) => selector({ nodeLookup }),
    useEdgesState: (initial: unknown[]) => { const [edges, setEdges] = React.useState(initial); return [edges, setEdges, inert] as const; },
    addEdge: (edge: unknown, edges: unknown[]) => [...edges, edge],
    Background: inert,
    // The board now draws remote cursors inside the viewport (`RemoteCursors`),
    // so the mock has to offer the portal — rendering children in place is all a
    // board test needs from it, and omitting it would crash any test that gives
    // the canvas a collaborator with a live pointer.
    ViewportPortal: ({ children }: { children?: React.ReactNode }) => React.createElement('div', { 'data-testid': 'viewport-portal' }, children),
    Controls: ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children),
    ControlButton: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => React.createElement('button', props, children),
    MiniMap: inert, Handle: inert, useNodeId: () => 'node', NodeResizer: inert,
    BackgroundVariant: { Dots: 'dots' }, MarkerType: { ArrowClosed: 'arrowclosed' }, Position: { Left: 'left', Right: 'right' },
    ConnectionMode: { Strict: 'strict', Loose: 'loose' },
  };
});

/**
 * jsdom has no WebGL, so the real room falls through to a Three.js diorama that
 * never settles. The 3D hand-off tests still need the session to mount, so this
 * stub keeps `renderSession` — the real `Canvas3DView` — and skips the room.
 */
vi.mock('./CanvasRoomSurface', async () => {
  const React = await import('react');
  return {
    CanvasRoomSurface: ({
      renderSession,
    }: {
      renderSession: (props: { onMinimize: () => void; exitLabel: string }) => React.ReactNode;
    }) => {
      const [open, setOpen] = React.useState(false);
      return React.createElement(
        'div',
        { 'data-testid': 'canvas-room-surface', 'data-session': open ? 'open' : 'placed' },
        open
          ? React.createElement(
              'div',
              { 'data-testid': 'room-session-frame' },
              renderSession({ onMinimize: () => setOpen(false), exitLabel: 'Back to the room' }),
            )
          : React.createElement('button', { type: 'button', onClick: () => setOpen(true) }, 'Open the session'),
      );
    },
  };
});

/**
 * THIS FILE IS PRICED ABOVE THE PROJECT CEILING, AND SAYS SO.
 *
 * A 15s cap used to live here as a mitigation for the render loop in the next-intl
 * mock; once that was fixed it became the only thing cutting off the heaviest
 * mounts, so it was removed and this file inherited the project's 60s. Measured
 * 2026-08-20: **86 tests, 692 s** — roughly 8 s each, with the 3D and dock mounts
 * landing in the 60-70 s band. So the ceiling is crossed by a handful of tests,
 * and WHICH ones depends on machine load, which is the whole reason this file has
 * been failing a different case on every run and reading as flaky.
 *
 * The project config already makes the argument for why a longer ceiling is safe,
 * and it holds here without modification: *"Neither ceiling can make a wrong
 * assertion pass — `waitFor` POLLS, and a test that finishes early never spends
 * its budget."* A genuine hang does not time out at all (see
 * `test/realCatalogTranslations.ts` — an unbounded effect loop never yields to the
 * event loop, so no timeout fires), which means this number cannot hide the
 * failure mode people reach for a timeout to catch.
 *
 * It is a SYMPTOM fix and is recorded as one. The cause is that mounting
 * `CreationCanvas.tsx` costs ~8 s, and the cure for that is the §3.4 carve
 * currently moving logic out of it into `domains/canvas/` — five pure rules left
 * this file in the pass that raised this number, and each one had been paying a
 * full canvas mount to assert something with no DOM in it.
 */
/**
 * Open the ••• sheet.
 *
 * The view commands — zoom, fit, arrange, mini map, outline, and whatever the 3D scene
 * contributes — are a section IN HERE now rather than a group on the bar. They move the
 * viewport; they do not advance the work, so none of the arc's five stages can honestly
 * caption them, and a second floating pill in the corner is what deleting the left-hand
 * rail fixed. Every test that used to reach for them on the bar opens the sheet first.
 */
const openBoardMenu = () => {
  // ENSURE OPEN, not toggle. The trigger is one button with two meanings, so a test that
  // reaches into the sheet twice closed it the second time and then asserted against a
  // sheet that was not on screen. It reports its own state, so ask before pressing.
  const trigger = screen.getByRole('button', { name: 'More session actions' });
  if (trigger.getAttribute('aria-expanded') !== 'true') fireEvent.click(trigger);
};


/**
 * The Brain header keeps Context, Copy diagnostics and Close; every display and placement
 * setting is a named row in its "More Brain options" menu. Opens that menu and returns the
 * row. The FIRST menu trigger is the docked panel's — the Brain Object's own header, when
 * one is on the board, comes later in document order.
 */
function brainMenuItem(name: string): HTMLElement {
  fireEvent.click(screen.getAllByRole('button', { name: 'More Brain options' })[0]!);
  return screen.queryByRole('menuitem', { name }) ?? screen.getByRole('menuitemcheckbox', { name });
}

describe('CreationCanvas', { timeout: 120_000 }, () => {
  it('scores explicit agent-test criteria and preserves unscored review runs', () => {
    expect(scoreAgentTestResponse('I understand the duplicate charge. Please share your order number; I will investigate before discussing a refund.', 'duplicate charge, order number, investigate')).toMatchObject({ passed: true, missing: [] });
    expect(scoreAgentTestResponse('A refund is guaranteed.', 'ask for order number, explain investigation')).toMatchObject({ passed: false, matched: [] });
    expect(scoreAgentTestResponse('Happy to help.', '')).toEqual({ passed: null, matched: [], missing: [] });
  });
  it('keeps the mini map action visible while the mini map is opened, closed, and reopened', () => {
    render(<CreationCanvas sessionId="minimap-controls-test" persistence="local" />);

    // The flat-board rail stood down into the one command bar, and then out of the bar
    // into its ••• sheet — this is that button's new home, not the React-Flow-native
    // rail's own copy (hidden on the flat board via `hideOnFlatBoard`).
    openBoardMenu();
    expect(screen.getByRole('button', { name: 'Arrange canvas objects' })).toBeInTheDocument();
    // The toggle lives in the command bar and reports its state IN its own
    // name — "Hide mini map" while open, "Show mini map" once closed — not a
    // static "Toggle" label with `aria-pressed` doing all the work.
    const minimapAction = screen.getByRole('button', { name: 'Hide mini map' });
    expect(minimapAction).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Close mini map' }));
    expect(minimapAction).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(minimapAction);
    expect(minimapAction).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Close mini map' })).toBeInTheDocument();
  });

  /**
   * Regression for a claim-blocking bug: the centre `+` on a node used to build the new
   * connection's id by concatenating the two node ids (`${fromNodeId}-${node.id}`) instead
   * of minting one. That string fails the server's UUID check on claim (`Invalid connection
   * id: …`), so every session built via "insert, connected" — the picker's whole reason to
   * take a `fromNodeId` — could be drafted but never claimed.
   */
  it('gives an inserted, connected object its own UUID connection id', () => {
    render(<CreationCanvas sessionId="insert-connected-id-test" persistence="local" />);

    const edgeIdsBefore = screen.getByTestId('flow').getAttribute('data-edge-ids')?.split(',').filter(Boolean) ?? [];

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));
    const sourceId = screen.getByTestId('canvas-node-task').getAttribute('data-node-id');
    expect(sourceId).toBeTruthy();

    fireEvent.click(screen.getByTestId(`canvas-node-insert-${sourceId}`));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));

    const edgeIdsAfter = screen.getByTestId('flow').getAttribute('data-edge-ids')?.split(',').filter(Boolean) ?? [];
    const newEdgeId = edgeIdsAfter.find((id) => !edgeIdsBefore.includes(id));
    expect(edgeIdsAfter).toHaveLength(edgeIdsBefore.length + 1);
    expect(newEdgeId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(newEdgeId).not.toContain(sourceId);
  });

  it('publishes the docked Brain footprint on whichever edge it claims', () => {
    // The command rail, the mini map, the 3D scene AND every floating chrome card are
    // pinned to an edge and step aside from these two numbers. A dock that claims an edge
    // without publishing it is painted straight over the only canvas controls there are,
    // which is exactly how the rail disappeared under a left dock.
    //
    // They are published on the SHELL, not on the board. That moved when the chrome band
    // became four floating cards: the cards are siblings of the board, so a reservation
    // only the board could see would have left the session pill and the command bar as
    // the two things that DO sit under the dock. Custom properties inherit, so the board
    // still reads them from here.
    const { container } = render(<CreationCanvas sessionId="brain-dock-footprint-test" persistence="local" />);
    const board = () => container.querySelector<HTMLElement>('[data-brain-side]')!;
    const shell = () => container.querySelector<HTMLElement>('[data-fullscreen]')!;

    // regression: the Brain docks LEFT by default (the one workspace shell reads Brain left,
    // stage right); the person's own choice of the other edge still holds.
    expect(board()).toHaveAttribute('data-brain-side', 'left');
    expect(board()).toHaveAttribute('data-brain-open', 'true');
    expect(shell().style.getPropertyValue('--brain-dock-left')).toBe('330px');
    expect(shell().style.getPropertyValue('--brain-dock-right')).toBe('0px');

    fireEvent.click(brainMenuItem('Dock Brain to the right'));
    expect(board()).toHaveAttribute('data-brain-side', 'right');
    expect(shell().style.getPropertyValue('--brain-dock-right')).toBe('330px');
    expect(shell().style.getPropertyValue('--brain-dock-left')).toBe('0px');

    // A closed Brain claims nothing, so the board takes its full width back.
    fireEvent.click(screen.getByRole('button', { name: 'Close Brain chat' }));
    expect(board()).toHaveAttribute('data-brain-side', 'none');
    expect(board()).toHaveAttribute('data-brain-open', 'false');
    expect(shell().style.getPropertyValue('--brain-dock-left')).toBe('0px');
  });

  /**
   * The scene arrives ASYNCHRONOUSLY. `Canvas3DView` is a `next/dynamic` import
   * with `ssr: false`, so the click flips the mode synchronously and the module
   * lands a microtask later — a `getByTestId` on the next line asks before the
   * chunk exists. `findBy*` is the query that waits, and it is also the honest
   * one: this is what a real user's first entry into 3D does.
   */
  /**
   * The buttons carrying a given accessible name — for the assertions that COUNT
   * controls rather than ask whether a user could find one.
   *
   * The 3D test below pins eighteen such facts ("the rail and the phone stack each
   * offer Zoom in", "the depth toggle is gone once you leave"). Written as
   * `screen.getAllByRole('button', { name })` it spent **46s of the 60s ceiling** on
   * an idle machine and failed the moment anything else ran beside it. Measured, the
   * cost is not the name matching — dropping the name filter only took it to 41s —
   * it is that every role scan re-runs Testing Library's accessibility-visibility
   * check over a document holding the whole canvas palette. One `querySelectorAll`
   * plus a plain name filter is **9s**, and every count these tests pin is unchanged.
   *
   * The trade, stated rather than hidden: this matches literal `<button>` elements,
   * so it would not notice one of them being hidden from the accessibility tree.
   * That is the right tool for "how many of these exist" and the WRONG one for "can
   * a user reach this" — the other 82 tests in this file keep `getByRole` for that.
   */
  const namedButtons = (name: string) => [...document.querySelectorAll('button')]
    .filter((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === name);

  /**
   * THERE IS ONLY THE WORLD: every surface (Board, Chat, Ideas, App…) is a place in it, opened from its Places list — there
   * is no surface switcher. From the flat board its row hands the World back first; an open object panel is closed first
   * (the list sits where the panel is); a folded drawer is opened. The row is the LAST button of that name (a place group
   * may share it).
   */
  const openPlace = async (name: string) => {
    const toWorld = screen.queryByTestId('surface-tools-world');
    if (toWorld) fireEvent.click(toWorld);
    await screen.findByTestId('agent-world-drawer');
    const close = screen.queryByTestId('agent-world-object-close');
    if (close) fireEvent.click(close);
    const chevron = screen.queryByTestId('agent-world-chevron');
    if (chevron) fireEvent.click(chevron);
    fireEvent.click(await screen.findByTestId('agent-world-tab-places'));
    fireEvent.click(within(screen.getByTestId('agent-world-drawer')).getAllByRole('button', { name }).at(-1)!);
  };

  /**
   * The depth projection is the SESSION, placed in the room: the rail opens the room,
   * and pressing the session in it opens the projection at full size. jsdom has no
   * WebGL, so the room renders its legible fallback — which still offers the session,
   * because the projection is DOM and not WebGL.
   */
  const enterThreeD = async () => {
    fireEvent.click(screen.getByTestId('surface-tools-world'));
    fireEvent.click(await screen.findByTestId('agent-world-tab-places'));
    fireEvent.click(screen.getByTestId('agent-world-place-room'));
    const room = await screen.findByTestId('canvas-room-surface');
    fireEvent.click(within(room).getByRole('button', { name: 'Open the session' }));
    return screen.findByTestId('canvas-3d-view');
  };

  it('opens the 3D view from the room, minimises it back, then hands the board back', async () => {
    render(<CreationCanvas sessionId="three-d-controls-test" persistence="local" />);

    // The flat board's row hands the World back; the room is a place in it (there is no surface switcher).
    expect(screen.queryByTestId('canvas-3d-view')).not.toBeInTheDocument();

    const scene = await enterThreeD();
    expect(scene).toBeInTheDocument();
    // The session wears ONE way back — an (X) that puts it back in the room, drawn ON
    // the space at the corner of its planes rather than on the frame's corner. The
    // board is the surface switcher's job, so the frame carries no second "close".
    const frame = screen.getByTestId('room-session-frame');
    expect(within(frame).getAllByRole('button', { name: 'Back to the room' })).toHaveLength(1);
    expect(within(scene).getByRole('button', { name: 'Back to the room' })).toHaveAttribute('data-anchored', 'true');
    expect(within(frame).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    // The mini map is a map of the flat board, so it — and its button — stand
    // down in 3D. The toggle lives in the board sheet now and reports its
    // state IN its own name ("Hide"/"Show"), not a static "Toggle" label.
    openBoardMenu();
    expect(namedButtons('Close mini map')).toHaveLength(0);
    expect(namedButtons('Hide mini map')).toHaveLength(0);
    expect(namedButtons('Show mini map')).toHaveLength(0);
    openBoardMenu();
    // The command bar owns every 3D command, so the scene carries no toolbar at all —
    // no depth control, no zoom; its only chrome is the (X) back to the room. A
    // second header stacked over the board is what this replaced.
    expect(within(scene).queryByRole('button', { name: /3D/ })).not.toBeInTheDocument();
    expect(within(scene).queryByRole('combobox')).not.toBeInTheDocument();
    expect(within(scene).queryAllByRole('button', { name: 'Zoom in' })).toHaveLength(0);

    // The scene's own commands ride the ONE board sheet — the corner rail that used to
    // carry a second copy of every one of them is gone, so each is offered exactly once.
    openBoardMenu();
    const controls = within(screen.getByRole('group', { name: 'Canvas view controls' }));
    for (const name of ['Zoom in', 'Zoom out', 'Reset view']) {
      expect(controls.getAllByRole('button', { name })).toHaveLength(1);
    }
    const depth = namedButtons('Stack layers by object group');
    expect(depth).toHaveLength(1);
    expect(depth[0]).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(depth[0]!);
    expect(namedButtons('Stack layers by object group')[0]).toHaveAttribute('aria-pressed', 'true');

    // Minimising puts the session back in the room — the room is still up, the
    // projection and its commands are not.
    fireEvent.click(screen.getByTestId('canvas-3d-exit'));
    expect(screen.queryByTestId('canvas-3d-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('canvas-room-surface')).toHaveAttribute('data-session', 'placed');

    // The Board is a place in the World: opening it hands the flat board back.
    await openPlace('Board');
    expect(screen.queryByTestId('canvas-room-surface')).not.toBeInTheDocument();
    // Leaving swaps the bar's contents back: the 3D commands go, the flat ones return.
    // The mini map was never toggled in this test, so it is still open — the
    // command bar's own control reports that as "Hide mini map".
    openBoardMenu();
    expect(namedButtons('Stack layers by object group')).toHaveLength(0);
    expect(namedButtons('Hide mini map')).toHaveLength(1);
  });

  it('selects the same object in 3D that the flat board would', async () => {
    render(<CreationCanvas sessionId="three-d-selection-test" persistence="local" />);

    const cards = (await enterThreeD()).querySelectorAll('[aria-pressed]');
    expect(cards.length).toBeGreaterThan(0);

    fireEvent.click(cards[0]!);
    expect(cards[0]).toHaveAttribute('aria-pressed', 'true');
  });

  /**
   * The x of `translate3d(x, y, z)`, which is where the space has put a card. A card
   * drawn with the board's own component is placed by its face wrapper, with the
   * handle button laid over it, so the position is read off whichever element holds it.
   */
  const cardX = (card: HTMLElement) => {
    const placed = card.closest<HTMLElement>('[data-testid="canvas-3d-face"]') ?? card;
    return Number(/translate3d\((-?[\d.]+)px/.exec(placed.style.transform)?.[1]);
  };

  it('moves an object across the space and leaves it where it was dropped', async () => {
    render(<CreationCanvas sessionId="three-d-move-test" persistence="local" />);
    const card = (await enterThreeD()).querySelector<HTMLElement>('[data-movable="true"]')!;
    const before = cardX(card);

    fireEvent.pointerDown(card, { clientX: 40, clientY: 40, button: 0 });
    fireEvent.pointerMove(window, { clientX: 190, clientY: 40 });
    fireEvent.pointerUp(window);

    // Dragging right carries the object right, and it stays there once dropped.
    expect(cardX(card)).toBeGreaterThan(before);
    const dropped = cardX(card);
    fireEvent.pointerMove(window, { clientX: 600, clientY: 600 });
    expect(cardX(card)).toBe(dropped);
  });

  it('lifts an object off its layer with shift, and settles it back on request', async () => {
    render(<CreationCanvas sessionId="three-d-depth-test" persistence="local" />);
    const card = (await enterThreeD()).querySelector<HTMLElement>('[data-movable="true"]')!;
    // Nothing is floating yet, so the sheet does not offer to tidy anything up.
    openBoardMenu();
    expect(screen.queryAllByRole('button', { name: 'Settle objects back onto their layers' })).toHaveLength(0);

    fireEvent.pointerDown(card, { clientX: 40, clientY: 200, button: 0, shiftKey: true });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 80 });
    fireEvent.pointerUp(window);

    const settle = screen.getAllByRole('button', { name: 'Settle objects back onto their layers' });
    expect(settle.length).toBeGreaterThan(0);
    fireEvent.click(settle[0]!);
    expect(screen.queryAllByRole('button', { name: 'Settle objects back onto their layers' })).toHaveLength(0);
  });

  it('puts the layer guides away without moving a single object', async () => {
    render(<CreationCanvas sessionId="three-d-guides-test" persistence="local" />);
    const scene = await enterThreeD();
    const card = scene.querySelector<HTMLElement>('[data-movable="true"]')!;
    const placed = cardX(card);
    expect(scene.textContent).toContain('Layer 1');

    // The guides are a reading aid over the space, so putting them away is a
    // question about the view and never about where anything sits — which is why they
    // are in the board sheet with zoom rather than under a stage on the bar.
    openBoardMenu();
    const guides = screen.getAllByRole('button', { name: 'Layer guides' });
    expect(guides.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true']);
    fireEvent.click(guides[0]!);

    expect(screen.getByTestId('canvas-3d-view').textContent).not.toContain('Layer 1');
    expect(screen.getAllByRole('button', { name: 'Layer guides' })
      .map((button) => button.getAttribute('aria-pressed'))).toEqual(['false']);
    expect(cardX(card)).toBe(placed);
  });

  beforeEach(() => {
    localStorage.clear();
    // The guided-tour offer fires on the FIRST visit to a section, and a guest
    // board's audience is the constant `guest` — so clearing storage above made
    // every render in this file open the welcome dialog over the canvas. Two
    // tests then measured the tour instead of the thing they name (a `dialog`
    // that should be gone after dismissing the account gate; the Brain mark
    // behind an overlay). Seeding a dismissed history is the returning-visitor
    // state 76 of these 78 tests already assume; the tour has its own tests.
    writeSectionTourHistory(CREATION_CANVAS_TOUR.sectionId, 'guest', { ...CREATION_CANVAS_TOUR, visits: 1, outcome: 'dismissed' });
    capture.failWith = null;
    for (const spy of Object.values(toasts)) spy.mockClear();
    holdCanvasTurns();
    chooseWhereModelsRun();
  });

  it('automatically executes the prompt carried from the homepage', async () => {
    answerCanvasTurns('Here is the launch roadmap outline.');
    const sessionId = createLocalCreationSession('Create a roadmap for the launch');

    render(<CreationCanvas sessionId={sessionId} persistence="local" />);

    await waitFor(() => expect(canvasTurnRunner).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'Create a roadmap for the launch' })));
    await waitFor(() => expect(screen.getAllByText('Here is the launch roadmap outline.').length).toBeGreaterThan(0));
  });

  it('holds the homepage prompt behind the first-run question and runs it once the person chooses', async () => {
    // Never chosen: the entry prompt (landing / Studio) is a turn like any other, and waits.
    localStorage.removeItem('bf_inference_mode_v1');
    answerCanvasTurns('Dear Ava, I am so proud of you.');
    const sessionId = createLocalCreationSession('Help me write a letter to my daughter');

    render(<CreationCanvas sessionId={sessionId} persistence="local" />);

    const ask = await waitFor(() => {
      const question = document.querySelector<HTMLElement>('.bf-imode-ask');
      expect(question).not.toBeNull();
      return question!;
    });
    expect(canvasTurnRunner).not.toHaveBeenCalled();
    const localOnly = Array.from(ask.querySelectorAll<HTMLButtonElement>('.bf-imode-ask__choice'))
      .find((choice) => !choice.classList.contains('is-recommended'))!;
    await act(async () => { fireEvent.click(localOnly); });

    await waitFor(() => expect(canvasTurnRunner).toHaveBeenCalledWith(expect.objectContaining({ prompt: 'Help me write a letter to my daughter' })));
    expect(canvasTurnRunner).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('bf_inference_mode_v1')).toBe('local-only');
    await waitFor(() => expect(screen.getAllByText('Dear Ava, I am so proud of you.').length).toBeGreaterThan(0));
    expect(document.querySelector('.bf-imode-ask')).toBeNull();
  });

  it('answers a no-model refusal with THE banner and its remedies; Switch to Hybrid re-sends the request', async () => {
    // A live guest allowance, so moving onto Hybrid needs no mint in this test.
    localStorage.setItem('bf_guest_token', 'guest-token');
    localStorage.setItem('bf_guest_token_exp', String(Date.now() + 3_600_000));
    canvasTurnRunner.mockReset();
    canvasTurnRunner.mockImplementationOnce(async () => { throw new Error('no_local_model'); });
    canvasTurnRunner.mockImplementation(async () => 'Dear Ava, I am so proud of you.');
    const sessionId = createLocalCreationSession('Help me write a letter to my daughter');

    render(<CreationCanvas sessionId={sessionId} persistence="local" />);

    // Wherever the conversation is read (the Brain Object, the dock), the same banner.
    const [switchToHybrid] = await screen.findAllByRole('button', { name: 'Switch to Hybrid' });
    expect(screen.getAllByRole('button', { name: 'Download a local model' }).length).toBeGreaterThan(0);
    expect(canvasTurnRunner).toHaveBeenCalledTimes(1);

    await act(async () => { fireEvent.click(switchToHybrid!); });

    await waitFor(() => expect(canvasTurnRunner).toHaveBeenCalledTimes(2));
    expect(canvasTurnRunner.mock.calls[1]![0]).toMatchObject({ prompt: 'Help me write a letter to my daughter' });
    expect(localStorage.getItem('bf_inference_mode_v1')).toBe('hybrid');
    await waitFor(() => expect(screen.queryAllByRole('button', { name: 'Switch to Hybrid' })).toHaveLength(0));
  });

  it('files undo and redo under Make', () => {
    render(<CreationCanvas sessionId="history-controls-test" persistence="local" />);
    // `History` was a caption naming the implementation. Taking a change back is how you
    // SHAPE what is on the board, which is what Make means.
    const group = screen.getByRole('group', { name: 'Make — shape what is on the board' });
    expect(group).toContainElement(screen.getByRole('button', { name: 'Undo canvas change' }));
    expect(group).toContainElement(screen.getByRole('button', { name: 'Redo canvas change' }));
  });

  it('keeps the canvas view controls reachable from the board sheet', () => {
    render(<CreationCanvas sessionId="mobile-canvas-actions-test" persistence="local" />);
    openBoardMenu();
    const controls = screen.getByRole('group', { name: 'Canvas view controls' });
    expect(controls).toContainElement(screen.getByRole('button', { name: 'Zoom in' }));
    expect(controls).toContainElement(screen.getByRole('button', { name: 'Zoom out' }));
    const fit = screen.getByRole('button', { name: 'Fit canvas to view' });
    expect(screen.getByTestId('stage-toolbar')).toContainElement(fit);
    expect(controls).toContainElement(screen.getByRole('button', { name: 'Arrange canvas objects' }));
  });

  /**
   * Replaces a prior test asserting the legacy palette aside defaulted open on wide
   * screens and remembered its open/closed state across a remount via
   * `localStorage`. The board's toggle now opens the SAME `CanvasObjectPicker` every
   * other door opens — a transient anchored popover, not a panel with a remembered
   * preference — so there is nothing left to persist; this asserts the toggle still
   * opens and closes it, on a phone width same as any other.
   */
  it('opens and closes the object picker from the board toggle on a phone width', () => {
    const desktopWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
    render(<CreationCanvas sessionId="mobile-palette-test" persistence="local" />);

    expect(screen.queryByTestId('canvas-object-picker')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    expect(screen.getByTestId('canvas-object-picker')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    expect(screen.queryByTestId('canvas-object-picker')).not.toBeInTheDocument();

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: desktopWidth });
  });

  it('opens the outcome scorecard from the session bar and explains local baselines', () => {
    render(<CreationCanvas sessionId="outcome-metrics-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'View outcome metrics' }));
    expect(screen.getByRole('complementary', { name: 'Session outcome metrics' })).toBeInTheDocument();
    expect(screen.getByText('Idea → delivery')).toBeInTheDocument();
    expect(screen.getByText('Save to establish a baseline')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close outcome metrics' }));
    expect(screen.queryByRole('complementary', { name: 'Session outcome metrics' })).not.toBeInTheDocument();
  });

  it('persists an accepted PRD to its canonical project before materializing its canvas reference', async () => {
    const createSpec = vi.fn(async (body: Parameters<typeof specsApi.create>[0]) => ({
      id: '6f4b36f8-f8a0-49e8-aeed-faa42cacad11', projectId: body.projectId ?? null,
      goal: body.goal, prd: body.prd ?? null, status: body.status ?? 'draft', kind: body.kind,
    })) as typeof specsApi.create;
    const node = {
      id: 'prd-node', type: 'creation', position: { x: 500, y: 200 },
      data: { kind: 'prd', title: 'BuilderForce consolidated PRD', status: 'ready', markdown: '# Complete requirements', sourceProjectId: 42, canonicalPrdPending: true },
    } satisfies CreationFlowNode;

    const saved = await persistCanonicalProjectPrd(node, createSpec);

    expect(createSpec).toHaveBeenCalledWith({ projectId: 42, goal: 'BuilderForce consolidated PRD', prd: '# Complete requirements', status: 'ready', kind: 'feature' });
    expect(saved.data.resourceId).toBe('spec:6f4b36f8-f8a0-49e8-aeed-faa42cacad11');
    expect(saved.data.canonicalPrdPending).toBeUndefined();
  });

  it('fills the persisted project boundary with the visible project card', () => {
    // Rendered on its own, so there is no board to publish its authored box.
    nodeLookup.set('project-node', { width: 320, height: 220 });
    render(<CreationNode
      id="project-node"
      type="creation"
      data={{ kind: 'project', title: 'BuilderForce.AI' }}
      selected
      width={320}
      height={220}
      dragging={false}
      zIndex={0}
      selectable
      deletable
      draggable
      isConnectable
      positionAbsoluteX={0}
      positionAbsoluteY={0}
    />);

    expect(screen.getByRole('article')).toHaveStyle({ width: '320px', height: '220px' });
  });

  it('makes the agent lifecycle discoverable from the canvas cards', () => {
    const onOpenDetails = vi.fn();
    const props = {
      type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0, onOpenDetails,
    };
    const { rerender } = render(<CreationNode {...props} id="agent-card" data={{ kind: 'agent', title: 'Customer Support Agent' }} />);
    fireEvent.click(screen.getByRole('button', { name: '1 · Add knowledge' }));
    fireEvent.click(screen.getByRole('button', { name: '2 · Test agent' }));
    expect(onOpenDetails).toHaveBeenNthCalledWith(1, 'agent-card', 'knowledge');
    expect(onOpenDetails).toHaveBeenNthCalledWith(2, 'agent-card', 'test');

    rerender(<CreationNode {...props} id="evaluation-card" data={{ kind: 'evaluation', title: 'Agent Evaluation' }} />);
    fireEvent.click(screen.getByRole('button', { name: '3 · Review evaluation' }));
    expect(onOpenDetails).toHaveBeenLastCalledWith('evaluation-card', 'evaluation');

    rerender(<CreationNode {...props} id="release-card" data={{ kind: 'release', title: 'Agent Release' }} />);
    fireEvent.click(screen.getByRole('button', { name: '4 · Open delivery checklist' }));
    expect(onOpenDetails).toHaveBeenLastCalledWith('release-card', 'delivery');
  });

  it('gives built-in agents native execution actions instead of custom-agent preparation', () => {
    const onOpenBuiltinAgent = vi.fn();
    render(<CreationNode
      id="manager-card"
      type="creation"
      data={{ kind: 'agent', title: 'Manager', agentSeat: 'Manager', agentDomain: 'delivery' }}
      selected={false}
      dragging={false}
      zIndex={0}
      selectable
      deletable
      draggable
      isConnectable
      positionAbsoluteX={0}
      positionAbsoluteY={0}
      onOpenBuiltinAgent={onOpenBuiltinAgent}
    />);

    expect(screen.queryByRole('button', { name: '1 · Add knowledge' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '2 · Test agent' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Execute' }));
    fireEvent.click(screen.getByRole('button', { name: 'Diagnostics' }));
    expect(onOpenBuiltinAgent).toHaveBeenNthCalledWith(1, 'manager-card', 'execute');
    expect(onOpenBuiltinAgent).toHaveBeenNthCalledWith(2, 'manager-card', 'diagnostics');
  });

  it('opens other built-in agents in their native pages without inventing a diagnostics action', () => {
    const onOpenBuiltinAgent = vi.fn();
    render(<CreationNode
      id="cfo-card"
      type="creation"
      data={{ kind: 'agent', title: 'CFO', agentSeat: 'CFO', agentDomain: 'finance' }}
      selected={false}
      dragging={false}
      zIndex={0}
      selectable
      deletable
      draggable
      isConnectable
      positionAbsoluteX={0}
      positionAbsoluteY={0}
      onOpenBuiltinAgent={onOpenBuiltinAgent}
    />);

    fireEvent.click(screen.getByRole('button', { name: 'Execute' }));
    expect(screen.queryByRole('button', { name: 'Diagnostics' })).not.toBeInTheDocument();
    expect(onOpenBuiltinAgent).toHaveBeenCalledWith('cfo-card', 'execute');
  });

  it('updates the project widget rendering when its project view changes', () => {
    const props = {
      id: 'project-node', type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0,
    };
    const { rerender } = render(<CreationNode {...props} data={{ kind: 'project', title: 'BuilderForce.AI', status: 'active' }} />);
    expect(screen.getByText('Project context')).toBeInTheDocument();

    rerender(<CreationNode {...props} data={{ kind: 'project', title: 'BuilderForce.AI', projectLens: 'delivery', open: 12, blocked: 2 }} />);
    expect(screen.getByText('Open work')).toBeInTheDocument();
    expect(screen.getByText('Blocked')).toBeInTheDocument();

    rerender(<CreationNode {...props} data={{ kind: 'project', title: 'BuilderForce.AI', projectLens: 'metrics', velocity: 48 }} />);
    expect(screen.getByText('Maturity')).toBeInTheDocument();
    expect(screen.getByText('48 pts')).toBeInTheDocument();

    rerender(<CreationNode {...props} data={{ kind: 'project', title: 'BuilderForce.AI', projectLens: 'customer-feedback', feedback: ['Faster onboarding'] }} />);
    expect(screen.getByText('Customer feedback')).toBeInTheDocument();
    expect(screen.getByText('Faster onboarding')).toBeInTheDocument();
  });

  it('renders authored chart labels and values instead of an unlabeled placeholder mix', () => {
    render(<CreationNode
      id="status-chart" type="creation" selected={false} dragging={false} zIndex={0}
      selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0}
      data={{
        kind: 'chart', title: 'Task status distribution', chartType: 'doughnut', chartTitle: 'Current task status', xAxisLabel: 'Status', yAxisLabel: 'Task count',
        chartLabels: ['In Progress', 'Ready', 'Done', 'To Do', 'Backlog', 'Blocked', 'In Review', 'Review'],
        chartValues: [95, 42, 35, 18, 12, 12, 3, 2],
      }}
    />);

    // The flat legacy fields fold into TWO widgets — the ranked bars and the mix —
    // which is exactly what this card drew before the dashboard became a widget list.
    expect(screen.getAllByRole('img', { name: /In Progress: 95.*Review: 2/ })).toHaveLength(2);
    expect(screen.getByText('Current task status')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    // `yAxisLabel` names the folded series, and a single series names itself in the
    // widget's sub-caption — once per widget.
    expect(screen.getAllByText('Task count')).toHaveLength(2);
    expect(screen.getAllByText('In Review')).toHaveLength(2);
    // The invented "Reach 212K / CTR 3.6% / Conversion 2.1%" placeholders are gone.
    expect(screen.queryByText('Reach')).not.toBeInTheDocument();
  });

  it('shows an empty dashboard as empty instead of inventing placeholder KPIs', () => {
    render(<CreationNode
      id="blank-dashboard" type="creation" selected={false} dragging={false} zIndex={0}
      selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0}
      data={{ kind: 'dashboard', title: 'Performance dashboard' }}
    />);

    expect(screen.queryByText('212K')).not.toBeInTheDocument();
    expect(screen.queryByText('Reach')).not.toBeInTheDocument();
    expect(screen.getByText('This dashboard has no widgets yet.')).toBeInTheDocument();
  });

  it('visualizes single-project quality diagnostics and recommendations', () => {
    render(<CreationNode
      id="quality-node" type="creation" selected={false} dragging={false} zIndex={0}
      selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0}
      data={{
        kind: 'diagnostics', title: 'BuilderForce.AI quality', qualityScore: 72, qualityLabel: 'Needs attention',
        qualityHeadline: 'Two checks found release risk', diagnosticCount: 2, gapCount: 3,
        diagnostics: [
          { toolId: 'code-quality', name: 'Code quality', icon: '◆', score: 84, scoreLabel: 'Healthy', headline: 'Core checks pass', gapCount: 1, recommendations: [{ title: 'Raise branch coverage', detail: 'Cover the error paths.' }] },
          { toolId: 'delivery', name: 'Delivery readiness', icon: '△', score: 60, scoreLabel: 'At risk', headline: 'CI is unstable', gapCount: 2, recommendations: [{ title: 'Fix failing CI', detail: 'Resolve the release-blocking tests.' }] },
        ],
        recommendations: [{ title: 'Fix failing CI', detail: 'Resolve the release-blocking tests.', diagnostic: 'Delivery readiness' }],
      }}
    />);

    expect(screen.getByRole('region', { name: 'Project quality' })).toHaveTextContent('72/100');
    expect(screen.getByRole('region', { name: 'Diagnostics findings' })).toHaveTextContent('Delivery readiness');
    expect(screen.getByRole('region', { name: 'Diagnostic next steps' })).toHaveTextContent('Fix failing CI');
  });

  it('compares quality across projects and prioritizes recommendations', () => {
    render(<CreationNode
      id="comparison-node" type="creation" selected={false} dragging={false} zIndex={0}
      selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0}
      data={{ kind: 'projectComparison', title: 'Portfolio quality', fetchedAt: '2026-08-02T12:00:00.000Z', projects: [
        { name: 'Alpha', status: 'active', qualityScore: 88, qualityLabel: 'Healthy', diagnosticCount: 2, gapCount: 1, progress: 70, open: 4, blocked: 0, diagnostics: [{ toolId: 'quality', name: 'Code quality', score: 88, gapCount: 1 }], recommendations: [{ title: 'Add edge-case tests', detail: 'Close the remaining gap.', diagnostic: 'Code quality', score: 88 }] },
        { name: 'Beta', status: 'active', qualityScore: 52, qualityLabel: 'At risk', diagnosticCount: 2, gapCount: 4, progress: 30, open: 9, blocked: 3, diagnostics: [{ toolId: 'delivery', name: 'Delivery readiness', score: 52, gapCount: 4 }], recommendations: [{ title: 'Stabilize CI first', detail: 'The build blocks delivery.', diagnostic: 'Delivery readiness', score: 52 }] },
      ] }}
    />);

    expect(screen.getByRole('region', { name: 'Portfolio quality summary' })).toHaveTextContent('70/100');
    expect(screen.getByRole('region', { name: 'Prioritized recommendations' })).toHaveTextContent('Stabilize CI first');
    expect(screen.getByText('Lowest-scoring evidence first')).toBeInTheDocument();
  });

  it('visualizes every diagnostic with its result and next steps', () => {
    render(<CreationNode
      id="diagnostics-node"
      type="creation"
      data={{
        kind: 'diagnostics', title: 'Build diagnostics', summary: 'Build completed with issues',
        diagnostics: [
          { id: 'ts-1', severity: 'error', message: 'Type mismatch', detail: 'Expected string but received number', path: 'src/app.ts', line: 42, result: 'Failed', recommendation: 'Correct the value type.' },
          { id: 'lint-1', severity: 'warning', message: 'Unused import', result: 'Warning' },
          { id: 'test-1', severity: 'passed', message: 'Unit tests', result: 'Passed' },
        ],
        results: ['18 checks ran', '1 check failed'],
        nextSteps: ['Fix the failing type check', 'Run the suite again'],
      }}
      selected={false}
      dragging={false}
      zIndex={0}
      selectable
      deletable
      draggable
      isConnectable
      positionAbsoluteX={0}
      positionAbsoluteY={0}
    />);

    expect(screen.getByRole('region', { name: 'Diagnostics findings' })).toHaveTextContent('Type mismatch');
    expect(screen.getByRole('region', { name: 'Diagnostics findings' })).toHaveTextContent('Unused import');
    expect(screen.getByRole('region', { name: 'Diagnostics findings' })).toHaveTextContent('Unit tests');
    expect(screen.getByRole('region', { name: 'Diagnostic results' })).toHaveTextContent('Build completed with issues');
    expect(screen.getByRole('region', { name: 'Diagnostic results' })).toHaveTextContent('18 checks ran');
    expect(screen.getByRole('region', { name: 'Diagnostic next steps' })).toHaveTextContent('Fix the failing type check');
    expect(screen.getByRole('region', { name: 'Diagnostic next steps' })).toHaveTextContent('Correct the value type.');
  });

  it('applies the inspector project view selection to the canvas widget', () => {
    render(<CreationCanvas sessionId="project-view-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-project'));

    const projectView = screen.getByLabelText('Project view');
    fireEvent.change(projectView, { target: { value: 'metrics' } });
    expect(screen.getByText('Maturity')).toBeInTheDocument();

    fireEvent.change(projectView, { target: { value: 'delivery' } });
    expect(screen.getByText('Open work')).toBeInTheDocument();
    expect(screen.queryByText('Maturity')).not.toBeInTheDocument();
  });

  /**
   * The object's settings are never somewhere else. The panel that opens beside a card
   * WIDENS to hold the whole inspector and narrows back, and the inspector is inside it
   * both ways — there is no rail on the far side of the board to be sent to any more.
   */
  it('widens the anchored panel into the whole inspector and narrows it back', () => {
    render(<CreationCanvas sessionId="inspector-width-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-project'));

    // Adding an object from the picker opens the panel wide: it is a request to configure it.
    const panel = screen.getByRole('dialog', { name: /Everything/ });
    expect(within(panel).getByRole('complementary', { name: 'Details panel' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back to the short panel' }));
    expect(screen.queryByRole('complementary', { name: 'Details panel' })).toBeNull();
    expect(screen.getByRole('dialog', { name: /Settings/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));
    expect(screen.getByRole('complementary', { name: 'Details panel' })).toBeInTheDocument();
  });

  it('renders agent model, instructions, tools, and autonomy changes live', async () => {
    render(<CreationCanvas sessionId="agent-settings-test" persistence="local" />);
    // Selecting a card opens the panel anchored to it now; these fields are on the
    // WIDE reading of that same panel, one press further in.
    fireEvent.click(screen.getAllByText('Campaign Strategist')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));

    // "Agent model", not "Model": the data-science vocabulary registered a `model` OBJECT
    // KIND, so the palette carries a card whose accessible name is also "Model" and the
    // inspector's own label was renamed to disambiguate. The picker is the app's themed
    // `Select` (a combobox button over a listbox, fed by the real model catalog — mocked
    // above to offer 'Evermind'), so the choice is made by opening it and picking the option.
    fireEvent.click(screen.getByLabelText('Agent model', { selector: 'button' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Evermind', hidden: true }));
    fireEvent.change(screen.getByLabelText('Instructions'), { target: { value: 'Investigate customer friction.' } });
    fireEvent.change(screen.getByLabelText('Autonomy'), { target: { value: 'high' } });
    fireEvent.click(screen.getByRole('button', { name: '+ Add tool' }));

    expect(screen.getAllByText('Evermind').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Investigate customer friction.').length).toBeGreaterThan(1);
    expect(screen.getByText('High autonomy')).toBeInTheDocument();
    // Scoped to the agent card's own pill row, by the pill sitting next to it.
    // "Research" is ALSO a `CreationObjectGroup`, so the object palette renders it
    // as a heading too — and BOTH are `<span>`, which is why the previous
    // `{ selector: 'span' }` stopped disambiguating the moment the test resolver
    // grew `t.raw` and the palette rendered the group copy it always renders in
    // the app. The assertion is about the tool that was just added; the row that
    // holds "High autonomy" is that tool's row, so it names it.
    const pillRow = screen.getByText('High autonomy').parentElement!;
    expect(within(pillRow).getByText('Research')).toBeInTheDocument();
  });

  it('visualizes an agent collaborator avatar, thinking state, and latest response', () => {
    const base = {
      id: 'agent-collaborator', type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0,
    };
    const view = render(<CreationNode {...base} data={{ kind: 'agent', title: 'Research Partner', model: 'auto', collaborationState: 'thinking' }} />);
    expect(screen.getByText('RP')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Thinking');
    expect(screen.getByText('Auto model')).toBeInTheDocument();

    view.rerender(<CreationNode {...base} data={{ kind: 'agent', title: 'Research Partner', resourceId: 'agent:research', model: 'Evermind', collaborationReply: 'The interviews point to onboarding friction.' }} />);
    expect(screen.getByText('Configured agent')).toBeInTheDocument();
    expect(screen.getByText('Latest response')).toBeInTheDocument();
    expect(screen.getByText('The interviews point to onboarding friction.')).toBeInTheDocument();
  });

  it('visualizes a person joining, composing, and authoring a shared prompt', () => {
    render(<BrainDock
      mode="docked" side="right" size="slim" width={330} showExecutionSteps={false}
      onModeChange={vi.fn()} onSideChange={vi.fn()} onSizeChange={vi.fn()} onWidthChange={vi.fn()}
      onShowExecutionStepsChange={vi.fn()} onClose={vi.fn()}
      messages={[{ id: 1, seq: 1, role: 'user', content: 'Let us compare the research themes.', metadata: JSON.stringify({ authoredBy: { kind: 'human', ref: 'user-ada', name: 'Ada Rivera' } }), createdAt: new Date().toISOString() }]}
      trace={[]} running={false} node={null} nodes={[]} edges={[]}
      joinedCollaborator={{ userId: 'user-ada', displayName: 'Ada Rivera' }}
      collaborators={[{ userId: 'user-ada', displayName: 'Ada Rivera', typing: true }]}
    />);

    expect(screen.getByText('Ada Rivera joined the conversation')).toBeInTheDocument();
    expect(screen.getByText('Ada Rivera is writing')).toBeInTheDocument();
    expect(screen.getByText('Let us compare the research themes.')).toBeInTheDocument();
    expect(screen.getAllByText('Ada Rivera').length).toBeGreaterThan(0);
    expect(screen.getAllByText('AR').length).toBeGreaterThan(1);
  });

  it('renders workflow target and approval changes live', () => {
    render(<CreationCanvas sessionId="workflow-settings-test" persistence="local" />);
    fireEvent.click(screen.getByText('Fall campaign workflow'));
    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));

    fireEvent.change(screen.getByLabelText('Execution target'), { target: { value: 'campaign-strategist' } });
    fireEvent.change(screen.getByLabelText('Approval mode'), { target: { value: 'autonomous' } });

    expect(screen.getAllByText('Campaign Strategist').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Fully autonomous').length).toBeGreaterThan(1);
  });

  it('renders dashboard range and refresh changes live', () => {
    render(<CreationCanvas sessionId="dashboard-settings-test" persistence="local" />);
    fireEvent.click(screen.getByText('Campaign forecast'));
    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));

    fireEvent.change(screen.getByLabelText('Date range'), { target: { value: 'qtd' } });
    expect(screen.getAllByText('Quarter to date').length).toBeGreaterThan(1);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh live data' }));
    expect(screen.getByText('Refreshed')).toBeInTheDocument();
  });

  it('renders mockup delivery selections and uses explicit unassignment', () => {
    render(<CreationCanvas sessionId="mockup-settings-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-mockup'));

    fireEvent.change(screen.getByLabelText('Delivery project'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Assign agent'), { target: { value: 'web-analyst' } });

    expect(screen.getByText('Project: No project')).toBeInTheDocument();
    expect(screen.getByText('Agent: Web Analyst')).toBeInTheDocument();
  });

  it('shows task ownership, priority, PRD context, and completion criteria on the widget', () => {
    render(<CreationNode
      id="task-node" type="creation" selected={false} dragging={false} zIndex={0} selectable deletable draggable isConnectable
      positionAbsoluteX={0} positionAbsoluteY={0}
      data={{ kind: 'task', title: 'Ship task details', status: 'in_progress', assignee: 'Delivery Agent', priority: 'high', content: 'Close the information gaps.', prdTitle: 'Task widget parity', prdSummary: 'Show the context an agent needs.', acceptanceCriteria: 'Owner, state, and requirements are visible.' }}
    />);

    expect(screen.getByText('Delivery Agent')).toBeInTheDocument();
    expect(screen.getByText('high')).toBeInTheDocument();
    expect(screen.getByText('Task widget parity')).toBeInTheDocument();
    expect(screen.getByText('Owner, state, and requirements are visible.')).toBeInTheDocument();
  });

  it('renders staff and task inspector edits live on their widgets', () => {
    render(<CreationCanvas sessionId="people-work-settings-test" persistence="local" />);
    fireEvent.click(screen.getByText('Sarah'));
    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));
    fireEvent.change(screen.getByDisplayValue('Marketing'), { target: { value: 'Product lead' } });
    fireEvent.change(screen.getByLabelText('Current focus'), { target: { value: 'Validate the launch scope.' } });
    expect(screen.getByText('Product lead')).toBeInTheDocument();
    expect(screen.getAllByText('Validate the launch scope.').length).toBeGreaterThan(1);

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'blocked' } });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'urgent' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Resolve the release dependency.' } });
    fireEvent.change(screen.getByLabelText('Acceptance criteria'), { target: { value: 'Dependency is closed.' } });
    expect(screen.getByText('urgent')).toBeInTheDocument();
    expect(screen.getAllByText('Resolve the release dependency.').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Dependency is closed.').length).toBeGreaterThan(1);
  });

  it('gives task widgets actionable status, agent, and PRD details', () => {
    render(<CreationCanvas sessionId="task-details-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-task'));

    expect(screen.getByLabelText('Status')).toBeInTheDocument();
    expect(screen.getByLabelText('Assigned agent')).toHaveDisplayValue(/Campaign Strategist/);
    expect(screen.getByText('How to move this forward')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Task PRD' })).toHaveTextContent('No PRD linked');
  });

  it('renders live workflow, website, dashboard, collaborators, and agent controls', () => {
    render(<CreationCanvas sessionId="campaign-test" persistence="local" />);

    expect(screen.getByText('Fall campaign workflow')).toBeInTheDocument();
    expect(screen.getAllByText('Campaign landing page').length).toBeGreaterThan(0);
    expect(screen.getByText('Campaign forecast')).toBeInTheDocument();
    expect(screen.getByLabelText('Active collaborators')).toBeInTheDocument();
    const canvasPrompt = screen.getByLabelText('Ask Brain about this canvas');
    expect(canvasPrompt).toHaveValue('');
    // ChatInput must not override the Canvas dock's bounded CSS width inline.
    // An inline 100% made the composer span the entire viewport.
    expect(canvasPrompt.closest('form')?.style.width).toBe('');
    fireEvent.click(screen.getAllByText('Campaign Strategist')[0]!);
    expect(screen.getByDisplayValue('Campaign Strategist')).toBeInTheDocument();
  });

  it('uses the compact composer controls for models, artifacts, and memory', async () => {
    const { container } = render(<CreationCanvas sessionId="compact-composer-test" persistence="local" />);

    // Model choice lives in the shared `/` control, which also states the armed
    // mode and the model in use. This board is an ANONYMOUS one (persistence="local"):
    // signed out there is no Builderforce pool, so an unpinned "Auto" is not the
    // product's name and the trigger says NOTHING about a model (PromptOptionsMenu's
    // signed-out rule) rather than naming one it does not run.
    const options = screen.getByRole('button', { name: /^Options/ });
    // regression: a signed-out Auto trigger never claims "Model in use".
    expect(options.getAttribute('aria-label')).not.toMatch(/Model in use/);
    expect(options).toHaveTextContent('/');
    // Memory is INSIDE that menu, not a button of its own: this row had grown to
    // eight unlabelled circles, and memory was one of the two settings that
    // actually decide what a turn does.
    fireEvent.click(options);
    expect(screen.getByText('Memory')).toBeInTheDocument();
    fireEvent.click(options);
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('menuitem', { name: /Upload from computer/ })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Add context/ })).toBeInTheDocument();

    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    expect(input).not.toBeNull();
    fireEvent.change(input!, { target: { files: [new File(['image'], 'concept.png', { type: 'image/png' })] } });
    await waitFor(() => expect(screen.getAllByText('concept.png').length).toBeGreaterThan(0));
  });

  it('keeps exactly ONE Brain transcript — the dock — with its connected work behind a toggle', () => {
    // The mic shows only where the runtime can listen; jsdom cannot, so give it a
    // recognizer for this test (removed again below).
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: class {} });
    render(<CreationCanvas sessionId="brain-object-details-test" persistence="local" />);

    // One transcript, not three: the Brain Object and the details panel no longer
    // render competing copies of the same conversation.
    expect(screen.getAllByRole('log', { name: 'Brain chat history' })).toHaveLength(1);
    expect(screen.getByRole('log', { name: 'Brain chat history' })).toHaveAttribute('tabindex', '0');
    const microphone = screen.getByRole('button', { name: 'Dictate' });
    expect(microphone.querySelector('svg')).toBeInTheDocument();
    delete (window as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
    const options = screen.getByRole('button', { name: /^Options/ });
    fireEvent.click(options);
    // The Options popover is the shared brain-ui tabbed menu: its rows are
    // `role="checkbox"` inside the Mode pane, not `menuitemcheckbox` children of a
    // menu, and the accessible name carries the row's description and state.
    const autoApply = screen.getByRole('checkbox', { name: /^Auto mode/ });
    expect(autoApply).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(autoApply);
    expect(autoApply).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('brain.autoApprove')).toBe('1');
    fireEvent.click(autoApply);
    expect(autoApply).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem('brain.autoApprove')).toBe('0');

    // Context is a lighter icon toggle on the panel now, not a second tab beside
    // Chat — the reader already knows they are in chat because the panel
    // says so, and Context is a configuration of the same panel.
    fireEvent.click(screen.getByRole('button', { name: 'Context' }));
    expect(screen.getByRole('heading', { name: 'Agents' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Associated tickets' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Connected objects' })).toBeInTheDocument();
  });

  it('docks Brain to one side only and remembers the layout the user picked', () => {
    render(<CreationCanvas sessionId="brain-dock-preference-test" persistence="local" />);

    const dock = screen.getByRole('complementary', { name: 'Brain chat' });
    expect(dock).toHaveAttribute('data-side', 'left');
    expect(dock).toHaveAttribute('data-size', 'slim');
    expect(dock).toHaveAttribute('data-mode', 'docked');

    fireEvent.click(brainMenuItem('Dock Brain to the right'));
    fireEvent.click(brainMenuItem('Expand Brain chat'));

    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toHaveAttribute('data-side', 'right');
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toHaveAttribute('data-size', 'expanded');
    expect(JSON.parse(localStorage.getItem('builderforce:create:brain-dock')!)).toMatchObject({ side: 'right', size: 'expanded' });

    // Closing Brain must leave a way back to it — and must NOT take the prompt with
    // it, because the prompt belongs to the page, not to the Brain surface.
    fireEvent.click(screen.getByRole('button', { name: 'Close Brain chat' }));
    expect(screen.queryByRole('complementary', { name: 'Brain chat' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Ask Brain about this canvas')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show Brain chat' }));
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toBeInTheDocument();
    // Four placement changes re-render the whole board, which runs ~20s on a loaded
    // box — past the default. A timeout here would read as "the dock broke" when it
    // only means "slow runner".
  }, 60_000);

  it('keeps the prompt in the centre of the page instead of inside the Brain surface', () => {
    render(<CreationCanvas sessionId="brain-prompt-placement-test" persistence="local" />);

    // People expect to type at the bottom-centre of the page, the way every other
    // chat product works. Nesting the prompt in the side panel is what broke that.
    const prompt = screen.getByLabelText('Ask Brain about this canvas');
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).not.toContainElement(prompt);
    // Starting points open from the prompt's own `+`, the same as on every other
    // prompt, and the catalogue opens INSIDE the composer card. The row names the
    // phase it is offering for (an empty board stands at Idea).
    const composer = prompt.closest('[data-tour="creation-brain-dock"]')!;
    fireEvent.click(within(composer as HTMLElement).getByRole('button', { name: 'Add' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Starting points · Idea' }));
    const catalog = screen.getByTestId('composer-starters');
    expect(composer).toContainElement(catalog);
    expect(within(catalog).getByRole('searchbox')).toBeInTheDocument();
  });

  /**
   * ONE COMPOSER, AND THE SCRATCHPAD'S VERB IN IT.
   *
   * The Ideas surface used to draw a second text field of its own — a textarea, a hint
   * and a Capture button — eight hundred pixels above this one. Two boxes on one screen,
   * both asking for a sentence, and nothing saying which one the Enter key you were
   * about to press belonged to.
   *
   * The surface declares a composer INTENT now (`composerIntents: ['captureIdea','ask']`)
   * and the host routes the submit to the same board mutation the form called. This is
   * the end-to-end half of that: press Enter on the scratchpad and an `idea` card is on
   * the board, with the whole note kept and its first line as the title.
   */
  it('captures a jotted line as an idea card from the one composer, and draws no second field', async () => {
    render(<CreationCanvas sessionId="composer-intent-capture-test" persistence="local" />);

    // There is ONLY the World: Ideas is a place in it, opened in the object panel.
    await openPlace('Ideas');
    expect(await screen.findByTestId('canvas-ideas-surface')).toBeInTheDocument();

    // ONE box, and it is the canvas's. The scratchpad contributes a VERB, not an input:
    // it draws no field of its own at all.
    expect(within(screen.getByTestId('canvas-ideas-surface')).queryByRole('textbox')).toBeNull();

    // The verb is drawn, because this surface is the one that offers a choice — and it
    // leads with capture, so a plain line is a card rather than a question.
    expect(screen.getByTestId('canvas-composer-intent-captureIdea')).toHaveAttribute('aria-checked', 'true');
    const box = within(screen.getByTestId('canvas-composer')).getByRole('textbox');
    fireEvent.change(box, { target: { value: 'Tool rental for renters\nweekend projects' } });
    fireEvent.keyDown(box, { key: 'Enter' });

    // The card is on the BOARD — the scratchpad and the board are two readings of one
    // set of objects, which is what makes the intent the same act the form performed.
    // The Ideas surface lists the same object as a row, so the title appears twice.
    expect(screen.getAllByText('Tool rental for renters').length).toBeGreaterThanOrEqual(1);
    // …and the box clears, so the next thought can go straight in.
    expect((box as HTMLTextAreaElement).value).toBe('');

    // Arming Ask sends the next line to Brain instead, from the same box: the two
    // meanings share one field and the segment is what says which is live.
    fireEvent.click(screen.getByTestId('canvas-composer-intent-ask'));
    expect(screen.getByTestId('canvas-composer-intent-ask')).toHaveAttribute('aria-checked', 'true');
    expect(box).toHaveAttribute('placeholder', 'Ask Brain about this canvas');
  });

  it('keeps the prompt open and centred when chat becomes the surface, regardless of the float/dock/closed preference', async () => {
    render(<CreationCanvas sessionId="brain-chat-surface-prompt-test" persistence="local" />);

    // Dock the prompt into the Brain panel's column, then close it outright — both are
    // legitimate choices while the board is on screen. Docked, the prompt has no header
    // of its own (the panel's is above it), so the way to put it away is the stage
    // toolbar's placement control — the one that exists in every placement.
    fireEvent.click(screen.getByTestId('canvas-prompt-dock'));
    expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-placement', 'docked');
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toContainElement(screen.getByTestId('canvas-composer'));
    fireEvent.click(screen.getByTestId('canvas-prompt-placement-closed'));
    expect(screen.queryByTestId('canvas-composer')).not.toBeInTheDocument();

    // Chat becomes the surface (a place in the World, opened in its panel): there is no
    // Brain dock left to join and no board behind it to hand the composer back to, so it
    // must reappear and stay open even though the stored preference is still `closed` —
    // docked in the Chat lens's own footer, the place every AI surface keeps its composer
    // (nothing floats over a chat).
    await openPlace('Chat');
    const composer = await screen.findByTestId('canvas-composer');
    expect(composer).toBeInTheDocument();
    expect(composer).toHaveAttribute('data-placement', 'docked');
    expect(screen.getByLabelText('Ask Brain about this canvas')).toBeInTheDocument();
    // Neither control makes sense once chat IS the surface: there is nothing to dock
    // into and no board to hand the composer's space back to.
    expect(screen.queryByTestId('canvas-prompt-dock')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-prompt-close')).not.toBeInTheDocument();

    // Leaving chat for the board restores the preference the person set before —
    // `closed` is honoured again on the board, because that choice was never about the
    // chat surface at all.
    await openPlace('Board');
    expect(screen.queryByTestId('canvas-composer')).not.toBeInTheDocument();
  });

  it('keeps Brain one full-height column when a full-screen surface takes the board', async () => {
    // App is offered from Make on (PRD 32); an empty board's frontier is Idea.
    window.localStorage.setItem(canvasPhaseStorageKey('brain-surface-column-test'), 'make');
    render(<CreationCanvas sessionId="brain-surface-column-test" persistence="local" />);

    const brainPanel = () => screen.getByRole('complementary', { name: 'Brain chat' });

    // On the board the docked prompt IS the panel's last row — a real column: header,
    // tabs, transcript, prompt.
    fireEvent.click(screen.getByTestId('canvas-prompt-dock'));
    expect(brainPanel()).toContainElement(screen.getByTestId('canvas-composer'));

    // A full-screen surface used to shrink the panel to a short card pinned above the
    // command bar, which is where the prompt ended up hanging off a 350px box with the
    // conversation clipped to a line between them. The panel is the same column on every
    // surface now: same edge, same tabs, same scrolling history, and still the prompt's
    // home when the reader put it there.
    await openPlace('App');
    expect(brainPanel()).toContainElement(screen.getByTestId('canvas-composer'));
    expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-placement', 'docked');
    // Same header row on every surface: still finds the Context toggle beside the
    // transcript, not shrunk down to a card with no room for it.
    expect(within(brainPanel()).getByRole('button', { name: 'Context' })).toBeInTheDocument();

    await openPlace('Board');
    expect(brainPanel()).toContainElement(screen.getByTestId('canvas-composer'));
  });

  it('lets the user resize the canvas prompt from its handle', () => {
    render(<CreationCanvas sessionId="brain-prompt-resize-test" persistence="local" />);

    const prompt = screen.getByLabelText('Ask Brain about this canvas');
    const shell = prompt.closest('[style*="--canvas-prompt-height"]');
    const handle = screen.getByRole('separator', { name: 'Resize prompt area' });
    // String form: jest-dom parses it into the same declaration object the object form
    // takes, but a custom property is not a key of `Partial<CSSStyleDeclaration>`.
    expect(shell).toHaveStyle('--canvas-prompt-height: 34px');
    expect(prompt).toHaveAttribute('rows', '1');

    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 500 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 430 });
    expect(shell).toHaveStyle('--canvas-prompt-height: 104px');
    expect(handle).toHaveAttribute('aria-valuenow', '104');
    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 430 });

    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(shell).toHaveStyle('--canvas-prompt-height: 88px');
  });

  it('moves Brain into its Object rather than putting a second chat on the board', () => {
    const { container } = render(<CreationCanvas sessionId="brain-inline-test" persistence="local" />);

    // Docked: the edge panel holds the conversation and the Object is Brain's mark.
    const dock = screen.getByRole('complementary', { name: 'Brain chat' });
    // The reservation is published on the shell — see the footprint test for why it
    // moved off the board when the chrome band became four floating cards.
    const shell = container.querySelector<HTMLElement>('[data-fullscreen]');
    expect(screen.getByRole('button', { name: 'Open Brain chat' })).toBeInTheDocument();

    fireEvent.click(brainMenuItem('Show the chat in the Brain object'));

    // THE invariant: one conversation, one transcript. The small placement used to be
    // a card floating over a board that already carried the Brain Object, so the same
    // chat was on screen twice and nobody could tell which one they were talking to.
    expect(screen.queryByRole('complementary', { name: 'Brain chat' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('log', { name: 'Brain chat history' })).toHaveLength(1);
    expect(screen.getByRole('region', { name: 'Brain chat' })).toBeInTheDocument();
    // The Object IS the chat now, so the anchor's way back to a panel is gone too.
    expect(screen.queryByRole('button', { name: 'Open Brain chat' })).not.toBeInTheDocument();
    // An inline Brain is an Object on the board, so the board gives up no width.
    expect(shell?.style.getPropertyValue('--brain-dock-left')).toBe('0px');
    expect(shell?.style.getPropertyValue('--brain-dock-right')).toBe('0px');
    expect(JSON.parse(localStorage.getItem('builderforce:create:brain-dock')!)).toMatchObject({ mode: 'inline' });

    fireEvent.click(brainMenuItem('Dock Brain to the edge'));
    expect(screen.getByRole('complementary', { name: 'Brain chat' })).toHaveAttribute('data-mode', 'docked');
    expect(screen.getAllByRole('log', { name: 'Brain chat history' })).toHaveLength(1);
    expect(shell?.style.getPropertyValue('--brain-dock-left')).toBe('330px');
  });

  it('collapses the Brain Object to its mark while the conversation is docked', () => {
    render(<CreationCanvas sessionId="brain-marker-test" persistence="local" />);

    // ONE frame of reference: with the conversation in a full-height edge panel, the
    // Object stops being a second reading of it. It keeps Brain's place in the graph
    // and its state — nothing else. The regression is a board card repeating the same
    // exchange the dock is already showing a few hundred pixels away.
    // The mark is THE shared Brain mark (brain-ui `BrainMark`) every AI surface wears —
    // the BuilderForce logo image, so it renders identically on every OS and carries no text.
    const marker = screen.getByRole('button', { name: 'Open Brain chat' });
    expect(marker.querySelector('.bf-mark img.bf-mark__img')).not.toBeNull();
    expect(marker.textContent).toBe('');
    expect(marker).toHaveAttribute('data-state', 'idle');

    // Closed, the board is the only surface left, so the Object goes back to showing
    // the conversation rather than a mark pointing at a panel that is not there —
    // and the way back becomes a labelled control on the card, not the mark.
    fireEvent.click(screen.getByRole('button', { name: 'Close Brain chat' }));
    const anchor = screen.getByRole('button', { name: 'Open Brain chat' });
    expect(anchor.textContent).toBe('Open Brain chat');
    expect(anchor.querySelector('svg.ui-icon')).toBeNull();
  });

  it('lets the Brain Object reopen an inline Brain without a second launcher', () => {
    render(<CreationCanvas sessionId="brain-inline-reopen-test" persistence="local" />);
    fireEvent.click(brainMenuItem('Show the chat in the Brain object'));
    fireEvent.click(screen.getByRole('button', { name: 'Close Brain chat' }));

    // The Object is back to its anchor and offers the only way back — the floating
    // launcher pill would be a second control for the same job on the same board.
    expect(screen.queryByRole('region', { name: 'Brain chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show Brain chat' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open Brain chat' }));
    expect(screen.getByRole('region', { name: 'Brain chat' })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Brain chat' })).not.toBeInTheDocument();
  });

  it('resizes Brain from the keyboard and remembers the width', () => {
    render(<CreationCanvas sessionId="brain-resize-test" persistence="local" />);

    const resizer = screen.getByRole('separator', { name: 'Resize Brain chat' });
    expect(resizer).toHaveAttribute('aria-valuenow', '330');

    // Brain is docked left by default, so widening it means dragging its edge rightwards.
    fireEvent.keyDown(resizer, { key: 'ArrowRight' });
    expect(screen.getByRole('separator', { name: 'Resize Brain chat' })).toHaveAttribute('aria-valuenow', '354');
    expect(JSON.parse(localStorage.getItem('builderforce:create:brain-dock')!)).toMatchObject({ width: 354 });

    // Presets clear a stale drag width, so "expand" always actually expands.
    fireEvent.click(brainMenuItem('Expand Brain chat'));
    expect(screen.getByRole('separator', { name: 'Resize Brain chat' })).toHaveAttribute('aria-valuenow', '520');
  });

  it('regression: shows Brain execution steps by default and hides them when the user turns that feedback off', () => {
    render(<CreationCanvas sessionId="brain-execution-detail-test" persistence="local" />);

    const toggle = brainMenuItem('Show execution steps');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);

    expect(brainMenuItem('Show execution steps')).toHaveAttribute('aria-checked', 'false');
    // The choice is the account-wide preference now, never a dock preference.
    expect(JSON.parse(localStorage.getItem('builderforce:create:brain-dock') ?? '{}')).not.toHaveProperty('showExecutionSteps');
  });

  it('opens the Brain chat and shows canvas-global working feedback as soon as a prompt is submitted', () => {
    const { container } = render(<CreationCanvas sessionId="composer-opens-brain-test" persistence="local" />);

    fireEvent.change(screen.getByLabelText('Ask Brain about this canvas'), { target: { value: 'Show which agents are active' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Brain' }));

    expect(screen.getByRole('log', { name: 'Brain chat history' })).toBeInTheDocument();
    expect(screen.getAllByText('Show which agents are active').length).toBeGreaterThan(0);
    // THE shared live row, in the pill above the prompt — whichever phase the run store
    // has published by now, with its elapsed clock.
    const working = container.querySelector('[data-testid="canvas-run-activity"][data-variant="composer"]');
    expect(working).toBeInTheDocument();
    expect(working).toHaveTextContent(/Starting…|Thinking…|Writing the reply…/);
    expect(working).toHaveTextContent(/\d+s/);
  });

  // A local draft cannot execute anything: it is not linked to a runnable
  // definition and there is no account to own one. Running it used to wait
  // 1400ms and then report a `delivered` workflow-run from provider
  // `browser-draft` with `validation: passed` — a success nothing observed. Run
  // must now surface the real precondition instead of simulating a result.
  it('runs the flow from the command bar, and never fabricates a local run', async () => {
    render(<CreationCanvas sessionId="workflow-widget-run-test" persistence="local" />);

    // RUN IS A SESSION ACTION NOW, not a button on a card. The `workflow` card became a
    // `frame` bounding real `flowStep` objects — the flow is a REGION of the board, so
    // there is no one card left to hang Run off. It leads the COMMAND BAR: running the
    // board is the most direct thing you can do TO it, and the top-right corner is for
    // work LEAVING the canvas. Asserted as "exactly one, and it is in the bar" — the
    // failure this replaces was a SECOND Run drawn on the object.
    const runs = screen.getAllByRole('button', { name: 'Run workflow' });
    expect(runs).toHaveLength(1);
    expect(screen.getByTestId('canvas-command-bar')).toContainElement(runs[0]);
    fireEvent.click(runs[0]);

    expect(await screen.findByText('Save this workflow')).toBeInTheDocument();
    expect(screen.queryByText('Workflow completed')).not.toBeInTheDocument();
    expect(screen.queryByText('Draft workflow running locally…')).not.toBeInTheDocument();
  });

  it('gates durable guest actions with account creation while preserving local creation', () => {
    render(<CreationCanvas sessionId="account-gate-test" persistence="local" />);

    // THE CANVAS NO LONGER CARRIES ITS OWN SAVE BUTTON. Keeping a guest board means
    // taking an account, and the header CTA already offers exactly that ("Keep your
    // work"); a second control on the board was two bars on one screen competing over
    // the same word. The gate itself is unchanged — it is reached from the durable
    // actions that genuinely need a saved session.
    expect(screen.queryByRole('button', { name: 'Save & collaborate' })).toBeNull();

    // Sharing is deliberately NOT gated: a guest invites by link into a shared
    // free session, and signing up is offered as the way to KEEP that board, not
    // as the price of sharing it. This assertion used to expect an account gate
    // here; guest rooms superseded that, and the gate would now break the very
    // flow the share panel exists for.
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(screen.getByRole('dialog', { name: 'Invite collaborators' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: /Create an account/ })).not.toBeInTheDocument();
  });

  it('closes the invitation panel from its dedicated close control', () => {
    render(<CreationCanvas sessionId="close-invitation-panel-test" persistence="local" initialShareOpen />);

    expect(screen.getByRole('dialog', { name: 'Invite collaborators' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close invitation panel' }));

    expect(screen.queryByRole('dialog', { name: 'Invite collaborators' })).not.toBeInTheDocument();
  });

  /**
   * The board IS the workflow. This used to assert the opposite — that a workflow card
   * opened a MODAL holding a second canvas — and that editor is gone: a step is an
   * object on this board, configured in this board's inspector.
   */
  it('places an executable step from the object picker and configures it in place', () => {
    render(<CreationCanvas sessionId="flow-step-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-flowStep'));

    expect(screen.getByDisplayValue('Step')).toBeInTheDocument();
    // The four questions a step in a graph answers — what it does, its paths, its data
    // in and out, and what it is wired to — are asked on the board, not in a dialog.
    const inspector = screen.getByTestId('flow-step-inspector');
    expect(within(inspector).getByText('Data in')).toBeInTheDocument();
    expect(within(inspector).getByText('Data out')).toBeInTheDocument();
    expect(within(inspector).getByText('Connections')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Workflow focus editor' })).not.toBeInTheDocument();
  });

  it('adds a selected object from the object picker', () => {
    render(<CreationCanvas sessionId="palette-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-dataset'));

    expect(screen.getByDisplayValue('Imported dataset.csv')).toBeInTheDocument();
  });

  /**
   * Replaces two prior tests written against the legacy palette aside:
   * - "uses the open object palette without duplicating Add in the header" asserted
   *   a static "Add to canvas" header the aside drew when open by default — there is
   *   no equivalent header on the anchored `CanvasObjectPicker` dialog, so nothing
   *   is left to assert there.
   * - "collapses palette sections, reveals search matches, and retains the state"
   *   asserted collapsible `<section>`s and a `localStorage`-persisted collapsed-group
   *   set — `CanvasObjectPicker` has neither; it offers a category RAIL instead of
   *   collapsible sections, and nothing about which category is showing survives a
   *   remount. What both tests actually protected — that searching filters the
   *   catalog and excludes a LEGACY kind — still applies, and is asserted here.
   */
  it('filters the object picker by search, excluding legacy kinds', () => {
    render(<CreationCanvas sessionId="picker-search-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));

    // Searching for 'Workflow' should NOT find it: it is a LEGACY kind, filtered from
    // every object-picker and available-objects view. The test pivots to 'Website' instead.
    fireEvent.change(screen.getByRole('textbox', { name: 'Search objects...' }), { target: { value: 'Website' } });
    expect(screen.getByTestId('canvas-picker-website')).toBeInTheDocument();
    expect(screen.queryByTestId('canvas-picker-workflow')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Search objects...' }), { target: { value: 'Workflow' } });
    expect(screen.queryByTestId('canvas-picker-website')).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-picker-workflow')).not.toBeInTheDocument();
  });

  // The turn's model call is mocked; everything after it is real. The evaluation goes
  // through the board's own `canvas_add_object` tool, the proposal stage and auto-apply,
  // and the notice asserted is the one a user actually sees when that lands.
  it('turns an AI request into a connected evaluation object', async () => {
    answerCanvasTurns('I evaluated the board and added the evaluation.', { object: AUTHORED_EVALUATION });
    render(<CreationCanvas sessionId="evaluation-test" persistence="local" />);

    fireEvent.change(screen.getByLabelText('Ask Brain about this canvas'), { target: { value: 'Evaluate the selected canvas objects' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Brain' }));
    const evaluation = await screen.findByTestId('canvas-node-evaluation');
    await waitFor(() => expect(screen.getByText('1 reviewed Brain change applied')).toBeInTheDocument());
    // Connected: applying a Brain change associates the Brain with what it made.
    const evaluationId = evaluation.getAttribute('data-node-id')!;
    expect(screen.getByTestId('flow').getAttribute('data-edge-pairs')!.split(',').some((pair) => pair.split(':').includes(evaluationId))).toBe(true);
  });

  it('expands optional project context into related live objects', () => {
    render(<CreationCanvas sessionId="project-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-project'));
    fireEvent.click(screen.getByRole('button', { name: 'Add all related items' }));

    expect(screen.getByText('Project relationships added to canvas')).toBeInTheDocument();
    expect(screen.getByDisplayValue('BuilderForce launch')).toBeInTheDocument();
  });

  // About DELIVERY: the mockup set is placed straight on the board, not conjured from a
  // prompt — how it got there is not what this asserts.
  it('dispatches a mockup set’s delivery from the session', async () => {
    render(<CreationCanvas sessionId="feature-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-mockupSet'));
    await waitFor(() => expect(screen.getByDisplayValue('Feature mockup set')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Add to project and assign' }));
    expect(screen.getByRole('dialog', { name: 'Create an account to deliver this mockup' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create a free account' })).toBeInTheDocument();
  });

  it('edits a website prototype live from the inspector', () => {
    render(<CreationCanvas sessionId="website-editor-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-website'));
    fireEvent.change(screen.getByLabelText('Headline'), { target: { value: 'Build the future together' } });
    fireEvent.change(screen.getByLabelText('Call to action'), { target: { value: 'Start building' } });
    fireEvent.change(screen.getByLabelText('Accent color'), { target: { value: '#d946ef' } });
    expect(screen.getByText('Build the future together')).toBeInTheDocument();
    // The accent reaches the CTA as `--site-accent` on the preview wrapper and is
    // painted by the stylesheet, so the button's own `background` is a `var()` jsdom
    // cannot resolve. Assert the variable the author's colour actually travels in.
    const cta = screen.getByText('Start building');
    const preview = cta.closest<HTMLElement>('[data-viewport]');
    expect(preview).not.toBeNull();
    expect(preview!.style.getPropertyValue('--site-accent')).toBe('#d946ef');
  });

  it('renders authored WYSIWYG pages instead of the fixed ecommerce mock', () => {
    const onEditData = vi.fn();
    render(<CreationNode
      id="acme-site" type="creation" selected={false} dragging={false} zIndex={0}
      selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0}
      onEditData={onEditData}
      data={{ kind: 'website', title: 'Acme Analytics', websiteTheme: { style: 'technical', accent: '#28c9b7' }, pages: [
        { id: 'home', name: 'Home', path: '/', sections: [
          { id: 'hero', kind: 'hero', eyebrow: 'Operational intelligence', heading: 'Turn operational data into confident decisions', body: 'One decision layer for every operator.', cta: 'Book a demo' },
          { id: 'features', kind: 'features', heading: 'Clarity at operating speed', items: [{ title: 'Live signals', body: 'See risk while there is time to act.' }] },
        ] },
        { id: 'about', name: 'About', path: '/about', sections: [
          { id: 'about-hero', kind: 'hero', heading: 'Built for operators', body: 'We turn noisy systems into clear decisions.', cta: 'Meet the team' },
          { id: 'principles', kind: 'content', heading: 'Our principles', body: 'Evidence before instinct.' },
        ] },
      ] }}
    />);

    // The card frames the REAL document now — the same one the publisher serves — rather
    // than the board's own React approximation of it, so the authored copy is read out of
    // the document the frame runs. See `canvasWebsite.ts` for why there is only one
    // rendering of a site, and `canvasDeviceFrame.test.tsx` for the rest of its contract.
    const frame = document.querySelector('iframe')!;
    const site = frame.getAttribute('srcdoc') ?? '';
    expect(site).toContain('Turn operational data into confident decisions');
    expect(site).toContain('Live signals');
    expect(site).not.toContain('Free shipping');
    // Both authored pages travel in the document, so its own nav has somewhere to go.
    expect(site).toContain('Built for operators');

    // The nav the reader clicks is INSIDE the frame; this is how the board hears about it.
    fireEvent(window, new MessageEvent('message', {
      data: { tag: 'builderforce:canvas-website-page', pageId: 'about' },
      source: frame.contentWindow,
    }));
    expect(onEditData).toHaveBeenCalledWith('acme-site', { activeWebsitePageId: 'about' });
  });

  it('resizes website viewport presets and renders supporting copy as Markdown', () => {
    render(<CreationCanvas sessionId="website-responsive-test" persistence="local" />);
    fireEvent.click(screen.getAllByText('Campaign landing page')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Show everything about this object' }));
    fireEvent.change(screen.getByLabelText('Supporting copy'), { target: { value: '**Secure banking** with transparent pricing.' } });
    expect(screen.getByText('Secure banking').tagName).toBe('STRONG');
    fireEvent.change(screen.getByLabelText('Viewport'), { target: { value: 'mobile' } });
    expect(screen.getByLabelText('Viewport')).toHaveValue('mobile');
    const previewNode = document.querySelector('article[data-viewport="mobile"]');
    expect(previewNode).toHaveStyle({ width: '340px', height: '620px' });
  });

  it('renders every imported row with success and failure highlighting', () => {
    const props = {
      type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0,
    };
    render(<CreationNode {...props} id="table-card" data={{
      kind: 'table', title: 'Shipment outcomes',
      columns: ['Shipment ID', 'Status'],
      rows: [
        { 'Shipment ID': 'SHP-1', Status: 'Success' },
        { 'Shipment ID': 'SHP-2', Status: 'Failure' },
        { 'Shipment ID': 'SHP-3', Status: 'Success' },
      ],
      rowCount: 3,
      highlightRules: [
        { column: 'Status', op: 'eq', value: 'Failure', tone: 'danger' },
        { column: 'Status', op: 'eq', value: 'Success', tone: 'success' },
      ],
    }} />);

    expect(screen.getByText('3 rows · 2 columns')).toBeInTheDocument();
    const grid = within(screen.getByRole('region', { name: 'Shipment outcomes' }));
    expect(grid.getByText('SHP-2')).toBeInTheDocument();
    expect(grid.getAllByText('Failure').filter((cell) => cell.getAttribute('data-tone') === 'danger')).toHaveLength(1);
    expect(grid.getAllByText('Success').filter((cell) => cell.getAttribute('data-tone') === 'success')).toHaveLength(2);
    // The legend summarises the same tones across every row, not just visible ones.
    const legend = screen.getAllByText('Success').filter((element) => element.querySelector('b'));
    expect(legend).toHaveLength(1);
    expect(legend[0]).toHaveTextContent('2');
  });

  it('previews an attached non-tabular file instead of showing an opaque card', () => {
    const props = {
      type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0,
    };
    render(<CreationNode {...props} id="file-card" data={{
      kind: 'file', title: 'notes.md', fileName: 'notes.md', mimeType: 'text/markdown', fileSize: 2048,
      content: '# Release notes\nShipment portal export',
    }} />);

    expect(screen.getByText('text/markdown')).toBeInTheDocument();
    expect(screen.getByText('2.0 KB')).toBeInTheDocument();
    expect(screen.getByText(/Shipment portal export/)).toBeInTheDocument();
  });

  it('draws a generated mesh on the object instead of pointing an image at the STL', () => {
    const props = {
      type: 'creation' as const, selected: false, dragging: false, zIndex: 0,
      selectable: true, deletable: true, draggable: true, isConnectable: true,
      positionAbsoluteX: 0, positionAbsoluteY: 0,
    };
    const artifact = buildBrowserCreativeArtifact({ kind: 'model3d', title: 'Bracket' });
    const { rerender } = render(<CreationNode {...props} id="model-card" data={{
      kind: 'model3d', title: 'Bracket', status: 'Generated', outputUrl: artifact.url,
    }} />);
    // An STL is not an image, so the tile must not try to load it as one.
    expect(screen.queryByRole('img')).not.toBeInTheDocument();

    rerender(<CreationNode {...props} id="model-card" data={{
      kind: 'model3d', title: 'Bracket', status: 'Generated', outputUrl: artifact.url, thumbnailUrl: artifact.previewImageUrl,
    }} />);
    expect(screen.getByRole('img', { name: 'Preview of Bracket' })).toHaveAttribute('src', artifact.previewImageUrl);
  });

  it('imports tabular data and creates a connected visualization', async () => {
    render(<CreationCanvas sessionId="dataset-visual-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-dataset'));
    const file = new File(['Region,Revenue\nNorth,120\nSouth,90'], 'revenue.csv', { type: 'text/csv' });
    Object.defineProperty(file, 'text', { value: vi.fn().mockResolvedValue('Region,Revenue\nNorth,120\nSouth,90') });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Import CSV, TSV, or JSON'), { target: { files: [file] } });
      await Promise.resolve();
    });
    expect(screen.getAllByText('2 rows · 2 columns').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Create visualization' }));
    expect(screen.getByDisplayValue('revenue.csv visualization')).toBeInTheDocument();
    expect(screen.getAllByText('North').length).toBeGreaterThan(0);
  });

  it('designs Evermind creation and training as a canvas-native pipeline', () => {
    render(<CreationCanvas sessionId="evermind-pipeline-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-evermind'));

    expect(screen.getByDisplayValue('Untitled Evermind')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Knowledge map with 0 learned contributions' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Recently learned' })).toHaveTextContent('Nothing learned yet');
    expect(screen.getByText('Hippocampus')).toBeInTheDocument();
    expect(screen.getByText(/blueprint works without an account/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Start guided setup' }));

    expect(screen.getByText(/Step 1 of 5.*choose a CSV or TSV/i)).toBeInTheDocument();
    expect(screen.getByText('Tokenize examples')).toBeInTheDocument();
    expect(screen.getByText('Distil & tune')).toBeInTheDocument();
    expect(screen.getByText('Quality gate')).toBeInTheDocument();
    expect(screen.getByText('Learning telemetry')).toBeInTheDocument();
  });

  it('projects canonical active-project Evermind state onto a persisted canvas node', () => {
    const head: ProjectEvermindHead = { version: 9722, ref: 'evermind/project/30/v9722', mode: 'connected', name: 'Project Evermind', contributions: 17_112, inferenceEnabled: false, teacherModel: null, lastLearnedAt: '2026-08-03T02:33:51.127Z', seeded: true, quarantinedAt: '2026-07-26T16:10:30.453Z', quarantineReason: 'coherence probe failed' };
    const activity = {
      version: 9722, seeded: true, mode: 'connected', contributions: 17_112, inferenceEnabled: false, teacherModel: null,
      lastLearnedAt: head.lastLearnedAt, pending: 0, recent: [{ id: 1, kind: 'text' as const, version: 9722, at: Date.now(), weight: 0.4, prompt: 'Active project task', text: 'Learned result', skipReason: 'not_pinned' }],
      training: [{ version: 9722, at: Date.now(), loss: 3.2246, seqs: 10, moved: 42, deltaNorm: .2, merged: 1 }],
      eval: { version: 9722, at: Date.now(), baseLoss: 3.3164, newLoss: 3.2246, delta: .0918, evalSize: 6 },
      affect: { state: { valence: 0, arousal: 0, driveCuriosity: 0, driveCaution: 0, driveEffort: 0, driveSocial: 0, attention: 0, exploration: 0 }, setpoints: { valence: 0, arousal: 0, driveCuriosity: 0, driveCaution: 0, driveEffort: 0, driveSocial: 0, attention: 0, exploration: 0 }, attentionGain: 0, exploreBias: 0 },
      quarantinedAt: head.quarantinedAt, quarantineReason: head.quarantineReason,
    } satisfies ProjectEvermindContributions;

    const patch = projectEvermindNodePatch(head, activity);
    expect(patch).toMatchObject({ evermindVersion: 9722, contributions: 17_112, learningMode: 'connected', inferenceEnabled: false, trainingLoss: 3.2246, quarantinedAt: head.quarantinedAt });
    render(<CreationNode id="live-evermind" type="creation" data={{ kind: 'evermind', title: 'EverMind', ...patch }} selected={false} dragging={false} zIndex={0} selectable deletable draggable isConnectable positionAbsoluteX={0} positionAbsoluteY={0} />);
    expect(screen.getAllByText('v9722').length).toBeGreaterThan(0);
    expect(screen.getByText('17112')).toBeInTheDocument();
    expect(screen.getAllByText('Active project task').length).toBeGreaterThan(0);
    expect(screen.getByText('Quarantined — run readiness first')).toBeInTheDocument();
  });

  it('keeps anonymous object comments unblocked as a save-later collaboration step', () => {
    render(<CreationCanvas sessionId="local-comment-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-note'));
    fireEvent.click(screen.getByRole('button', { name: 'Activity' }));

    expect(screen.getByText('Collaboration starts when you save')).toBeInTheDocument();
    expect(screen.getByText(/Sign in to add comments, mentions, shared activity/i)).toBeInTheDocument();
  });

  it('requires two canonical projects before creating a live comparison', () => {
    render(<CreationCanvas sessionId="comparison-gate-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-project'));
    fireEvent.click(screen.getByRole('button', { name: 'Compare projects on canvas' }));

    expect(screen.getByRole('dialog', { name: 'Create an account to compare projects' })).toBeInTheDocument();
  });

  it('gathers staff and agents into an impromptu stand-up frame', () => {
    render(<CreationCanvas sessionId="standup-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-standup'));
    fireEvent.click(screen.getByRole('button', { name: 'Gather and start stand-up' }));

    expect(screen.getByRole('dialog', { name: 'Create an account to start a collaborative stand-up' })).toBeInTheDocument();
    expect(screen.getAllByText('Sarah').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Campaign Strategist').length).toBeGreaterThan(0);
  });

  it('adds a reusable Marketplace object pack to the session', () => {
    render(<CreationCanvas sessionId="template-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'More session actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Templates' }));
    // Two controls legitimately offer "Product discovery": the Business TEMPLATE
    // and the Marketplace PACK. This test is about the pack, so it matches the
    // pack's own subtitle rather than the shared title. (Both were always
    // rendered by the app; only the degraded test resolver hid one of them.)
    const pack = screen.getAllByText('Product discovery')
      .map((title) => title.closest('button'))
      .find((button) => button?.textContent?.includes('Marketplace template'));
    fireEvent.click(pack!);

    expect(screen.getByText('Product discovery added from Marketplace')).toBeInTheDocument();
    expect(screen.getByText('Customer feedback')).toBeInTheDocument();
    expect(screen.getByText('Opportunity evaluation')).toBeInTheDocument();
  });

  it('customizes and saves a reusable spatial frame', () => {
    render(<CreationCanvas sessionId="frame-preset-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-frame'));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Decision review' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save as reusable frame' }));
    fireEvent.click(screen.getByRole('button', { name: 'More session actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Templates' }));

    expect(screen.getByText('Reusable frame saved to your template library')).toBeInTheDocument();
    expect(screen.getByText('Your reusable frames')).toBeInTheDocument();
    expect(screen.getByText('Private custom frame')).toBeInTheDocument();
  });

  it('renders frame colors and drawing stroke settings live', () => {
    render(<CreationCanvas sessionId="spatial-settings-test" persistence="local" />);
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-frame'));
    fireEvent.change(screen.getByLabelText('Purpose'), { target: { value: 'Architecture review' } });
    fireEvent.change(screen.getByLabelText('Fill color'), { target: { value: '#123456' } });
    fireEvent.change(screen.getByLabelText('Border color'), { target: { value: '#abcdef' } });
    const purpose = screen.getByText('Architecture review');
    expect(purpose.closest('article')).toHaveStyle({ background: '#123456', borderColor: '#abcdef' });

    // A placed drawing has no marks on it yet, so restyling has nothing to
    // recolour — the controls exist and the card says how many strokes it holds.
    // (The pen's own colour and width are chosen in the drawing toolbar, before
    // the stroke, which is what `renders the pen tray` below covers.)
    fireEvent.click(screen.getByRole('button', { name: 'Add to the board' }));
    fireEvent.click(screen.getByTestId('canvas-picker-drawing'));
    fireEvent.change(screen.getByLabelText('Stroke color'), { target: { value: '#ff0000' } });
    fireEvent.change(screen.getByLabelText('Stroke width'), { target: { value: '9' } });
    expect(screen.getByText('0 stroke(s)')).toBeInTheDocument();
  });

  it('puts the pen, its colour and its width in reach before the stroke, not after it', () => {
    render(<CreationCanvas sessionId="pen-tray-test" persistence="local" />);
    // Draw LEADS IDEA on the bar now — putting a mark on a board is one of the first
    // things anybody does, and it was a ••• row filed beside "export the session". The
    // sheet keeps a phone-only copy (the breakpoint stands the glyph down), so this
    // reaches for the one in the group rather than by name across the whole document.
    const idea = screen.getByRole('group', { name: 'Idea — put something on the board' });
    fireEvent.click(within(idea).getByRole('button', { name: 'Draw' }));
    const tray = screen.getByRole('toolbar', { name: 'Drawing tools' });
    for (const tool of ['Pen', 'Highlighter', 'Line', 'Box', 'Circle', 'Text', 'Eraser']) {
      expect(within(tray).getByRole('button', { name: tool })).toBeInTheDocument();
    }
    expect(within(tray).getByRole('button', { name: 'Pen' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(tray).getByRole('button', { name: 'Highlighter' }));
    expect(within(tray).getByRole('button', { name: 'Highlighter' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(tray).getByLabelText('Colour')).toBeInTheDocument();
    expect(within(tray).getByLabelText('Width')).toBeInTheDocument();
    // The choice is remembered, so marking up a board is not twenty trips here.
    expect(JSON.parse(window.localStorage.getItem('builderforce.canvas.drawing')!)).toMatchObject({ tool: 'highlighter' });
    fireEvent.click(within(tray).getByRole('button', { name: 'Stop drawing' }));
    expect(screen.queryByRole('toolbar', { name: 'Drawing tools' })).not.toBeInTheDocument();
  });

  it('keeps the session header focused and moves object commands into contextual controls', () => {
    render(<CreationCanvas sessionId="header-test" persistence="local" />);

    expect(screen.getByRole('button', { name: 'More session actions' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Templates' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Fall campaign workflow'));
    expect(screen.getByLabelText('Selection actions')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Duplicate' })).toBeInTheDocument();
  });

  it('exposes one-paste Canvas and Session chat diagnostics', () => {
    render(<CreationCanvas sessionId="diagnostics-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Canvas diagnostics' }));
    expect(screen.getByLabelText('Canvas diagnostics')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy Canvas diagnostics' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More session actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Conversation' }));
    expect(screen.getByRole('button', { name: 'Copy Session chat diagnostics' })).toBeInTheDocument();
  });

  it('opens and closes the accessible outline from the canvas command rail', () => {
    render(<CreationCanvas sessionId="accessible-graph-test" persistence="local" />);

    // The outline is off the board until asked for, and reachable from the same place as
    // zoom/fit rather than floating permanently over the canvas — which is the board
    // sheet now, since reading the board differently is not a stage of the arc.
    expect(screen.queryByRole('complementary', { name: 'Accessible canvas outline' })).not.toBeInTheDocument();
    openBoardMenu();
    fireEvent.click(screen.getAllByRole('button', { name: 'Accessible canvas outline' })[0]!);

    expect(screen.getByRole('complementary', { name: 'Accessible canvas outline' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Focus Fall campaign workflow' })).toBeInTheDocument();
    expect(screen.getByText(/control connection to Campaign landing page: publishes/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Focus Campaign landing page' }));
    expect(screen.getByDisplayValue('Campaign landing page')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Close canvas outline' }));
    expect(screen.queryByRole('complementary', { name: 'Accessible canvas outline' })).not.toBeInTheDocument();
  });

  it('copies the diagnostics report and opens the panel from one icon-only control', async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<CreationCanvas sessionId="diagnostics-copy-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Canvas diagnostics' }));

    expect(screen.getByLabelText('Canvas diagnostics')).toBeInTheDocument();
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    // ONE report (PRD 51): the shared chat diagnostics, then the canvas surface section.
    const report = String(writeText.mock.calls[0]![0]);
    expect(report).toContain('## Chat diagnostics');
    expect(report).toContain('- Surface: Canvas');
    expect(report).toMatch(/=== Canvas surface — .* ===/);
    expect(report).toMatch(/^sessionId: \S+/m);
    expect(report).toMatch(/^persistence: local$/m);
    expect(toasts.success).toHaveBeenCalledWith('Diagnostics copied to your clipboard');
  });

  it('says so when the diagnostics report cannot be assembled, instead of failing silently', async () => {
    // The rejection used to escape into `void openDiagnostics()`: no report, no toast,
    // no console — indistinguishable from a button that was never wired up.
    const writeText = vi.fn(async (_text: string) => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    capture.failWith = 'board read exploded';
    render(<CreationCanvas sessionId="diagnostics-failure-test" persistence="local" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open Canvas diagnostics' }));

    // The panel still opens: the state on screen is itself half the diagnosis.
    expect(screen.getByLabelText('Canvas diagnostics')).toBeInTheDocument();
    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(String(toasts.error.mock.calls[0]![0])).toContain('board read exploded');
    expect(writeText).not.toHaveBeenCalled();
  });

  /**
   * THE PHONE ARRANGEMENT. `usePhoneViewport` is false in jsdom until a shared
   * `matchMedia` stub is installed (`@/test/phoneViewport`); without it this file
   * can only ever see the desktop chrome, which is how the redesign's phone half
   * shipped untested. Each case still mounts the whole canvas (~8s), so keep this
   * list to the load-bearing forks: which chrome mounts, that an editor host does
   * not, and that the Brain sheet is a sheet.
   */
  describe('at phone width', () => {
    let restore: (() => void) | undefined;

    beforeEach(() => {
      restore = installPhoneViewport(390).restore;
    });
    afterEach(() => {
      restore?.();
      restore = undefined;
    });

    it('is an app screen: app bar, surface strip, no command bar, one board menu', async () => {
      const onExitToLibrary = vi.fn();
      render(
        <CreationCanvas
          sessionId="phone-chrome-test"
          persistence="local"
          onExitToLibrary={onExitToLibrary}
        />,
      );

      await waitFor(() => expect(screen.getByTestId('canvas-app-bar')).toBeInTheDocument());
      expect(screen.getByTestId('canvas-app-bar-back')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-app-bar-stage')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-app-bar-roster')).toBeInTheDocument();
      expect(screen.queryByTestId('canvas-surface-strip')).toBeNull();
      expect(screen.queryByTestId('canvas-command-bar')).toBeNull();
      expect(screen.getAllByTestId('canvas-board-menu')).toHaveLength(1);

      fireEvent.click(screen.getByTestId('canvas-app-bar-back'));
      expect(onExitToLibrary).toHaveBeenCalledTimes(1);

      // The command bar is unmounted, not hidden: a `display:none` bar would still
      // publish `--canvas-command-bar-space` and push the composer up the screen.
      const shell = document.querySelector('.app-full-height') as HTMLElement | null;
      expect(shell).not.toBeNull();
      expect(shell!.style.getPropertyValue('--canvas-command-bar-space')).not.toBe('66px');
    });

    it('keeps desktop chrome when an editor host owns a surface, even at 390px', async () => {
      render(
        <CreationCanvas
          sessionId="editor-host-phone-test"
          persistence="local"
          hostSurfaces={{ chat: <div data-testid="host-chat" /> }}
        />,
      );

      await waitFor(() => expect(screen.getByTestId('canvas-command-bar')).toBeInTheDocument());
      // The phone app bar stays in the tree (CSS first-paint) but the JS host gate
      // keeps the command bar mounted and the board-menu on that bar, not on the app bar.
      expect(screen.getAllByTestId('canvas-board-menu')).toHaveLength(1);
      expect(document.querySelector('.app-full-height')).toHaveAttribute('data-host', 'editor');
    });

    it('opens Brain as a sheet under the app bar, and the unread count only while closed', async () => {
      render(<CreationCanvas sessionId="phone-brain-sheet-test" persistence="local" />);

      await waitFor(() => expect(screen.getByTestId('canvas-app-bar')).toBeInTheDocument());
      const launcher = await screen.findByTestId('canvas-brain-launcher');
      expect(launcher).toHaveAttribute('data-state', 'idle');

      fireEvent.click(launcher);
      expect(screen.getByTestId('canvas-brain-veil')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-brain-grabber')).toBeInTheDocument();
      // Open is "you are reading it": the launcher (and its unread count) unmounts.
      expect(screen.queryByTestId('canvas-brain-launcher')).toBeNull();
    });

    it('opens every arc group from the composer +, in order', async () => {
      render(<CreationCanvas sessionId="phone-actions-sheet-test" persistence="local" />);
      await waitFor(() => expect(screen.getByTestId('canvas-app-bar')).toBeInTheDocument());
      expect(screen.queryByTestId('canvas-command-bar')).toBeNull();

      fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
      const sheet = screen.getByTestId('canvas-actions-sheet');
      const groups = within(sheet).getAllByRole('group')
        .map((el) => el.getAttribute('data-group'))
        .filter((id): id is string => Boolean(id));
      expect(groups).toEqual(['idea', 'make', 'run', 'measure', 'reach', 'board']);
    });

    it('closes the + sheet when one of its actions runs', async () => {
      render(<CreationCanvas sessionId="phone-actions-close-test" persistence="local" />);
      await waitFor(() => expect(screen.getByTestId('canvas-app-bar')).toBeInTheDocument());

      fireEvent.click(screen.getByTestId('canvas-actions-trigger'));
      const sheet = screen.getByTestId('canvas-actions-sheet');
      // A sheet that stays open over the panel it just opened is a sheet in the way:
      // every session action is wrapped once so pressing one puts the sheet away.
      fireEvent.click(within(sheet).getByRole('button', { name: /Add to the board/ }));
      await waitFor(() => expect(screen.queryByTestId('canvas-actions-sheet')).toBeNull());
    });

    it('arms Ask while the Brain sheet is open, and restores the surface default after', async () => {
      render(<CreationCanvas sessionId="phone-brain-ask-test" persistence="local" />);
      await waitFor(() => expect(screen.getByTestId('canvas-app-bar')).toBeInTheDocument());

      // Ideas is a place in the World (no surface strip under the app bar).
      await openPlace('Ideas');
      expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-intent', 'captureIdea');

      fireEvent.click(await screen.findByTestId('canvas-brain-launcher'));
      expect(screen.getByTestId('canvas-brain-veil')).toBeInTheDocument();
      expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-intent', 'ask');

      fireEvent.click(screen.getByTestId('canvas-brain-veil'));
      expect(screen.queryByTestId('canvas-brain-veil')).toBeNull();
      expect(screen.getByTestId('canvas-composer')).toHaveAttribute('data-intent', 'captureIdea');
    });
  });
});
