// @vitest-environment jsdom
/**
 * AE-G104: the HQ room's furniture moves in the world. Each piece carries a furniture tag whose `move` previews the drag and
 * whose put-down writes the design ONCE through the host's room writer; Turn and Remove write through the same writer; a room
 * with no writer is read-only (no tag, so Design mode draws no grip); outside Design mode no piece is tagged at all.
 */
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    ROOM_ROTATE_STEP, addRoomFurniture, defaultCanvasRoomDesign, moveRoomFurniture, type CanvasRoomDesign,
} from '@builderforce/creation-canvas-contract';
import type { StageBus } from '../../anchor/stageBus';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { DesignGrips } from '../../interaction/DesignGrips';
import { target } from '../../interaction/targetFixture';
import { useRoomFurnitureTags } from './hqFurniture';

const projector = { width: 800, height: 600, key: 'k', pxPerWorld: 10, project(_x: number, _y: number, _z: number, out: number[]) { out[0] = 400; out[1] = 300; return true; } } as unknown as Projector;
const bus = { projector, proxyRoot: null, onFrame: () => () => true, onSettle: () => () => true } as unknown as StageBus;
/** The piece's room frame is the ground's, one to one, in these tests; its floor stands raised, as the HQ's does. */
const FLOOR_Y = 0.17;
const sameFrame = { toRoom: (x: number, z: number) => [x, z] as const, floorY: () => FLOOR_Y };

function roomWith(): { design: CanvasRoomDesign; desk: string; screen: string } {
    const withDesk = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
    const withScreen = addRoomFurniture(withDesk.design, { kind: 'screen' });
    return { design: withScreen.design, desk: withDesk.furniture.id, screen: withScreen.furniture.id };
}

it('regression: what the tags read of a design is worked out once, not again for every piece', () => {
    const { design: room } = roomWith();
    const reads = { layers: 0 };
    const layers = [{ id: 'net', name: 'Network', visible: true, locked: true }];
    const [first, ...others] = room.furniture;
    const design = { ...room, schemaVersion: 3, furniture: [{ ...first!, layerId: 'net' }, ...others], get layers() { reads.layers += 1; return layers; } } as CanvasRoomDesign;
    const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange: vi.fn() }, copy.furniture, true));
    expect(result.current.tagOf!(first!.id, sameFrame)).toBeNull();
    const once = reads.layers;
    for (const { id } of others) expect(result.current.tagOf!(id, sameFrame)?.kind).toBe('furniture');
    expect(once).toBeGreaterThan(0);
    expect(reads.layers).toBe(once);
});

describe('regression: furniture moves through the room writer', () => {
    it('regression: dragging a furniture grip in Design mode previews the move and writes the design once, on put-down', () => {
        const { design, desk } = roomWith();
        const onChange = vi.fn();
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange, pieceName: () => 'Desk' }, copy.furniture, true));
        const tag = result.current.tagOf!(desk, sameFrame)!;
        expect(tag.kind).toBe('furniture');
        expect(tag.name).toBe('Desk');
        const piece = target('furniture', { key: tag.key, name: tag.name, tag });
        const { container } = render(<DesignGrips bus={bus} copy={copy} ports={{}} targets={[piece]} live={() => [piece]} picked={null}
            designing groundAt={() => [1, 1.5] as [number, number]} onPick={vi.fn()} />);
        const grip = container.querySelector<HTMLButtonElement>(`[data-grip="${tag.key}"]`)!;
        fireEvent.pointerDown(grip, { pointerId: 1 });
        act(() => { grip.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 })); });
        act(() => { grip.dispatchEvent(new MouseEvent('pointermove', { clientX: 6, clientY: 6 })); });
        // Mid-drag: the room draws the preview and nothing is written yet.
        expect(onChange).not.toHaveBeenCalled();
        expect(result.current.shown.furniture.find(item => item.id === desk)?.position).toEqual(moveRoomFurniture(design, desk, 1, 1.5).furniture.find(item => item.id === desk)?.position);
        act(() => { grip.dispatchEvent(new MouseEvent('pointerup')); });
        expect(onChange).toHaveBeenCalledTimes(1);
        expect(onChange).toHaveBeenCalledWith(moveRoomFurniture(design, desk, 1, 1.5));
        expect(result.current.shown).toBe(design);
    });

    it('regression: Turn and Remove write through the same writer; a wall piece offers no Turn', () => {
        const { design, desk, screen } = roomWith();
        const onChange = vi.fn();
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange }, copy.furniture, true));
        const deskTag = result.current.tagOf!(desk, sameFrame)!;
        expect(deskTag.name).toBe(copy.furniture);
        deskTag.actions!.turnRight!();
        const turned = onChange.mock.calls[0]![0] as CanvasRoomDesign;
        expect(turned.furniture.find(item => item.id === desk)!.yaw).toBeCloseTo(design.furniture.find(item => item.id === desk)!.yaw + ROOM_ROTATE_STEP);
        deskTag.actions!.remove!();
        expect((onChange.mock.calls[1]![0] as CanvasRoomDesign).furniture.some(item => item.id === desk)).toBe(false);
        const screenTag = result.current.tagOf!(screen, sameFrame)!;
        expect(screenTag.actions!.turnLeft).toBeUndefined();
        expect(screenTag.actions!.turnRight).toBeUndefined();
        expect(screenTag.actions!.remove).toBeTypeOf('function');
    });

    it('regression: a room with no writer is read-only — no tag, no grip seam', () => {
        const { design } = roomWith();
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design }, copy.furniture, true));
        expect(result.current.tagOf).toBeNull();
        expect(result.current.designing).toBeUndefined();
        const none = renderHook(() => useRoomFurnitureTags(design, undefined, copy.furniture, true));
        expect(none.result.current.tagOf).toBeNull();
    });

    it('regression: outside Design mode a writable room tags no piece — no badge, no action bar, no click-to-turn', () => {
        const { design, desk } = roomWith();
        const onChange = vi.fn();
        const { result, rerender } = renderHook(({ designing }) => useRoomFurnitureTags(design, { design, onChange }, copy.furniture, designing),
            { initialProps: { designing: false } });
        expect(result.current.tagOf).toBeNull();
        expect(result.current.designing).toBeUndefined();
        rerender({ designing: true });
        expect(result.current.tagOf!(desk, sameFrame)?.kind).toBe('furniture');
    });

    it('regression: a drag left mid-way (no put-down) is dropped when the next drag starts or Design mode ends', () => {
        const { design, desk } = roomWith();
        const onChange = vi.fn();
        const { result, rerender } = renderHook(({ designing }) => useRoomFurnitureTags(design, { design, onChange }, copy.furniture, designing),
            { initialProps: { designing: true } });
        const tag = result.current.tagOf!(desk, sameFrame)!;
        act(() => { tag.moveStart!(); tag.move!(2, 1); });
        expect(result.current.shown).not.toBe(design);
        // The grip unmounted before its pointerup: a new drag starts from the design, not from the abandoned one.
        act(() => { tag.moveStart!(); });
        expect(result.current.shown).toBe(design);
        act(() => { tag.moveEnd!(); });
        expect(onChange).not.toHaveBeenCalled();
        // Leaving Design mode mid-drag drops the preview too.
        act(() => { tag.move!(2, 1); });
        rerender({ designing: false });
        expect(result.current.shown).toBe(design);
        rerender({ designing: true });
        expect(result.current.shown).toBe(design);
    });

    it('regression: a cancelled pointer drops the drag — nothing is written — and a drag picks its ground on the raised floor', () => {
        const { design, desk } = roomWith();
        const onChange = vi.fn();
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange }, copy.furniture, true));
        const tag = result.current.tagOf!(desk, sameFrame)!;
        expect(tag.moveHeight!()).toBe(FLOOR_Y);
        const piece = target('furniture', { key: tag.key, name: tag.name, tag });
        const groundAt = vi.fn((_x: number, _y: number, _height?: number) => [1, 1.5] as [number, number]);
        const { container } = render(<DesignGrips bus={bus} copy={copy} ports={{}} targets={[piece]} live={() => [piece]} picked={null}
            designing groundAt={groundAt} onPick={vi.fn()} />);
        const grip = container.querySelector<HTMLButtonElement>(`[data-grip="${tag.key}"]`)!;
        fireEvent.pointerDown(grip, { pointerId: 1 });
        act(() => { grip.dispatchEvent(new MouseEvent('pointermove', { clientX: 5, clientY: 5 })); });
        expect(groundAt).toHaveBeenLastCalledWith(5, 5, FLOOR_Y);
        expect(result.current.shown).not.toBe(design);
        act(() => { grip.dispatchEvent(new MouseEvent('pointercancel')); });
        expect(onChange).not.toHaveBeenCalled();
        expect(result.current.shown).toBe(design);
        // The cancelled drag's listeners are gone: a later pointerup writes nothing either.
        act(() => { grip.dispatchEvent(new MouseEvent('pointerup')); });
        expect(onChange).not.toHaveBeenCalled();
    });
});
