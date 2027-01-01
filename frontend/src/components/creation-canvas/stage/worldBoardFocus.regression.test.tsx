// @vitest-environment jsdom
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';

/*
 * regression: "Focus" in the outline selected an object nobody could see: the outline itself, or the surface open in the World's side
 * panel, stayed over it. Real here: who owns the panel, the reveal, the outline, the stage region and the selection toolbar.
 */
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('../canvasLazyPanels', () => ({
  EnvironmentsPanel: () => null,
  // The World: a handle for each object standing on its ground, and its ONE object panel.
  CanvasWorldSurface: ({ objectView, places }: CanvasWorldSurfaceProps) => <div data-testid="world">
    {places?.filter((place) => place.object).map((place) => <button key={place.id} type="button" data-handle={place.id} data-testid={place.id}>{place.title}</button>)}
    {objectView && <section aria-label={objectView.title}><header><button type="button" onClick={objectView.onClose}>Close panel</button></header>{objectView.body}</section>}
  </div>,
}));
vi.mock('../stage/CanvasBoardNotices', () => ({ CanvasFrameFocusBar: () => null, CanvasIntakeNotices: () => null, CanvasLargeSessionNotice: () => null, CanvasLoadingSkeleton: () => null }));
vi.mock('../stage/CanvasDrawingToolbar', () => ({ CanvasDrawingToolbar: () => null }));
vi.mock('../stage/CanvasPresentBar', () => ({ CanvasPresentBar: () => null }));
vi.mock('../regions/CanvasObjectPanelRegion', () => ({ CanvasObjectPanelRegion: () => null }));
// The stage's routing is guarded by its own tests: here it hands the World the open surface, as it does (`useSurfacePanelView`).
vi.mock('../stage/CanvasSurfaceStage', async () => {
  const { BoardAgentWorld } = await import('./BoardAgentWorld');
  const { useCanvasSurfaceSlice } = await import('../canvasBoardSlices');
  const { useWorldOnStage } = await import('./useWorldOnStage');
  return {
    CanvasSurfaceStage: () => {
      const { surface } = useCanvasSurfaceSlice();
      const ideas = { title: 'Ideas', body: <p>the list</p>, onClose: () => undefined, running: false, runnable: false };
      return useWorldOnStage() ? <BoardAgentWorld reading="room" background={false} projectId={null} {...(surface === 'ideas' && { objectView: ideas })} /> : null;
    },
  };
});

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasDockContent } = await import('./CanvasDockContent');
const { CanvasStageRegion } = await import('../regions/CanvasStageRegion');
const { WorldToolsMenu } = await import('../worldBoard/WorldToolsMenu');
const { useCanvasDockPanel } = await import('../hooks/useCanvasDockPanel');
const { useCanvasFiles } = await import('../hooks/useCanvasFiles');
const { CanvasActionsValueProvider } = await import('../canvasActionsContext');

const noop = () => undefined;
const CARD = { id: 'n1', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Launch checklist' } };
const focusObjects = vi.fn();
const openNodePanel = vi.fn();
const setInspectorFocus = vi.fn();
const pendingFocusRef = { current: null as string | null };
const worldCameraRef = { current: null as { focusObjects: typeof focusObjects } | null };
let panel: ReturnType<typeof useCanvasDockPanel>;
let reveal: (nodeId: string) => void;
let board: { surface: string; selected: string[]; setSelected: (ids: string[]) => void; setSurface: (surface: string) => void; setNodes: (nodes: typeof CARD[]) => void };

/** The session's real files hook, so "Focus" runs the real reveal. */
function Actions({ children }: { children: ReactNode }) {
  const files = useCanvasFiles({ exportArtifact: async () => '' });
  useLayoutEffect(() => { reveal = files.revealObject; });
  return <CanvasActionsValueProvider value={{
    files, intake: {}, interaction: {}, brain: { brainDockReserved: 0, brainSurface: {} }, view: { renderThreeDCard: () => <p>card face</p> },
    editing: { focusSelection: noop, duplicateSelection: noop, alignSelection: noop, frameSelection: noop, togglePlacementLock: noop, toggleHidden: noop, deleteSelection: noop },
  } as never}>{children}</CanvasActionsValueProvider>;
}

/** `tools`: the bar's Tools menu is open too, where the actions on a selection are. */
function Canvas({ start = 'room', hostedChat = false, tools = false }: { start?: string; hostedChat?: boolean; tools?: boolean }) {
  const dock = useCanvasDockPanel();
  const toolsButton = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { panel = dock; });
  const [surface, setSurface] = useState(start);
  const [nodes, setNodes] = useState([CARD]);
  const [selected, setSelected] = useState<string[]>([]);
  useLayoutEffect(() => { board = { surface, selected, setSelected, setSurface, setNodes }; });
  return <CanvasTestValues
    board={{ nodes, setSelectedIds: setSelected, worldCameraRef } as never}
    boardState={{ surface, setSurface, surfaceOrigin: null, title: 'Plan', phoneViewport: false, presentMode: false, drawingMode: false, setInspectorFocus, openNodePanel, revealObjectRef: { current: noop }, pendingFocusRef } as never}
    sessionState={{ ...dock, brainDock: { side: 'left' } } as never}
    host={{ hostSurfaces: (hostedChat ? { chat: <p>host chat</p> } : undefined) as never }}
    runtime={{ effectiveSelectedIds: selected, sessionApp: { apps: [], selectApp: noop, startNewApp: noop } } as never}
    actions={{ handlers: {} as never }}
    chat={{ brainDockDrawn: false } as never}
  ><Actions><CanvasStageRegion />{hostedChat && <CanvasDockContent />}{tools && <WorldToolsMenu open ground anchorRef={toolsButton} onClose={noop} />}</Actions></CanvasTestValues>;
}

const toolbar = () => screen.queryByLabelText('Selection actions');
const focusFromOutline = () => {
  act(() => panel.setDockPanel('outline'));
  const button = screen.getByRole('button', { name: 'Focus Launch checklist' });
  button.focus();
  fireEvent.click(button);
};

beforeEach(() => { vi.clearAllMocks(); pendingFocusRef.current = null; worldCameraRef.current = { focusObjects }; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it.each(['room', 'knowledge', 'ideas'])('regression: Focus in the outline clears the side panel and frames the object on the ground (from %s)', (start) => {
  render(<Canvas start={start} />);
  focusFromOutline();
  expect(screen.queryByRole('complementary', { name: 'Accessible canvas outline' })).toBeNull();
  expect(panel.dockPanel).toBeNull();
  expect(screen.queryByRole('region', { name: 'Ideas' })).toBeNull();
  // A reading of the World is left as it is; a surface open over the ground is stepped out of.
  expect(board.surface).toBe(start === 'knowledge' ? 'knowledge' : 'room');
  expect(board.selected).toEqual(['n1']);
  expect(focusObjects).toHaveBeenLastCalledWith(['n1']);
  // Nothing may open over the object: its settings close.
  expect(openNodePanel).not.toHaveBeenCalled();
  expect(setInspectorFocus).toHaveBeenLastCalledWith(null);
});

it('regression: a second reveal replaces the first while the ground is not up yet: the World opens at the last one asked for', () => {
  worldCameraRef.current = null;
  render(<Canvas />);
  act(() => reveal('n1'));
  act(() => reveal('n2'));
  expect(pendingFocusRef.current).toBe('n2');
  expect(board.selected).toEqual(['n2']);
});

it('regression: the selection toolbar is drawn once over the ground, and goes while a surface is open over it', () => {
  render(<Canvas tools />);
  act(() => board.setSelected(['n1', 'n2']));
  expect(screen.getAllByLabelText('Selection actions')).toHaveLength(1);
  expect(within(toolbar()!).getByText('2 selected')).toBeInTheDocument();
  act(() => board.setSurface('ideas'));
  expect(screen.getByRole('region', { name: 'Ideas' })).toBeInTheDocument();
  expect(toolbar()).toBeNull();
  act(() => board.setSurface('room'));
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

it('regression: the keyboard goes from the outline to the object on the ground', async () => {
  render(<Canvas />);
  focusFromOutline();
  await waitFor(() => expect(screen.getByTestId('object:n1')).toHaveFocus());
});

it('regression: a reveal leaves the keyboard where it is when nothing closed under it', () => {
  vi.useFakeTimers();
  render(<><input aria-label="Prompt" /><Canvas /></>);
  screen.getByLabelText('Prompt').focus();
  act(() => reveal('n1'));
  act(() => { vi.runAllTimers(); });
  expect(screen.getByLabelText('Prompt')).toHaveFocus();
});

it('regression: an open card is still open when the World is left and entered again', () => {
  render(<Canvas />);
  act(() => panel.setOpenCardId('n1'));
  // An object opened with no origin is drawn on its own, not in the World.
  act(() => board.setSurface('page'));
  expect(screen.queryByRole('region', { name: 'Launch checklist' })).toBeNull();
  act(() => board.setSurface('room'));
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

it('regression: Focus leaves hosted chat for the World without covering the object', () => {
  render(<Canvas start="chat" hostedChat />);
  focusFromOutline();
  expect(board.surface).toBe('room');
  expect(panel.dockPanel).toBeNull();
  expect(openNodePanel).not.toHaveBeenCalled();
});
