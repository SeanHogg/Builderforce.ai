// @vitest-environment jsdom
/** The levels and layers of the Room design tab: the storeys a person stacks, and the pieces they hide and lock together. */
import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MAX_ROOM_LAYERS, MAX_ROOM_LEVELS, addRoomLayer, addRoomLevel, roomLayoutDesign, visibleRoomFurniture, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { building } from './buildingFixture';
import { button, choose, input, isOff, openRail, press, type } from './railDriver.test-util';
import { ROOM_DESIGNER_LABELS_EN as words } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));

const levels = () => within(screen.getByTestId('room-levels'));
const layers = () => within(screen.getByTestId('room-layers'));
/** The storeys as listed, from the top down. */
const storeys = () => levels().getAllByRole('listitem').map((row) => within(row).queryByRole<HTMLInputElement>('textbox')?.value ?? words.ground);
const floorOf = (design: CanvasRoomDesign, id: string) => design.levels!.find((level) => level.id === id)!.elevation;

/** The fixture's building with one more storey on top. */
const tall = () => building({ levels: [...building().levels!, { id: 'attic', name: 'Attic', elevation: 6, height: 3 }] });

describe('levels', () => {
    it('are added on top of the building and under it, and the World shows the new one', () => {
        const { now } = openRail(roomLayoutDesign('standup'));
        press(words.addLevel);
        press(words.addLevel);
        const top = now().design.levels!.find(({ name }) => name === 'Level 3')!;
        expect(now().level).toBe(top.id);
        press(words.addBasement);
        expect(storeys()).toEqual(['Level 3', 'Level 2', words.ground, 'Basement 1']);
        expect(now().level).toBe(now().design.levels!.find(({ name }) => name === 'Basement 1')!.id);
    });

    it('take the name a person typed once they leave the field, and keep the old one when it was emptied', () => {
        const { now } = openRail(building());
        const names = () => now().design.levels!.map(({ name }) => name);
        type('Name of Upstairs', 'Offices');
        expect(names()).toEqual(['Cellar', 'Upstairs']);
        fireEvent.blur(input('Name of Upstairs'));
        expect(names()).toEqual(['Cellar', 'Offices']);
        type('Name of Offices', '  ');
        fireEvent.blur(input('Name of Offices'));
        expect(names()).toEqual(['Cellar', 'Offices']);
        expect(input('Name of Offices').value).toBe('Offices');
    });

    it('change places with the one above, but never with the ground', () => {
        openRail(tall());
        expect(storeys()).toEqual(['Attic', 'Upstairs', words.ground, 'Cellar']);
        press('Move Upstairs up');
        expect(storeys()).toEqual(['Upstairs', 'Attic', words.ground, 'Cellar']);
        expect(isOff(button('Move Upstairs up'))).toBe(true);
        expect(isOff(button('Move Attic down'))).toBe(true);
        press('Move Attic down');
        expect(storeys()).toEqual(['Upstairs', 'Attic', words.ground, 'Cellar']);
    });

    it('a storey made higher lifts the one over it, and nothing under it', () => {
        const { now } = openRail(tall());
        const row = levels().getAllByRole('listitem')[1]!;
        fireEvent.change(within(row).getByLabelText(words.levelHeight), { target: { value: '4' } });
        const { design } = now();
        expect(design.levels!.find(({ id }) => id === 'upstairs')!.height).toBe(4);
        expect([floorOf(design, 'attic'), floorOf(design, 'upstairs'), floorOf(design, 'cellar')]).toEqual([7, 3, -3]);
    });

    it('cannot be deleted while a piece stands there, and the panel says how many do', () => {
        const { now, pick } = openRail(building());
        const row = () => within(levels().getAllByRole('listitem')[0]!);
        expect(isOff(button('Delete Upstairs'))).toBe(true);
        expect(row().getByText('Pieces still on this level: 1. Move them to another level first.')).toBeTruthy();
        pick('chair');
        choose(words.level, '');
        press('Delete Upstairs');
        expect(storeys()).toEqual([words.ground, 'Cellar']);
        expect(now().design.furniture.some(({ id }) => id === 'chair')).toBe(true);
    });

    it('regression: deleting a level waits in the shared danger fold, closed, with its name and why it is off in words', () => {
        openRail(building());
        const fold = button('Delete Upstairs').closest('details')!;
        expect(fold.open).toBe(false);
        expect(fold.matches('.bf-iconbar__danger[data-block]')).toBe(true);
        expect(fold.querySelector('summary')!.textContent).toBe(words.danger);
        expect(fold.textContent).toContain('Pieces still on this level: 1.');
        press('Delete Upstairs');
        expect(storeys()).toContain('Upstairs');
    });

    it('Show shows one storey in the World, and pressed again the whole building', () => {
        const { now } = openRail(building());
        press('Show Upstairs');
        expect(now().level).toBe('upstairs');
        expect(button('Show Upstairs').getAttribute('aria-pressed')).toBe('true');
        press(`Show ${words.ground}`);
        expect(now().level).toBeNull();
        expect(button('Show Upstairs').getAttribute('aria-pressed')).toBe('false');
        press(`Show ${words.ground}`);
        expect(now().level).toBeUndefined();
    });

    it('a building with as many as it may have says so, and gets no more', () => {
        let full = roomLayoutDesign('standup');
        for (let n = 0; n < MAX_ROOM_LEVELS; n++) full = addRoomLevel(full, { name: `Storey ${n}` })!.design;
        const { now } = openRail(full);
        // By title: working out the role of every control of 64 storeys is slow.
        fireEvent.click(screen.getByTitle(words.addLevel));
        expect(screen.getByText(words.noMore).getAttribute('role')).toBe('alert');
        expect(now().design).toBe(full);
    });
});

describe('"there is no room for more"', () => {
    const fullOfLevels = () => {
        let design = roomLayoutDesign('standup');
        for (let n = 0; n < MAX_ROOM_LEVELS; n++) design = addRoomLevel(design, { name: `Part ${n}` })!.design;
        return design;
    };
    const fullOfLayers = () => {
        let design = roomLayoutDesign('standup');
        for (let n = 0; n < MAX_ROOM_LAYERS; n++) design = addRoomLayer(design, `Part ${n}`)!.design;
        return design;
    };

    it.each([
        ['level', 'levels', words.addLevel, MAX_ROOM_LEVELS, fullOfLevels],
        ['layer', 'layers', words.addLayer, MAX_ROOM_LAYERS, fullOfLayers],
    ] as const)('regression: goes once a %s is deleted, and then there is room for one', (_what, list, add, most, full) => {
        const { now } = openRail(full());
        // By title and text, as above: roles are slow with this many rows.
        fireEvent.click(screen.getByTitle(add));
        expect(screen.getByText(words.noMore)).toBeTruthy();
        fireEvent.click(screen.getByText('Delete Part 3'));
        expect(now().design[list]).toHaveLength(most - 1);
        expect(screen.queryByText(words.noMore)).toBeNull();
        fireEvent.click(screen.getByTitle(add));
        expect(now().design[list]).toHaveLength(most);
        expect(screen.queryByText(words.noMore)).toBeNull();
    });
});

describe('layers', () => {
    /** The fixture's building with its desk, and so what stands on it, on the layer "Work". */
    const layered = (over: { visible?: boolean; locked?: boolean } = {}) => {
        const base = building({ layers: [{ id: 'work', name: 'Work', visible: true, locked: false, ...over }] });
        return { ...base, furniture: base.furniture.map((item) => (item.id === 'desk' ? { ...item, layerId: 'work' } : item)) };
    };

    it('a new one is shown and unlocked, and a piece can be put on it', () => {
        const { now, piece } = openRail(building(), { picked: 'sofa' });
        expect(layers().getByText(words.layersHint)).toBeTruthy();
        press(words.addLayer);
        expect(now().design.layers).toMatchObject([{ name: 'Layer 1', visible: true, locked: false }]);
        choose(words.layer, now().design.layers![0]!.id);
        expect(piece('sofa').layerId).toBe(now().design.layers![0]!.id);
    });

    it('hiding one takes its pieces and what stands on them out of sight, and showing it brings them back', () => {
        const { now } = openRail(layered());
        const seen = () => visibleRoomFurniture(now().design).map(({ id }) => id);
        press('Show Work');
        expect(seen()).toEqual(['sofa', 'shelf', 'chair']);
        expect(now().design.furniture).toHaveLength(6);
        press('Show Work');
        expect(seen()).toEqual(['desk', 'lamp', 'plant', 'sofa', 'shelf', 'chair']);
    });

    it('locking one keeps its pieces, and what stands on them, from being removed, moved or replaced', () => {
        const { now } = openRail(layered(), { picked: 'lamp' });
        expect(isOff(button(words.remove))).toBe(false);
        press('Lock Work');
        expect(screen.getByText(words.pieceLocked)).toBeTruthy();
        expect(isOff(button(words.remove))).toBe(true);
        expect(input(words.elevation).disabled).toBe(true);
        expect(screen.getByText(words.presetsLocked)).toBeTruthy();
        expect(isOff(button(words.layout.kitchen))).toBe(true);
        press('Lock Work');
        expect(screen.queryByText(words.pieceLocked)).toBeNull();
        press(words.remove);
        expect(now().design.furniture.some(({ id }) => id === 'lamp')).toBe(false);
    });

    it('a locked one cannot be deleted; unlocked and deleted, its pieces stay where they are', () => {
        const { now, piece } = openRail(layered({ locked: true }));
        const before = piece('desk').position;
        expect(isOff(button('Delete Work'))).toBe(true);
        expect(layers().getByText(words.layerIsLocked)).toBeTruthy();
        press('Lock Work');
        press('Delete Work');
        expect(layers().queryByRole('listitem')).toBeNull();
        expect(now().design.furniture).toHaveLength(6);
        expect(piece('desk').position).toEqual(before);
        expect(piece('desk').layerId).toBeUndefined();
    });
});
