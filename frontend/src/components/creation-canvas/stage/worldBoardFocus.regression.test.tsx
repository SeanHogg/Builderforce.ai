// @vitest-environment jsdom
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';

/*
 * regression: "Focus" in the outline selected a card nobody could see. In the World an open dock takes the side panel from the Board,
 * so the card was selected on a board under the outline; and the toolbar about the selection was drawn on the stage, under the header.
 * Real here: who owns the panel, the reveal, the outline, the stage region, the board's frame and the toolbar.
 */
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('../canvasLazyPanels', () => ({
  EnvironmentsPanel: () => null,
  // The World's ONE object panel: its header, then its body or the page frame the board is laid over.
  CanvasWorldSurface: ({ objectView }: CanvasWorldSurfaceProps) => objectView
    ? <section aria-label={objectView.title}><header><button type="button" onClick={objectView.onClose}>Close panel</button></header>{objectView.body}{objectView.bodySlot && <div data-testid="page-frame" ref={objectView.bodySlot} />}</section>
    : null,
}));
// The board draws only the cards in its pane, each a focus stop, as React Flow does.
const drawn = vi.hoisted(() => ({ ids: [] as string[] }));
vi.mock('../stage/CanvasBoardFlow', () => ({ CanvasBoardFlow: () => <div className="react-flow">{drawn.ids.map((id) => <div key={id} className="react-flow__node" data-id={id} data-testid={`card-${id}`} tabIndex={0} />)}</div> }));
vi.mock('../stage/CanvasBoardNotices', () => ({ CanvasFrameFocusBar: () => null, CanvasIntakeNotices: () => null, CanvasLargeSessionNotice: () => null, CanvasLoadingSkeleton: () => null }));
vi.mock('../stage/CanvasDrawingToolbar', () => ({ CanvasDrawingToolbar: () => null }));
vi.mock('../stage/CanvasPresentBar', () => ({ CanvasPresentBar: () => null }));
vi.mock('../chrome/BoardViewControls', () => ({ BoardViewControls: () => null }));
vi.mock('../regions/CanvasObjectPanelRegion', () => ({ CanvasObjectPanelRegion: () => null }));
// The stage's routing is guarded by its own tests: here it hands the World the open surface, as it does (`useSurfacePanelView`).
vi.mock('../stage/CanvasSurfaceStage', async () => {
  const { BoardAgentWorld } = await import('./BoardAgentWorld');
  const { useCanvasSurfaceSlice } = await import('../canvasBoardSlices');
  const { useWorldOnStage } = await import('./useWorldOnStage');
  return {
    CanvasSurfaceStage: ({ objectSlot }: { objectSlot: (frame: HTMLElement | null) => void }) => {
      const { surface } = useCanvasSurfaceSlice();
      const board = { title: 'Board', body: null, onClose: () => undefined, running: false, runnable: false, bodySlot: objectSlot };
      return useWorldOnStage() ? <BoardAgentWorld reading="room" background={false} projectId={null} {...(surface === 'graph' && { objectView: board })} /> : null;
    },
  };
});

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasDockContent } = await import('./CanvasDockContent');
const { CanvasStageRegion } = await import('../regions/CanvasStageRegion');
const { useCanvasDockPanel } = await import('../hooks/useCanvasDockPanel');
const { useCanvasFiles } = await import('../hooks/useCanvasFiles');
const { useWorldOnStage } = await import('./useWorldOnStage');
const { CanvasActionsValueProvider } = await import('../canvasActionsContext');

const noop = () => undefined;
const CARD = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Launch checklist' } };
const fitView = vi.fn(async () => true);
const openNodePanel = vi.fn();
/** The observers watching the board: each runs when it takes a size. */
const watching = new Set<() => void>();
const resize = () => watching.forEach((run) => run());
let width: number;
let panel: ReturnType<typeof useCanvasDockPanel>;
let reveal: (nodeId: string) => void;
let board: { surface: string; setSurface: (surface: string) => void; setNodes: (nodes: typeof CARD[]) => void };

/** The session's real files hook, so "Focus" runs the real reveal. */
function Actions({ selected, children }: { selected: string[]; children: ReactNode }) {
  const files = useCanvasFiles({ exportArtifact: async () => '', worldOnStage: useWorldOnStage('graph') });
  useLayoutEffect(() => { reveal = files.revealObject; });
  return <CanvasActionsValueProvider value={{
    files, intake: {}, interaction: {}, brain: { brainDockReserved: 0, brainSurface: {} }, view: { objectsOnScreen: selected.length > 0, renderThreeDCard: () => <p>card face</p> },
    editing: { focusSelection: noop, duplicateSelection: noop, alignSelection: noop, frameSelection: noop, togglePlacementLock: noop, toggleHidden: noop, deleteSelection: noop },
  } as never}>{children}</CanvasActionsValueProvider>;
}

function Canvas({ start = 'graph', hosted = false }: { start?: string; hosted?: boolean | 'chat' }) {
  const dock = useCanvasDockPanel();
  useLayoutEffect(() => { panel = dock; });
  const [surface, setSurface] = useState(start);
  const [nodes, setNodes] = useState([CARD]);
  useLayoutEffect(() => { board = { surface, setSurface, setNodes }; });
  const [selected, setSelected] = useState<string[]>([]);
  const flowRef = useRef({ fitView, getZoom: () => 1 });
  const flowWrapRef = useRef<HTMLDivElement>(null);
  return <CanvasTestValues
    board={{ nodes, setSelectedIds: setSelected, flowRef, flowWrapRef } as never}
    boardState={{ surface, setSurface, surfaceOrigin: null, title: 'Plan', phoneViewport: false, presentMode: false, drawingMode: false, setInspectorFocus: noop, openNodePanel, revealObjectRef: { current: noop } } as never}
    sessionState={{ ...dock, brainDock: { side: 'left' } } as never}
    host={{ hostSurfaces: (hosted === 'chat' ? { chat: <p>host chat</p> } : hosted ? { graph: <p>host board</p>, knowledge: <p>host knowledge</p> } : undefined) as never }}
    runtime={{ effectiveSelectedIds: selected, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
    actions={{ handlers: {} as never }}
    chat={{ brainDockDrawn: false } as never}
  ><Actions selected={selected}><CanvasStageRegion />{hosted && <CanvasDockContent />}</Actions></CanvasTestValues>;
}

const toolbar = () => screen.queryByLabelText('Selection actions');
const focusFromOutline = () => {
  act(() => panel.setDockPanel('outline'));
  const button = screen.getByRole('button', { name: 'Focus Launch checklist' });
  button.focus();
  fireEvent.click(button);
};

beforeEach(() => {
  fitView.mockClear(); openNodePanel.mockClear(); watching.clear();
  width = 1040;
  drawn.ids = ['n1'];
  vi.stubGlobal('ResizeObserver', class { constructor(run: () => void) { this.run = run; } run: () => void; observe(target: Element) { if (target.classList.contains('react-flow')) watching.add(this.run); } unobserve() {} disconnect() { watching.delete(this.run); } });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => width);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each(['graph', 'knowledge'])('regression: Focus in the outline gives the side panel to the Board, with the card framed (from %s)', (start) => {
  render(<Canvas start={start} />);
  focusFromOutline();
  expect(screen.queryByRole('complementary', { name: 'Accessible canvas outline' })).toBeNull();
  expect(screen.getByRole('region', { name: 'Board' })).toContainElement(screen.getByTestId('page-frame'));
  expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: 'n1' }] }));
  // The board's own box now shows the card: nothing may open over it.
  expect(openNodePanel).not.toHaveBeenCalled();
});

it('regression: the card is framed again when the board takes the panel\'s size, until the person does something', () => {
  render(<Canvas />);
  focusFromOutline();
  fitView.mockClear();
  act(() => resize());
  expect(fitView).not.toHaveBeenCalled();
  width = 490;
  act(() => resize());
  expect(fitView).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(document.body);
  width = 600;
  act(() => resize());
  expect(fitView).toHaveBeenCalledTimes(1);
});

it('regression: a second reveal ends the first: the board keeps one card in view, the last one asked for', () => {
  render(<Canvas />);
  act(() => reveal('n1'));
  act(() => reveal('n2'));
  fitView.mockClear();
  width = 490;
  act(() => resize());
  expect(fitView).toHaveBeenCalledTimes(1);
  expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: 'n2' }] }));
});

it('regression: the selection toolbar is in the Board\'s own frame, and goes with it when a dock or a card takes the panel', () => {
  render(<Canvas />);
  focusFromOutline();
  expect(screen.getAllByLabelText('Selection actions')).toHaveLength(1);
  expect(within(screen.getByTestId('canvas-board-frame')).getByLabelText('Selection actions')).toBeInTheDocument();
  act(() => panel.setDockPanel('files'));
  expect(toolbar()).toBeNull();
  act(() => panel.setOpenCardId('n1'));
  expect(screen.getByRole('region', { name: 'Launch checklist' })).toBeInTheDocument();
  expect(toolbar()).toBeNull();
  act(() => panel.setOpenCardId(null));
  expect(toolbar()).toBeInTheDocument();
});

it('regression: one thing is open in the panel: a card replaces the dock and a dock replaces the card', () => {
  render(<Canvas />);
  act(() => panel.setDockPanel('files'));
  act(() => panel.setOpenCardId('n1'));
  expect(panel.dockPanel).toBeNull();
  // The dock's own close, arriving late, does not close the card that replaced it.
  act(() => panel.closeDockPanel());
  expect(panel.openCardId).toBe('n1');
  act(() => panel.toggleDockPanel('outline'));
  expect(panel.openCardId).toBeNull();
  expect(panel.dockPanel).toBe('outline');
});

it('regression: a flat board the host draws keeps the toolbar on the stage, and a reveal leaves the dock beside it open', () => {
  render(<Canvas hosted />);
  act(() => panel.setDockPanel('files'));
  act(() => reveal('n1'));
  expect(panel.dockPanel).toBe('files');
  expect(screen.getAllByLabelText('Selection actions')).toHaveLength(1);
  expect(screen.getByTestId('canvas-board-frame')).not.toContainElement(toolbar());
});

it('regression: the keyboard goes from the outline to the card, and the card is still framed at the panel\'s size', async () => {
  render(<Canvas />);
  focusFromOutline();
  await waitFor(() => expect(screen.getByTestId('card-n1')).toHaveFocus());
  fitView.mockClear();
  width = 490;
  act(() => resize());
  expect(fitView).toHaveBeenCalledTimes(1);
});

it('regression: the keyboard goes to the board\'s frame while the card is not drawn', async () => {
  drawn.ids = [];
  render(<Canvas />);
  focusFromOutline();
  await waitFor(() => expect(screen.getByTestId('canvas-board-frame')).toHaveFocus());
});

it('regression: a key pressed before the card is framed starts from the card', () => {
  fitView.mockReturnValueOnce(new Promise<boolean>(() => undefined));
  render(<Canvas />);
  focusFromOutline();
  expect(document.body).toHaveFocus();
  fireEvent.keyDown(document.body, { key: 'Tab' });
  expect(screen.getByTestId('card-n1')).toHaveFocus();
});

it('regression: a reveal leaves the keyboard where it is when nothing closed under it', async () => {
  render(<><input aria-label="Prompt" /><Canvas /></>);
  screen.getByLabelText('Prompt').focus();
  await act(async () => reveal('n1'));
  expect(screen.getByLabelText('Prompt')).toHaveFocus();
});

it('regression: the canvas takes its following with it', () => {
  const added = vi.spyOn(window, 'addEventListener');
  const removed = vi.spyOn(window, 'removeEventListener');
  const actsOf = (spy: typeof added | typeof removed) => spy.mock.calls.filter(([type, , capture]) => ['pointerdown', 'wheel', 'keydown'].includes(type) && capture === true).length;
  const { unmount } = render(<Canvas />);
  act(() => reveal('n1'));
  expect(watching.size).toBe(1);
  const before = actsOf(added) - actsOf(removed);
  unmount();
  expect(watching.size).toBe(0);
  expect(before).toBeGreaterThanOrEqual(3);
  expect(actsOf(added) - actsOf(removed)).toBe(0);
});

it('regression: a reveal in one canvas does not end the following of another', () => {
  render(<Canvas />);
  const first = reveal;
  render(<Canvas />);
  // Taken before either acts: a canvas that renders again hands out its own.
  const second = reveal;
  act(() => first('n1'));
  act(() => second('n1'));
  expect(watching.size).toBe(2);
});

it('regression: an open card is still open when the World is left and entered again', () => {
  render(<Canvas start="graph" />);
  act(() => panel.setOpenCardId('n1'));
  act(() => board.setSurface('page'));
  expect(screen.queryByRole('region', { name: 'Launch checklist' })).toBeNull();
  act(() => board.setSurface('graph'));
  expect(screen.getByRole('region', { name: 'Launch checklist' })).toBeInTheDocument();
});

it('regression: undoing the delete of an open card brings back the card, not its panel', () => {
  render(<Canvas />);
  act(() => panel.setOpenCardId('n1'));
  act(() => board.setNodes([]));
  expect(panel.openCardId).toBeNull();
  act(() => board.setNodes([CARD]));
  expect(screen.queryByRole('region', { name: 'Launch checklist' })).toBeNull();
});

it('regression: Focus leaves hosted chat for the World board without covering the card', () => {
  render(<Canvas start="chat" hosted="chat" />);
  focusFromOutline();
  expect(board.surface).toBe('graph');
  expect(panel.dockPanel).toBeNull();
  expect(openNodePanel).not.toHaveBeenCalled();
});

it('regression: Focus in the outline beside a flat board selects the card, shows the board and frames the card', () => {
  render(<Canvas start="knowledge" hosted />);
  focusFromOutline();
  expect(board.surface).toBe('graph');
  expect(toolbar()).toHaveTextContent('1 selected');
  expect(fitView).toHaveBeenLastCalledWith(expect.objectContaining({ nodes: [{ id: 'n1' }] }));
  expect(openNodePanel).toHaveBeenCalledWith('n1', 'config', expect.anything());
  expect(panel.dockPanel).toBe('outline');
});
