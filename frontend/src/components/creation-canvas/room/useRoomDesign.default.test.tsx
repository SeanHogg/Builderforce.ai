// @vitest-environment jsdom
/**
 * A board with no `room` object meets in the standup room: the Agent World design's open, furnished plaza room with 2.4 walls
 * (M:1465-1474) — never the old table-only room with 4.2 walls, which drew the empty session's HQ as one closed, empty box.
 */
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { addRoomFurniture, defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import { useRoomDesign, type RoomDesignState } from './useRoomDesign';

const seen = vi.hoisted(() => ({ state: undefined as RoomDesignState | undefined }));

function Reader() {
  seen.state = useRoomDesign();
  return null;
}

describe('the room a session with no room object meets in', () => {
  it('regression: no room object reads as the furnished standup room', () => {
    render(
      <CanvasBoardBridgeProvider value={{ objects: [], edits: null } as never}>
        <Reader />
      </CanvasBoardBridgeProvider>,
    );
    expect(seen.state?.active).toBeNull();
    expect(seen.state?.design).toEqual(defaultCanvasRoomDesign());
    expect(seen.state?.design.wall.height).toBe(2.4);
    expect(seen.state?.design.furniture.some((piece) => piece.kind === 'chair')).toBe(true);
  });

  it('a saved room object still drives the room', () => {
    const { design: saved } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
    const room = { id: 'room-1', data: { kind: 'room', title: 'Room', roomDesign: saved, roomLayout: saved.layout, activatedAt: '2026-12-01T00:00:00.000Z' } };
    render(
      <CanvasBoardBridgeProvider value={{ objects: [room], edits: null } as never}>
        <Reader />
      </CanvasBoardBridgeProvider>,
    );
    expect(seen.state?.design.furniture.map((piece) => piece.id)).toEqual(saved.furniture.map((piece) => piece.id));
  });
});
