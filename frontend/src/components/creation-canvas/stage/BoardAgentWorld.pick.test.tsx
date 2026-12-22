// @vitest-environment jsdom
/**
 * The ONE picked piece (mockup `ui.piece`, M:3097 / M:4405 / M:4567): the World's Design mode and its Room design tab work on the
 * same piece. A piece picked on stage (`WorldRoom.onPick`) is the tab's selected piece, and one the tab picks is the stage's.
 */
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addRoomFurniture, defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { WorldRoom } from '@builderforce/knowledge-graph-view';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import { useRoomPieceSelection } from '../room/roomPieceSelection';

const seen = vi.hoisted(() => ({ room: undefined as WorldRoom | undefined, select: undefined as ((id: string | null) => void) | undefined }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
/** The tab's side of the selection, rendered where the World renders its Room design tab (inside the providers). */
function TabProbe() {
  const piece = useRoomPieceSelection();
  seen.select = piece.select;
  return <output data-testid="tab-piece">{piece.id ?? 'none'}</output>;
}
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ room }: { room?: WorldRoom }) => { seen.room = room; return <TabProbe />; },
}));

const { BoardAgentWorld } = await import('./BoardAgentWorld');
const { design: furnished, furniture: desk } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
const roomObject = { id: 'room-1', data: { kind: 'room', title: 'HQ', roomDesign: furnished, roomLayout: furnished.layout, activatedAt: '2026-12-01T00:00:00.000Z' } };

function renderWorld() {
  render(
    <CanvasTestValues runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never} boardState={{ setSurface: vi.fn() }} sessionState={{ setDockPanel: vi.fn() }} controls={{ connectedAccountGate: vi.fn() }} actions={{ handlers: {} as never }}>
      <CanvasBoardBridgeProvider value={{ objects: [roomObject], edits: { patch: vi.fn(), remove: vi.fn(), add: vi.fn() } } as never}>
        <BoardAgentWorld reading="room" projectId={35} />
      </CanvasBoardBridgeProvider>
    </CanvasTestValues>,
  );
}

describe('the World and its Room design tab share one picked piece', () => {
  it('regression: a piece picked in the World is the Room design tab\'s selected piece; a click on nothing lets go', () => {
    renderWorld();
    expect(seen.room?.picked).toBeNull();
    act(() => seen.room!.onPick!(desk.id));
    expect(screen.getByTestId('tab-piece').textContent).toBe(desk.id);
    act(() => seen.room!.onPick!(null));
    expect(screen.getByTestId('tab-piece').textContent).toBe('none');
  });

  it('regression: a piece the tab picks is the World\'s picked piece', () => {
    renderWorld();
    act(() => seen.select!(desk.id));
    expect(seen.room?.picked).toBe(desk.id);
  });
});
