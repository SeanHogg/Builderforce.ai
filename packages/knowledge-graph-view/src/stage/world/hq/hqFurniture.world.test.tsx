// @vitest-environment jsdom
/**
 * M:773: pieces stand anywhere in the world, not only in HQ. A drag that ends off the HQ floor writes the piece where it was
 * dropped (`placeRoomFurnitureInWorld`, design version 2); the picked piece is drawn with its selection ring.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
    ROOM_DESIGN_WORLD_SCHEMA_VERSION, addRoomFurniture, defaultCanvasRoomDesign, placeRoomFurnitureInWorld,
} from '@builderforce/creation-canvas-contract';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import { useRoomFurnitureTags } from './hqFurniture';

const sameFrame = { toRoom: (x: number, z: number) => [x, z] as const, floorY: () => 0.17 };

describe('furniture anywhere in the world', () => {
    it('regression: a piece dragged off the HQ floor stands where it was dropped, written once on put-down', () => {
        const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
        const onChange = vi.fn();
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange }, copy.furniture, true));
        const tag = result.current.tagOf!(furniture.id, sameFrame)!;
        act(() => { tag.moveStart?.(); tag.move?.(20, -15); });
        expect(result.current.shown.furniture.at(-1)!.position).toEqual([20, 0, -15]);
        act(() => { tag.moveEnd?.(); });
        expect(onChange).toHaveBeenCalledTimes(1);
        const written = onChange.mock.calls[0]![0];
        expect(written).toEqual(placeRoomFurnitureInWorld(design, furniture.id, 20, -15));
        expect(written.schemaVersion).toBe(ROOM_DESIGN_WORLD_SCHEMA_VERSION);
    });

    it('regression: the picked piece is drawn selected while designing', () => {
        const { design, furniture } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });
        const { result } = renderHook(() => useRoomFurnitureTags(design, { design, onChange: vi.fn() }, copy.furniture, true, furniture.id));
        expect(result.current.designing?.selectedId).toBe(furniture.id);
    });
});
