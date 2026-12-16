// @vitest-environment jsdom
/**
 * The World and the Room designer it hosts render together, and both read the board's room. The World reads it ONCE and
 * provides it (`RoomDesignProvider`), so the board's room objects are parsed once per render, not once per consumer.
 */
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addRoomFurniture, defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { useRoomDesign, type RoomDesignState } from '../room/useRoomDesign';
import { roomDesignObjectsOf } from '@/lib/canvas/roomDesigns';
import { BoardAgentWorld } from './BoardAgentWorld';

const seen = vi.hoisted(() => ({ designer: undefined as RoomDesignState | undefined }));
vi.mock('@/lib/canvas/roomDesigns', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/canvas/roomDesigns')>();
  return { ...real, roomDesignObjectsOf: vi.fn(real.roomDesignObjectsOf) };
});
vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
// The World hosts the Room designer it is handed: the stand-in renders it, as the real World's room panel does.
vi.mock('../canvasLazyPanels', () => ({
  CanvasWorldSurface: ({ roomDesigner }: CanvasWorldSurfaceProps) => <>{roomDesigner}</>,
}));

function RoomDesigner() {
  seen.designer = useRoomDesign();
  return null;
}

const { design: furnished, furniture: desk } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
const roomObject = { id: 'room-1', data: { kind: 'room', title: 'Boardroom', roomDesign: furnished, roomLayout: furnished.layout, activatedAt: '2026-12-01T00:00:00.000Z' } };

beforeEach(() => {
  seen.designer = undefined;
  vi.mocked(roomDesignObjectsOf).mockClear();
});

describe('the board room read by the World and the Room designer it hosts', () => {
  it('regression: the board\'s room objects are parsed once for both, and the designer reads the World\'s state', () => {
    const patch = vi.fn();
    render(
      <CanvasTestValues runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never} boardState={{ setSurface: vi.fn() }} sessionState={{ setDockPanel: vi.fn() }} controls={{ connectedAccountGate: vi.fn() }} actions={{ handlers: {} as never }}>
        <CanvasBoardBridgeProvider value={{ objects: [roomObject], edits: { patch, remove: vi.fn(), add: vi.fn() } } as never}>
          <BoardAgentWorld reading="room" projectId={35} roomDesigner={<RoomDesigner />} />
        </CanvasBoardBridgeProvider>
      </CanvasTestValues>,
    );
    expect(vi.mocked(roomDesignObjectsOf)).toHaveBeenCalledTimes(1);
    expect(seen.designer?.design.furniture.some((item) => item.id === desk.id)).toBe(true);
    expect(seen.designer?.editable).toBe(true);
    seen.designer!.change(furnished);
    expect(patch).toHaveBeenCalledWith('room-1', { roomDesign: furnished, roomLayout: furnished.layout });
  });

  it('regression: a Room designer with no World round it still reads the room itself', () => {
    render(
      <CanvasBoardBridgeProvider value={{ objects: [roomObject], edits: null } as never}>
        <RoomDesigner />
      </CanvasBoardBridgeProvider>,
    );
    expect(vi.mocked(roomDesignObjectsOf)).toHaveBeenCalledTimes(1);
    expect(seen.designer?.design.furniture.some((item) => item.id === desk.id)).toBe(true);
    expect(seen.designer?.editable).toBe(false);
  });
});
