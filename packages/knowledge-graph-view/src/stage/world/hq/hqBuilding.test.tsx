// @vitest-environment jsdom
/** The HQ as a building: which floors, walls and pieces are drawn for what a person looks at, and which pieces they can go into. */
import { Fragment } from 'react';
import { cleanup, render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { visibleRoomFurniture, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomFurnitureLayerProps, RoomPalette } from '@builderforce/stage3d';
import { building } from '../../../roomDesigner/buildingFixture';
import type { RoomPlaceInView, RoomView } from '../../../roomDesigner/roomView';
import { AGENT_WORLD_COPY_EN as copy } from '../../../viewSpec/agentWorldCopy';
import type { WorldRoom } from '../../../viewSpec/agentWorldTypes';
import type { HandleTag } from '../../interaction/affordances';
import { barActions, routeOf } from '../../interaction/affordances';
import { target } from '../../interaction/targetFixture';
import type { PartProps } from '../landmarks/parts';
import { HqRoom } from './HqRoom';

/** What each drawn piece tells the interaction layer about itself, by its name. */
const tags = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../../interaction/affordances', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../interaction/affordances')>();
    return { ...real, handleTag: (tag: HandleTag) => { tags.set(tag.name, tag); return real.handleTag(tag); } };
});
// There is no WebGL here: a part and a piece are elements that say what they are.
vi.mock('../landmarks/parts', () => ({
    Part: ({ shape: [, ...size], at = [0, 0, 0] }: PartProps) => <i data-part data-width={size[0]} data-depth={size[2]} data-top={Math.round((at[1] + size[1]! / 2) * 100) / 100} />,
}));
vi.mock('@builderforce/stage3d', async (importOriginal) => ({
    ...await importOriginal<typeof import('@builderforce/stage3d')>(),
    RoomFurnitureLayer: ({ design, designing }: RoomFurnitureLayerProps) => <>{visibleRoomFurniture(design).map(({ id, position }) => {
        const body = <b data-piece={id} data-height={Math.round(position[1] * 100) / 100} />;
        return designing ? <designing.Grip key={id} itemId={id}>{body}</designing.Grip> : <Fragment key={id}>{body}</Fragment>;
    })}</>,
}));

beforeEach(() => {
    tags.clear();
    // With no WebGL root the three.js elements are unknown tags to React: its warnings are not under test.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    return () => { vi.restoreAllMocks(); };
});

interface Look extends Partial<RoomPlaceInView> { design?: CanvasRoomDesign; designing?: boolean; /** The host keeps no place in the building. */ viewless?: boolean }

function draw({ design = building(), designing = false, viewless = false, level, inside = null }: Look = {}) {
    cleanup();
    tags.clear();
    const enter = vi.fn();
    const view: RoomView = { level, inside, showLevel: vi.fn(), enter };
    const room: WorldRoom = { design, onChange: vi.fn(), pieceName: ({ id }) => id, ...(viewless ? {} : { view }) };
    const { container } = render(<HqRoom colors={{ roomFloor: '#808080', worldWall: '#909090' }} palette={{} as RoomPalette} room={room} designing={designing}
        furnitureCopy={copy.furniture} modelCopy={copy} wrapShell={(shell) => <section>{shell}</section>} />);
    const all = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)];
    return {
        enter,
        /** The ground storey's floor and walls are drawn. */
        ground: all('section [data-part]').length > 0,
        /** The heights the other storeys' floors are at. */
        floors: all('[data-part]').filter((part) => !part.closest('section')).map((part) => Number(part.dataset.top)),
        slabs: all('[data-part]').filter((part) => !part.closest('section')),
        pieces: all('[data-piece]').map((piece) => piece.dataset.piece),
        heightOf: (id: string) => Number(all(`[data-piece="${id}"]`)[0]!.dataset.height),
        /** What a person can do to a piece where it stands; null when it is scenery. */
        actions: (id: string) => { const tag = tags.get(id) as HandleTag | undefined; return tag ? barActions(target(tag.kind, { tag }), {}) : null; },
        goInto: (id: string) => { const tag = tags.get(id) as HandleTag; routeOf('enter', target(tag.kind, { tag }), {})!(); },
    };
}

describe('the floors, walls and pieces on show', () => {
    it('are all of them for the whole building, each level\'s floor at its own height and as large as the room', () => {
        const { ground, floors, slabs, pieces } = draw();
        expect(ground).toBe(true);
        expect(floors).toEqual([-3, 3]);
        for (const { dataset } of slabs) expect([dataset.width, dataset.depth]).toEqual(['12', '10']);
        expect(pieces).toEqual(['desk', 'lamp', 'plant', 'sofa', 'shelf', 'chair']);
    });

    it('a piece upstairs stands on the floor that is drawn there', () => {
        const { heightOf, floors } = draw({ level: 'upstairs' });
        expect(floors).toContain(heightOf('chair'));
    });

    it('from the ground floor, nothing above it', () => {
        const { ground, floors, pieces } = draw({ level: null });
        expect(ground).toBe(true);
        expect(floors).toEqual([-3]);
        expect(pieces).toEqual(['desk', 'lamp', 'plant', 'sofa', 'shelf']);
    });

    it('from the cellar, neither the ground floor nor its walls, which would cover it', () => {
        const { ground, floors, pieces } = draw({ level: 'cellar' });
        expect(ground).toBe(false);
        expect(floors).toEqual([-3]);
        expect(pieces).toEqual(['shelf']);
    });

    it('inside a piece, that piece and what it holds, and no building', () => {
        const { ground, floors, pieces } = draw({ inside: 'desk' });
        expect(ground).toBe(false);
        expect(floors).toEqual([]);
        expect(pieces).toEqual(['desk', 'lamp', 'plant']);
    });

    it('a hidden layer hides its pieces and what stands on them', () => {
        const design = building({ layers: [{ id: 'work', name: 'Work', visible: false, locked: false }] });
        const hidden = { ...design, furniture: design.furniture.map((item) => (item.id === 'desk' ? { ...item, layerId: 'work' } : item)) };
        expect(draw({ design: hidden }).pieces).toEqual(['sofa', 'shelf', 'chair']);
    });
});

describe('going into a piece', () => {
    it('is offered on a piece that holds others, and on no other, and can move neither', () => {
        const drawn = draw();
        expect(drawn.actions('desk')).toEqual(['enter']);
        expect(drawn.actions('lamp')).toEqual(['enter']);
        expect(drawn.actions('plant')).toBeNull();
        expect(drawn.actions('sofa')).toBeNull();
        drawn.goInto('desk');
        expect(drawn.enter).toHaveBeenCalledWith('desk');
    });

    it('is not offered on the piece a person is in, but on the next one in it', () => {
        const drawn = draw({ inside: 'desk' });
        expect(drawn.actions('desk')).toBeNull();
        drawn.goInto('lamp');
        expect(drawn.enter).toHaveBeenCalledWith('lamp');
    });

    it('comes beside Turn and Remove in Design mode, where an empty piece has those alone', () => {
        const drawn = draw({ designing: true });
        expect(drawn.actions('desk')).toEqual(['enter', 'turnLeft', 'turnRight', 'remove']);
        expect(drawn.actions('sofa')).toEqual(['turnLeft', 'turnRight', 'remove']);
        drawn.goInto('desk');
        expect(drawn.enter).toHaveBeenCalledWith('desk');
    });

    it('is still possible in Design mode when the piece itself is locked or a newer version saved the room', () => {
        const locked = building({ layers: [{ id: 'fixed', name: 'Fixed', visible: true, locked: true }] });
        locked.furniture = locked.furniture.map((item) => (item.id === 'desk' ? { ...item, layerId: 'fixed' } : item));
        expect(draw({ design: locked, designing: true }).actions('desk')).toEqual(['enter']);
        expect(draw({ design: building({ schemaVersion: 99 }), designing: true }).actions('desk')).toEqual(['enter']);
    });

    it('is not offered by a host that keeps no place in the building', () => {
        expect(draw({ viewless: true }).actions('desk')).toBeNull();
    });
});
