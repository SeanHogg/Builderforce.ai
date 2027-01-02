// @vitest-environment jsdom
/** The names at the objects' feet: read while the object is large enough, never one over another, the selected object's first. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Projector } from '@builderforce/stage3d/kit';
import { U } from '../../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../../anchor/stageBus';
import { setPlacedSigns } from '../../signs/placedSigns';
import { FAINT } from '../faint';
import { fieldObjects } from '../fieldObjects';
import { FieldPreview } from '../fieldPreview';
import { MOST_NAMES, ObjectNameTags } from './ObjectNames';

/** 10 px per design unit. */
const projector = {
    width: 1600, height: 900, key: 'k', pxPerWorld: 10 / U,
    project(x: number, _y: number, z: number, out: Float64Array) { out[0] = (x / U) * 10; out[1] = (z / U) * 10; return true; },
} as Projector;
const bus = { projector, invalidate: vi.fn(), onFrame: () => () => undefined } as unknown as StageBus;
const row = (id: string, x: number, z: number, over: object = {}) => ({ id, title: id, landmark: 'card' as const, object: { x, z, width: 6, depth: 4, ...over } });

function shown(rows: ReturnType<typeof row>[], selected: string[] = []) {
    cleanup();
    const objects = [...fieldObjects(rows).values()];
    const { container } = render(<ObjectNameTags bus={bus} objects={objects} selected={selected} preview={new FieldPreview(() => undefined)} />);
    return [...container.querySelectorAll<HTMLElement>('[data-name-of]')].filter((el) => !el.hidden);
}
const ids = (els: HTMLElement[]) => els.map((el) => el.dataset.nameOf);

beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(20);
});
afterEach(() => { cleanup(); setPlacedSigns(bus, []); vi.restoreAllMocks(); });

it('regression: an object is named at the front edge of its platform, and one too small to read is not', () => {
    const [name, ...more] = shown([row('near', 40, 20), row('small', 100, 20, { width: 3 })]);
    expect(more).toEqual([]);
    expect(name!.dataset.nameOf).toBe('near');
    expect([name!.style.left, name!.style.top]).toEqual(['400px', '240px']);
});

it('regression: two names never cover each other, and the selected object keeps its own', () => {
    const rows = [row('a', 40, 20), row('b', 42, 20), row('c', 80, 20)];
    expect(ids(shown(rows))).toEqual(['a', 'c']);
    expect(ids(shown(rows, ['b']))).toEqual(['b', 'c']);
});

it('a locked object says so, and a name past the stage\'s edge is not drawn', () => {
    const names = shown([row('held', 40, 20, { locked: true }), row('away', 400, 20)]);
    expect(names.map((el) => el.textContent)).toEqual(['◆ held']);
});

const large = Array.from({ length: 200 }, (_, i) => row(`o${i}`, 5 + (i % 15) * 10, 3 + Math.floor(i / 15) * 6));

it('regression: a large board shows no more names than can be read', () => {
    expect(shown(large)).toHaveLength(MOST_NAMES);
});

it('regression: a name keeps off the signs of the World, which do not count against how many names are shown', () => {
    setPlacedSigns(bus, [{ x: 400, y: 245, h: 40, half: 60 }]);
    expect(ids(shown([row('under', 40, 20), row('clear', 80, 20)]))).toEqual(['clear']);
    setPlacedSigns(bus, Array.from({ length: 30 }, () => ({ x: -500, y: -500, h: 10, half: 10 })));
    expect(shown(large)).toHaveLength(MOST_NAMES);
});

it('regression: the name of a hidden object on show is as faint as the object', () => {
    const [hidden, plain] = shown([row('hidden', 40, 20, { hidden: true }), row('plain', 80, 20)]);
    expect([hidden!.style.opacity, plain!.style.opacity]).toEqual([String(FAINT), '1']);
});
