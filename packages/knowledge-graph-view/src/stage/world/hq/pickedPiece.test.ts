// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { StageBus } from '../../anchor/stageBus';
import { setWorldSelected, worldSelectedOf } from '../../interaction/worldSelection';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { furnitureKey, pieceOfKey, usePickedPiece } from './pickedPiece';

const fakeBus = () => ({}) as StageBus;

function hostRoom(picked: string | null, onPick = vi.fn()): WorldRoom {
    return { design: defaultCanvasRoomDesign(), onChange: vi.fn(), picked, onPick };
}

describe('the picked piece key', () => {
    it('names a piece, and nothing for any other key', () => {
        expect(furnitureKey('desk-1')).toBe('furniture:desk-1');
        expect(pieceOfKey('furniture:desk-1')).toBe('desk-1');
        expect(pieceOfKey('agent:a1')).toBeNull();
        expect(pieceOfKey(null)).toBeNull();
    });
});

describe('usePickedPiece', () => {
    it('regression: a piece picked in the world is the Room design tab\'s picked piece; a click on nothing lets go', () => {
        const bus = fakeBus(), onPick = vi.fn();
        const { result } = renderHook(() => usePickedPiece(bus, hostRoom(null, onPick), true));
        act(() => setWorldSelected(bus, furnitureKey('desk-1')));
        expect(onPick).toHaveBeenLastCalledWith('desk-1');
        expect(result.current).toBe('desk-1');
        act(() => setWorldSelected(bus, null));
        expect(onPick).toHaveBeenLastCalledWith(null);
    });

    it('regression: a piece the tab picks (or adds) is picked in the world', () => {
        const bus = fakeBus();
        const { rerender } = renderHook(({ room }) => usePickedPiece(bus, room, true), { initialProps: { room: hostRoom(null) } });
        rerender({ room: hostRoom('sofa-1') });
        expect(worldSelectedOf(bus)).toBe('furniture:sofa-1');
        rerender({ room: hostRoom(null) });
        expect(worldSelectedOf(bus)).toBeNull();
    });

    it('leaves another object\'s pick alone when the tab lets go of its piece', () => {
        const bus = fakeBus();
        setWorldSelected(bus, 'agent:a1');
        renderHook(() => usePickedPiece(bus, hostRoom(null), true));
        expect(worldSelectedOf(bus)).toBe('agent:a1');
    });

    it('regression: a picked piece that leaves the design (an undo, a preset) is let go on both sides', () => {
        const bus = fakeBus(), onPick = vi.fn();
        const base = defaultCanvasRoomDesign();
        const piece = { id: 'desk-9', kind: 'desk' as const, position: [0, 0, 0] as [number, number, number], yaw: 0, scale: [1, 1, 1] as [number, number, number] };
        const withPiece: WorldRoom = { design: { ...base, furniture: [...base.furniture, piece] }, onChange: vi.fn(), picked: 'desk-9', onPick };
        const { rerender } = renderHook(({ room }) => usePickedPiece(bus, room, true), { initialProps: { room: withPiece } });
        expect(worldSelectedOf(bus)).toBe('furniture:desk-9');
        onPick.mockClear();
        rerender({ room: { ...withPiece, design: base } });
        expect(onPick).toHaveBeenCalledWith(null);
        expect(worldSelectedOf(bus)).toBeNull();
    });

    it('keeps a pick whose piece is still in the design when the design changes', () => {
        const bus = fakeBus(), onPick = vi.fn();
        const base = defaultCanvasRoomDesign();
        const piece = { id: 'desk-9', kind: 'desk' as const, position: [0, 0, 0] as [number, number, number], yaw: 0, scale: [1, 1, 1] as [number, number, number] };
        const room: WorldRoom = { design: { ...base, furniture: [...base.furniture, piece] }, onChange: vi.fn(), picked: 'desk-9', onPick };
        const { rerender } = renderHook(({ room: r }) => usePickedPiece(bus, r, true), { initialProps: { room } });
        onPick.mockClear();
        rerender({ room: { ...room, design: { ...room.design, floor: { ...room.design.floor, color: '#123456' } } } });
        expect(onPick).not.toHaveBeenCalledWith(null);
        expect(worldSelectedOf(bus)).toBe('furniture:desk-9');
    });

    it('picks nothing outside Design mode, and tells the host so', () => {
        const bus = fakeBus(), onPick = vi.fn();
        const { result, rerender } = renderHook(({ designing, room }) => usePickedPiece(bus, room, designing),
            { initialProps: { designing: true, room: hostRoom(null, onPick) } });
        act(() => setWorldSelected(bus, furnitureKey('desk-1')));
        rerender({ designing: false, room: hostRoom('desk-1', onPick) });
        expect(onPick).toHaveBeenLastCalledWith(null);
        expect(result.current).toBeNull();
    });
});
