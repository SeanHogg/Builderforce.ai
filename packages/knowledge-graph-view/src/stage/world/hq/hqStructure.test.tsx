// @vitest-environment jsdom
/** The HQ room with uploaded models and a building's structure: models are drawn, locked pieces stay put, a newer room is only shown. */
import type { ReactElement } from 'react';
import { render, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import type { RoomFurnitureLayerProps, RoomPalette } from '@builderforce/stage3d';
import { building as anyBuilding, piece } from '../../../roomDesigner/buildingFixture';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { HqRoom } from './HqRoom';
import { useRoomFurnitureTags } from './hqFurniture';
import { HQ_BASE } from './hqLayout';
import { hqSeats } from './hqSeats';
import { HQ_FLOOR_HEIGHT } from './hqShell';

const layer = vi.hoisted(() => ({ props: undefined as RoomFurnitureLayerProps | undefined }));
vi.mock('@builderforce/stage3d', async (importOriginal) => ({
    ...await importOriginal<typeof import('@builderforce/stage3d')>(),
    RoomFurnitureLayer: (props: RoomFurnitureLayerProps) => { layer.props = props; return null; },
}));
vi.mock('../landmarks/parts', () => ({ Part: () => null }));

const sameFrame = { toRoom: (x: number, z: number) => [x, z] as const, floorY: () => 0 };
/** The standup room with a level above it, a locked layer and these pieces. */
const building = (furniture: RoomFurniture[], schemaVersion = 3): CanvasRoomDesign => anyBuilding({
    ...defaultCanvasRoomDesign(), schemaVersion, furniture,
    levels: [{ id: 'up', name: 'Upstairs', elevation: 4, height: 3 }], layers: [{ id: 'fixed', name: 'Fixed', visible: true, locked: true }],
});

beforeEach(() => {
    layer.props = undefined;
    // With no WebGL root the three.js elements are unknown tags to React: its warnings are not under test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    return () => { vi.restoreAllMocks(); };
});

describe('regression: uploaded models in the HQ room', () => {
    const draw = (room: WorldRoom) => render(<HqRoom colors={{ roomFloor: '#808080', worldWall: '#808080' }} palette={{} as RoomPalette} room={room} designing={false}
        furnitureCopy={copy.furniture} modelCopy={copy} />);

    it('regression: hands the furniture layer the model component, with the host\'s reader and words', () => {
        const readModel = vi.fn(async () => new ArrayBuffer(0));
        draw({ design: defaultCanvasRoomDesign(), readModel });
        const model = { url: 'https://files.example/a.glb', format: 'glb' } as const;
        const drawn = layer.props!.renderModel!({ model, paint: { color: '#808080', roughness: 1, metalness: 0 }, fallback: null, scale: [1, 1, 1], height: 1 }) as ReactElement<Record<string, unknown>>;
        expect(drawn.props).toMatchObject({ readFile: readModel, model, words: { loading: copy.modelLoading, failed: copy.modelFailed } });
    });

    it('draws the box for a host that cannot read files', () => {
        draw({ design: defaultCanvasRoomDesign() });
        expect(layer.props!.renderModel).toBeUndefined();
    });
});

describe('what Design mode may take hold of', () => {
    const tags = (design: CanvasRoomDesign) => renderHook(() => useRoomFurnitureTags(design, { design, onChange: vi.fn() }, copy.furniture, true)).result.current;

    it('leaves the pieces of a locked layer without a grip', () => {
        const { tagOf } = tags(building([piece('free'), piece('bolted', { layerId: 'fixed' })]));
        expect(tagOf!('free', sameFrame)?.kind).toBe('furniture');
        expect(tagOf!('bolted', sameFrame)).toBeNull();
    });

    it('regression: a room a newer version saved is only shown', () => {
        expect(tags(building([piece('free')], 4)).tagOf).toBeNull();
    });
});

it('seats a person on the level their chair stands on', () => {
    const [seat] = hqSeats(building([piece('chair', { kind: 'chair', levelId: 'up' })]), 2);
    expect(seat!.y).toBeCloseTo((HQ_BASE + HQ_FLOOR_HEIGHT / 2 + 4) * 2);
});
