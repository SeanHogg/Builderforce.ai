// @vitest-environment jsdom
/** The picked piece's panel: going into it, nesting it, where and how big it is, whom it belongs to, and what a lock leaves of it. */
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { roomPieceWorldTransform, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { building, piece as made } from './buildingFixture';
import { button, choose, input, isOff, openRail, press, select, type } from './railDriver.test-util';
import { ROOM_DESIGNER_LABELS_EN as words, type RoomBindingLists } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));
afterEach(() => { vi.restoreAllMocks(); });

const has = (name: string) => screen.queryByRole('button', { name }) !== null;
const options = (label: string) => [...select(label).options].map((option) => option.textContent);
/** The fixture's building with its desk, and so what stands on it, on a locked layer. */
const lockedDesk = (): CanvasRoomDesign => {
    const base = building({ layers: [{ id: 'fixed', name: 'Fixed', visible: true, locked: true }] });
    return { ...base, furniture: base.furniture.map((item) => (item.id === 'desk' ? { ...item, layerId: 'fixed' } : item)) };
};
/** Where a piece really stands, rounded to the millimetre. */
const standing = (design: CanvasRoomDesign, id: string) => {
    const { position, yaw } = roomPieceWorldTransform(design, id)!;
    return [...position, yaw].map((value) => Math.round(value * 1000) / 1000 + 0);
};

describe('going in', () => {
    it('is offered for a piece that holds others and that a person is not in yet', () => {
        const { now, pick } = openRail(building(), { picked: 'sofa' });
        expect(has(words.enter)).toBe(false);
        pick('desk');
        press(words.enter);
        expect(now().inside).toBe('desk');
        expect(has(words.enter)).toBe(false);
    });

    it('a piece added from inside another is put in it, and one added on a level stands there', () => {
        const { now } = openRail(building(), { picked: 'desk' });
        press(words.enter);
        fireEvent.click(screen.getByTestId('room-add-stool'));
        expect(now().design.furniture.at(-1)).toMatchObject({ kind: 'stool', parentId: 'desk' });
        press('Show Upstairs');
        fireEvent.click(screen.getByTestId('room-add-rug'));
        const rug = now().design.furniture.at(-1)!;
        expect(rug).toMatchObject({ kind: 'rug', levelId: 'upstairs' });
        expect(rug.parentId).toBeUndefined();
    });
});

describe('putting a piece inside another', () => {
    it('keeps it exactly where it stands, and so does taking it out', () => {
        const { now, piece } = openRail(building(), { picked: 'sofa' });
        const before = standing(now().design, 'sofa');
        press(words.putInside);
        expect(document.activeElement).toBe(select(words.inside));
        choose(words.inside, 'desk');
        expect(piece('sofa').parentId).toBe('desk');
        expect(standing(now().design, 'sofa')).toEqual(before);
        press(words.takeOut);
        expect(piece('sofa').parentId).toBeUndefined();
        expect(standing(now().design, 'sofa')).toEqual(before);
        expect(has(words.takeOut)).toBe(false);
    });

    it('never offers the piece itself or what is already inside it', () => {
        openRail(building(), { picked: 'desk' });
        expect(options(words.inside)).toEqual([words.notInside, 'Sofa', 'Shelf', 'Chair']);
    });

    it('leaves its level to the piece it is in', () => {
        const { pick } = openRail(building(), { picked: 'desk' });
        expect(select(words.level).disabled).toBe(false);
        pick('lamp');
        expect(select(words.level).disabled).toBe(true);
        expect(screen.getByText(words.levelOfParent)).toBeTruthy();
    });

    it('says why when that is too many inside one another, and changes nothing', () => {
        // Nine plants, each in the one before: the last is as deep as a piece may be.
        const chain = Array.from({ length: 9 }, (_, n) => made(`p${n}`, { kind: 'plant', ...(n ? { parentId: `p${n - 1}` } : {}) }));
        const design = building({ furniture: [...chain, made('sofa', { kind: 'sofa' })] });
        const { now, pick } = openRail(design, { picked: 'sofa' });
        choose(words.inside, 'p8');
        expect(screen.getByRole('alert').textContent).toBe(words.nesting['too-deep']);
        expect(now().design).toBe(design);
        // The refusal was the sofa's.
        pick('p0');
        expect(screen.queryByRole('alert')).toBeNull();
    });
});

describe('a piece on a locked layer', () => {
    it('regression: takes nothing in, and says that it is locked', () => {
        const design = lockedDesk();
        const { now } = openRail(design, { picked: 'sofa' });
        // The lamp is on no layer itself: it stands on the locked desk.
        for (const locked of ['desk', 'lamp']) {
            choose(words.inside, locked);
            expect(screen.getByRole('alert').textContent).toBe(words.pieceLocked);
            expect(now().design).toBe(design);
        }
        choose(words.inside, 'shelf');
        expect(screen.queryByRole('alert')).toBeNull();
        expect(now().design.furniture.find(({ id }) => id === 'sofa')!.parentId).toBe('shelf');
    });

    it('regression: a piece added from inside it stands in the room, where the person is taken to see it', () => {
        const { now } = openRail(lockedDesk(), { picked: 'desk' });
        press(words.enter);
        expect(now().inside).toBe('desk');
        fireEvent.click(screen.getByTestId('room-add-stool'));
        const stool = now().design.furniture.at(-1)!;
        expect(stool.kind).toBe('stool');
        expect(stool.parentId).toBeUndefined();
        expect(now().inside).toBeNull();
    });
});

describe('the address of its picture', () => {
    const poster = (imageUrl?: string) => building({ furniture: [made('poster', { kind: 'poster', position: [0, 1.6, -4.9], ...(imageUrl ? { imageUrl } : {}) })] });
    const address = 'https://files.example/plan.png';

    it('regression: can be typed a letter at a time, and is stored once it is finished', () => {
        const design = poster();
        const { now, piece } = openRail(design, { picked: 'poster' });
        for (const typed of ['h', 'https:', address]) {
            type(words.image, typed);
            expect(input(words.image).value).toBe(typed);
            expect(now().design).toBe(design);
        }
        fireEvent.blur(input(words.image));
        expect(piece('poster').imageUrl).toBe(address);
        type(words.image, '');
        fireEvent.keyDown(input(words.image), { key: 'Enter' });
        expect(piece('poster').imageUrl).toBeUndefined();
    });

    it.each(['http://files.example/plan.png', 'javascript:alert(1)', 'plan.png'])('regression: %s is refused, says so, and stays to be corrected', (unsafe) => {
        const design = poster(address);
        const { now } = openRail(design, { picked: 'poster' });
        type(words.image, unsafe);
        expect(screen.queryByRole('alert')).toBeNull();
        fireEvent.keyDown(input(words.image), { key: 'Enter' });
        expect(screen.getByRole('alert').textContent).toBe(words.imageRefused);
        expect(input(words.image).value).toBe(unsafe);
        expect(now().design).toBe(design);
        type(words.image, address);
        expect(screen.queryByRole('alert')).toBeNull();
    });
});

describe('where it is and how big', () => {
    it('measures the height from the floor of its level, and turns it in degrees', () => {
        const { now, pick } = openRail(building(), { picked: 'lamp' });
        expect(input(words.elevation).value).toBe('0.74');
        type(words.elevation, '1.5');
        expect(standing(now().design, 'lamp')[1]).toBe(1.5);
        pick('chair');
        type(words.elevation, '0.5');
        expect(standing(now().design, 'chair')[1]).toBe(3.5);
        type(words.rotation, '90');
        expect(standing(now().design, 'chair')[3]).toBe(1.571);
    });

    it('takes a side in metres', () => {
        const { piece } = openRail(building(), { picked: 'desk' });
        expect(input('Width (m)').value).toBe('1.6');
        type('Width (m)', '3.2');
        expect(piece('desk').scale).toEqual([2, 1, 1]);
    });

    it('scales all sides only once the number is finished: "2" on the way to "200" flattens nothing', () => {
        const { piece } = openRail(building(), { picked: 'desk' });
        type(words.scale, '2');
        expect(piece('desk').scale).toEqual([1, 1, 1]);
        type(words.scale, '200');
        expect(piece('desk').scale).toEqual([1, 1, 1]);
        fireEvent.keyDown(input(words.scale), { key: 'Enter' });
        expect(piece('desk').scale).toEqual([2, 2, 2]);
    });

    it('a number half typed for one piece is not the next one\'s', () => {
        const { piece, pick } = openRail(building(), { picked: 'desk' });
        type('Width (m)', '');
        pick('sofa');
        expect(input('Width (m)').value).toBe('1.9');
        expect(piece('sofa').scale).toEqual([1, 1, 1]);
    });
});

describe('whom it belongs to', () => {
    const lists: RoomBindingLists = { choices: { person: [{ id: 'u1', name: 'Ada' }], meeting: [{ id: 'm1', name: 'Weekly' }] } };
    const bound = (id: string) => building({ furniture: [made('desk', { binding: { kind: 'person', id } })] });

    it('is chosen by name and stored by kind and id, and Nobody takes it back', async () => {
        const bindings = async () => lists;
        const { piece } = openRail(building(), { picked: 'desk', ports: { bindings } });
        await screen.findByRole('option', { name: 'Weekly' });
        choose(words.belongsTo, 'meeting:m1');
        expect(piece('desk').binding).toEqual({ kind: 'meeting', id: 'm1' });
        choose(words.belongsTo, '');
        expect(piece('desk').binding).toBeUndefined();
    });

    it('still says it is taken when that person is in no list any more', async () => {
        const bindings = async () => lists;
        const { piece } = openRail(bound('left'), { picked: 'desk', ports: { bindings } });
        await screen.findByRole('option', { name: 'Ada' });
        expect(select(words.belongsTo).selectedOptions[0]!.textContent).toBe(`People: ${words.belongsToUnknown}`);
        expect(piece('desk').binding).toEqual({ kind: 'person', id: 'left' });
    });

    it('says that the lists are loading, without calling anybody unknown', () => {
        const bindings = () => new Promise<RoomBindingLists>(() => undefined);
        openRail(bound('u1'), { picked: 'desk', ports: { bindings } });
        expect(screen.getByText(words.bindingsLoading, { selector: '[role="status"]' })).toBeTruthy();
        expect(screen.queryByText(new RegExp(words.belongsToUnknown))).toBeNull();
    });

    it('says when a list is missing, and still offers the others', async () => {
        const bindings = async () => ({ ...lists, incomplete: true });
        openRail(building(), { picked: 'desk', ports: { bindings } });
        expect((await screen.findByRole('alert')).textContent).toBe(words.bindingsFailed);
        expect(options(words.belongsTo)).toEqual([words.belongsToNobody, 'Ada', 'Weekly']);
    });

    it('says when none could be loaded, and keeps whom the piece belongs to', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const bindings = async () => { throw new Error('offline'); };
        const { piece } = openRail(bound('u1'), { picked: 'desk', ports: { bindings } });
        expect((await screen.findByRole('alert')).textContent).toBe(words.bindingsFailed);
        expect(piece('desk').binding).toEqual({ kind: 'person', id: 'u1' });
    });
});

it('on a locked layer everything about it can be seen and nothing changed, but a person can still go in', async () => {
    const design = lockedDesk();
    const bindings = async (): Promise<RoomBindingLists> => ({ choices: { person: [{ id: 'u1', name: 'Ada' }] } });
    const { now } = openRail(design, { picked: 'desk', ports: { bindings } });
    await screen.findByRole('option', { name: 'Ada' });
    const panel = screen.getByRole('heading', { name: words.selected }).closest('section')!;
    const controls = [...panel.querySelectorAll('input, select, button')];
    expect(controls.length).toBeGreaterThan(8);
    expect(controls.filter((control) => !isOff(control))).toEqual([button(words.enter)]);
    press(words.rotateRight);
    expect(now().design).toBe(design);
});

it('removing it removes what is in it, and leaves nothing picked', () => {
    const { now } = openRail(building(), { picked: 'desk' });
    press(words.remove);
    expect(now().design.furniture.map(({ id }) => id)).toEqual(['sofa', 'shelf', 'chair']);
    expect(screen.getByText(words.noSelection)).toBeTruthy();
});
