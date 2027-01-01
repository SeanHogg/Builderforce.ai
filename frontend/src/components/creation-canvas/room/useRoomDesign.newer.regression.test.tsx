// @vitest-environment jsdom
/** A room a newer version of the app saved holds fields this one cannot read, so it is shown and never written back. */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import { useRoomDesign } from './useRoomDesign';

function read(schemaVersion: number) {
  const edits = { patch: vi.fn(), add: vi.fn(), remove: vi.fn() };
  const room = { id: 'room-1', data: { kind: 'room', title: 'Room', roomDesign: { ...defaultCanvasRoomDesign(), schemaVersion }, activatedAt: '2026-12-01T00:00:00.000Z' } };
  const wrapper = ({ children }: { children: ReactNode }) =>
    <CanvasBoardBridgeProvider value={{ objects: [room], edits } as never}>{children}</CanvasBoardBridgeProvider>;
  return { edits, state: renderHook(() => useRoomDesign(), { wrapper }).result.current };
}

it('regression: neither an edit nor a layout is written over a newer room, and another room can still be chosen', () => {
  const { edits, state } = read(99);
  expect(state.design.schemaVersion).toBe(99);
  state.change(roomLayoutDesign('kitchen'));
  state.applyPreset('boardroom');
  expect(edits.patch).not.toHaveBeenCalled();
  expect(edits.add).not.toHaveBeenCalled();
  state.choose('room-2');
  expect(edits.patch).toHaveBeenCalledWith('room-2', { activatedAt: expect.any(String) });
});

it('a room of a known version is written as before', () => {
  const { edits, state } = read(1);
  const next = roomLayoutDesign('kitchen');
  state.change(next);
  expect(edits.patch).toHaveBeenCalledWith('room-1', { roomDesign: next, roomLayout: 'kitchen' });
});
