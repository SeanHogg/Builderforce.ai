import { describe, expect, it } from 'vitest';
import * as FileCabinetModule from './FileCabinet';
import {
    BODY_AT, DRAWER_FRONTS, FILE_CABINET_SIZES, FILE_CABINET_TOP, FOLDER_STACK, HANDLES, OPEN_DRAWER_AT, OPEN_FRONT_AT,
    PAD_AT, SHEETS,
} from './FileCabinet';
import type { Triple } from './landmarkSites';

/** The landmark envelope: a 6×6 footprint centred on the origin, ground at y = 0, at most 5 tall. */
const HALF_FOOTPRINT = 3;
const MAX_HEIGHT = 5;

/** Asserts a box of `size` at each of `at` stays inside the envelope; `turned` boxes use their half-diagonal on x/z. */
function expectInside(name: string, size: Readonly<Triple>, at: readonly Triple[], turned = false) {
    const [w, h, d] = size;
    const reachX = turned ? Math.hypot(w, d) / 2 : w / 2;
    const reachZ = turned ? Math.hypot(w, d) / 2 : d / 2;
    for (const [x, y, z] of at) {
        expect(Math.abs(x) + reachX, `${name} x`).toBeLessThanOrEqual(HALF_FOOTPRINT);
        expect(Math.abs(z) + reachZ, `${name} z`).toBeLessThanOrEqual(HALF_FOOTPRINT);
        expect(y - h / 2, `${name} floor`).toBeGreaterThanOrEqual(0);
        expect(y + h / 2, `${name} top`).toBeLessThanOrEqual(MAX_HEIGHT);
    }
}

describe('the file cabinet layout', () => {
    it('keeps every part inside the 6×6×5 envelope', () => {
        const S = FILE_CABINET_SIZES;
        expectInside('pad', S.pad, [PAD_AT]);
        expectInside('body', S.body, [BODY_AT]);
        expectInside('drawer fronts', S.front, [...DRAWER_FRONTS, OPEN_FRONT_AT]);
        expectInside('open drawer', S.drawer, [OPEN_DRAWER_AT]);
        expectInside('handles', S.handle, HANDLES);
        expectInside('sheets', S.sheet, SHEETS);
        expectInside('folders', S.folder, FOLDER_STACK, true);
        expect(FILE_CABINET_TOP).toBeLessThanOrEqual(MAX_HEIGHT);
    });

    it('has three drawers, each with a handle, and the open one slides out past the cabinet face', () => {
        expect(DRAWER_FRONTS).toHaveLength(2);
        expect(HANDLES).toHaveLength(3);
        const bodyFront = BODY_AT[2] + FILE_CABINET_SIZES.body[2] / 2;
        expect(OPEN_FRONT_AT[2]).toBeGreaterThan(bodyFront + FILE_CABINET_SIZES.drawer[2] / 2);
    });

    it('stands the sheets up out of the open drawer and the folders on the pad', () => {
        const drawerTop = OPEN_DRAWER_AT[1] + FILE_CABINET_SIZES.drawer[1] / 2;
        for (const [, y] of SHEETS) expect(y + FILE_CABINET_SIZES.sheet[1] / 2).toBeGreaterThan(drawerTop);
        const padTop = PAD_AT[1] + FILE_CABINET_SIZES.pad[1] / 2;
        expect(FOLDER_STACK[0][1] - FILE_CABINET_SIZES.folder[1] / 2).toBeCloseTo(padTop);
    });

    it('regression: the Files landmark is a function component exported as FileCabinet', () => {
        expect(typeof FileCabinetModule.FileCabinet).toBe('function');
        expect(FileCabinetModule.FileCabinet.name).toBe('FileCabinet');
    });
});
