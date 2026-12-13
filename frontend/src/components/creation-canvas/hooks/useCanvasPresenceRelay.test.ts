// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { CanvasPresenceState } from '@builderforce/creation-canvas-contract';

const recorded = vi.hoisted(() => vi.fn<(what: string, fallback: unknown, caught: unknown) => void>());
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => (caught: unknown) => { recorded(what, fallback, caught); return fallback; },
}));

const { useCanvasPresenceRelay } = await import('./useCanvasPresenceRelay');

const state = { cursor: { x: 1, y: 2 } } as unknown as CanvasPresenceState;

describe('useCanvasPresenceRelay', () => {
  it('regression: a live socket that throws on send reports the failure and falls back to false instead of swallowing it', () => {
    const failure = new Error('socket is closing');
    const socket = { readyState: WebSocket.OPEN, send: vi.fn(() => { throw failure; }) } as unknown as WebSocket;
    const sendRoom = vi.fn(() => true);
    const { result } = renderHook(() => useCanvasPresenceRelay({ current: socket }, { current: sendRoom }));
    expect(() => result.current.send(state)).not.toThrow();
    expect(socket.send).toHaveBeenCalledTimes(1);
    expect(recorded).toHaveBeenCalledWith(expect.stringContaining('presence frame'), false, failure);
    // The room relay is the fallback for a CLOSED socket, not for one that threw mid-send.
    expect(sendRoom).not.toHaveBeenCalled();
  });

  it('falls back to the guest room relay while no socket is open, without reporting anything', () => {
    recorded.mockClear();
    const sendRoom = vi.fn(() => true);
    const { result } = renderHook(() => useCanvasPresenceRelay({ current: null }, { current: sendRoom }));
    result.current.send(state);
    expect(sendRoom).toHaveBeenCalledWith(state);
    expect(recorded).not.toHaveBeenCalled();
  });
});
