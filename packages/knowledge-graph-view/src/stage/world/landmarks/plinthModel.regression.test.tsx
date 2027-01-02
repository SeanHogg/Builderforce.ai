// @vitest-environment jsdom
/** A 3D model that is a file stands on its plinth as that file; one without a file is the design's drone. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomFurnitureModelArgs } from '@builderforce/stage3d';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import type { AgentWorldRow, WorldRoom } from '../../../viewSpec/agentWorldTypes';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import type { LandmarkProps } from './types';

const seen = vi.hoisted(() => ({ read: null as unknown, asked: [] as unknown[], drawn: [] as unknown[], props: [] as unknown[] }));
vi.mock('@builderforce/stage3d', async (importOriginal) => ({
    ...await importOriginal<typeof import('@builderforce/stage3d')>(),
    useUploadedModel: (...args: unknown[]) => { seen.asked.push(args); return seen.read; },
    uploadedModelRenderer: () => (args: unknown) => { seen.drawn.push(args); return null; },
}));
vi.mock('../idleLoop', () => ({ useIdleLoop: () => undefined }));
vi.mock('./parts', async (importOriginal) => ({
    ...await importOriginal<typeof import('./parts')>(), Plinth: () => <i data-testid="plinth" />, Part: () => <i data-testid="drone" />, Repeat: () => null,
}));

import { ModelPlinth } from './ModelPlinth';
import { PLINTH_ROOM, plinthScale } from './PlinthModel';
import { landmarkTones } from './landmarkTones';
import { WorldLandmarks } from './WorldLandmarks';

const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, '#59636f'])) as ThemeColors;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, '#59636f'])) as WorldColors;
const file = { url: 'blob:page/1', format: 'glb' } as const;
const readModel = async () => new ArrayBuffer(0);
const row = (model?: AgentWorldRow['model']): AgentWorldRow => ({ id: 'object:m1', title: 'Tower', landmark: 'model', ...(model && { model }) });

/** The World's landmarks over these rows, for a host with this room. */
function stand(rows: AgentWorldRow[], room: Partial<WorldRoom> = { readModel }) {
    const site = { places: rows, openPlace: vi.fn(), pickPlace: vi.fn(), room: { design: defaultCanvasRoomDesign(), ...room } } as unknown as WorkspaceSiteValue;
    return render(<WorkspaceSiteContext.Provider value={site}>
        <WorldLandmarks {...{ colors, world, reducedMotion: true } as unknown as Parameters<typeof WorldLandmarks>[0]} />
    </WorkspaceSiteContext.Provider>);
}

beforeEach(() => {
    seen.read = null;
    seen.asked.length = 0;
    seen.drawn.length = 0;
    // With no WebGL root the three.js elements are unknown tags to React: its warnings are not under test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('a 3D model in the World', () => {
    it('regression: stands as its own file, read with the host\'s reader, at the size of its plinth', () => {
        seen.read = { model: { report: { size: [20, 40, 20] } } };
        const { queryByTestId } = stand([row(file)]);
        expect(seen.asked).toContainEqual([readModel, file]);
        const drawn = seen.drawn.at(-1) as RoomFurnitureModelArgs;
        expect(drawn.model).toEqual(file);
        expect(drawn.scale).toEqual(Array(3).fill(plinthScale([20, 40, 20])));
        expect(queryByTestId('plinth')).not.toBeNull();
        expect(queryByTestId('drone')).toBeNull();
    });

    it.each([
        ['one without a file', [row()], { readModel }],
        ['a host that cannot read files', [row(file)], { readModel: undefined }],
    ])('is the design\'s drone for %s', (_case, rows, room) => {
        const { queryByTestId } = stand(rows, room as Partial<WorldRoom>);
        expect(queryByTestId('drone')).not.toBeNull();
        expect(seen.drawn).toEqual([]);
    });

    it('puts what stands on it on top of the plinth, not inside it', () => {
        const props: LandmarkProps = { tones: landmarkTones(colors, world), motion: false, busy: false, standing: <b data-testid="own" /> };
        const { getByTestId } = render(<ModelPlinth {...props} />);
        expect(getByTestId('own').parentElement!.getAttribute('position')).toBe('0,1,0');
    });
});

describe('plinthScale', () => {
    it.each<[string, [number, number, number]]>([['tall', [1, 50, 1]], ['wide', [30, 1, 40]], ['tiny', [0.01, 0.02, 0.01]]])('fills the room over the plinth and stays inside it: %s', (_shape, size) => {
        const scale = plinthScale(size);
        const [across, height] = [Math.hypot(size[0], size[2]) * scale, size[1] * scale];
        expect(across).toBeLessThanOrEqual(PLINTH_ROOM.across + 1e-9);
        expect(height).toBeLessThanOrEqual(PLINTH_ROOM.height + 1e-9);
        expect(Math.max(across / PLINTH_ROOM.across, height / PLINTH_ROOM.height)).toBeCloseTo(1);
    });

    it('leaves a model of no size as it is', () => {
        expect(plinthScale([0, 0, 0])).toBe(1);
    });
});
