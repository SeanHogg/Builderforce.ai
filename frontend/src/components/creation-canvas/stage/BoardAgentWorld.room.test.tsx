// @vitest-environment jsdom
/**
 * AE-G104: the World's HQ room is the board's room. The board hands the World the Room designer's design and its ONE writer
 * (the room node, through the board's own edit path), so a piece moved in the world's Design mode is the same board edit the
 * Room designer makes. A viewer who cannot edit the board gets the design read-only (no writer, so no grips).
 */
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addRoomFurniture, defaultCanvasRoomDesign, moveRoomFurniture } from '@builderforce/creation-canvas-contract';
import type { WorldRoom } from '@builderforce/knowledge-graph-view';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { readCanvasMediaBytes } from '@/lib/canvasMediaStore';
import { BoardAgentWorld } from './BoardAgentWorld';

const seen = vi.hoisted(() => ({ room: undefined as WorldRoom | undefined }));
// pieceName reads the real catalog: the assertion is the copy a person reads ("Desk"), not the key.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ room }: CanvasWorldSurfaceProps) => { seen.room = room; return null; },
}));

beforeEach(() => { seen.room = undefined; });

const { design: furnished, furniture: desk } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
const roomObject = { id: 'room-1', data: { kind: 'room', title: 'Boardroom', roomDesign: furnished, roomLayout: furnished.layout, activatedAt: '2026-12-01T00:00:00.000Z' } };

function renderWorld(edits: unknown) {
  render(
    <CanvasTestValues runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never} boardState={{ setSurface: vi.fn() }} sessionState={{ setDockPanel: vi.fn() }} controls={{ connectedAccountGate: vi.fn() }} actions={{ handlers: {} as never }}>
      <CanvasBoardBridgeProvider value={{ objects: [roomObject], edits } as never}>
        <BoardAgentWorld reading="room" projectId={35} />
      </CanvasBoardBridgeProvider>
    </CanvasTestValues>,
  );
}

describe('regression: the World\'s room is the board\'s room, written through the Room designer\'s writer', () => {
  it('regression: a piece moved in the World patches the active room node — the same write the Room designer makes', () => {
    const patch = vi.fn();
    renderWorld({ patch, remove: vi.fn(), add: vi.fn() });
    expect(seen.room?.design.furniture.some((item) => item.id === desk.id)).toBe(true);
    expect(seen.room?.pieceName?.(desk)).toBe('Desk');
    const moved = moveRoomFurniture(seen.room!.design, desk.id, 1, 1);
    seen.room!.onChange!(moved);
    expect(patch).toHaveBeenCalledWith('room-1', { roomDesign: moved, roomLayout: moved.layout });
  });

  it('regression: a viewer who cannot edit the board gets the room read-only — no writer, so no grips', () => {
    renderWorld(null);
    expect(seen.room?.design.furniture.some((item) => item.id === desk.id)).toBe(true);
    expect(seen.room?.onChange).toBeUndefined();
  });

  it('regression: the World can read uploaded models through the signed-in reader, so they are drawn and not shown as boxes', () => {
    renderWorld(null);
    expect(seen.room?.readModel).toBe(readCanvasMediaBytes);
  });
});
