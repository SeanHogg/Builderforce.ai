// @vitest-environment jsdom
/** A whole World taken out as a GLB and brought in again on the import page, through the real engine: what it says, and what it asks of the host. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { GROUND, object } from '../stage/world/build/buildHand.test-util';
import { arrangePlan } from '../stage/world/worldFile/arrangePlan';
import { arranger, GREY_PAINT, PLAN, worldHere, worldPlaces } from '../stage/world/worldFile/worldFile.test-util';
import { GREY_PALETTE, RailHost, type RailState } from './railFixture';
import { button, chooseFile, press } from './railDriver.test-util';
import { exportRoom } from './roomExport';
import { ROOM_DESIGNER_LABELS_EN as words, type RoomDesignerPorts, type RoomSurroundings } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));
vi.mock('../stage/world/worldFile/arrangePlan', async (importOriginal) => {
    const real = await importOriginal<typeof import('../stage/world/worldFile/arrangePlan')>();
    return { ...real, arrangePlan: vi.fn(real.arrangePlan) };
});
afterEach(cleanup);

const HOST: RoomDesignerPorts = { upload: async () => null, download: () => undefined };

/** The file of a World whose plan stood one step further along. */
async function worldFile(change: Partial<RoomSurroundings> = {}): Promise<File> {
    const { one } = GROUND, places = worldPlaces().map((row) => (row.id === PLAN ? object(PLAN, row.title, one.x - 3, one.z + 1, {}, { landmark: 'card' }) : row));
    const { data } = await exportRoom({
        design: roomLayoutDesign('standup'), scope: { kind: 'world' }, name: 'HQ', pieceNames: new Map(), palette: GREY_PALETTE, readModel: undefined,
        around: { ...worldHere({ places }), ...change, paint: GREY_PAINT },
    }, new AbortController().signal, () => undefined);
    return new File([data], 'my-world.glb');
}

async function bring(file: File, surroundings: RoomSurroundings) {
    const state: { current: RailState | null } = { current: null };
    const rail = (around: RoomSurroundings) => <RailHost initial={roomLayoutDesign('kitchen')} ports={HOST} surroundings={around} state={state} />;
    const { rerender } = render(rail(surroundings));
    press(words.uploadModel);
    chooseFile(words.uploadModel, file);
    return { page: await screen.findByTestId('world-arrangement', undefined, { timeout: 10_000 }), design: () => state.current!.design, change: (around: RoomSurroundings) => rerender(rail(around)) };
}

it('regression: the page says what the file holds and what will change, and hands it to the host as one plan', async () => {
    const arrange = arranger(), { page, design } = await bring(await worldFile(), worldHere({ arrange }));
    expect(await within(page).findByText('Objects: 1')).toBeTruthy();
    expect(page.textContent).toContain('Towns, kiosks and landmarks: 3. Sessions: 3. Objects: 2.');
    expect(arrange.apply).not.toHaveBeenCalled();
    press(words.arrangeApply);
    expect(await within(page).findByText(words.arrangeDone)).toBeTruthy();
    expect(arrange.apply).toHaveBeenCalledOnce();
    const [plan, name] = arrange.apply.mock.calls[0]!;
    expect(name).toBe('my-world');
    expect(plan.objects.moves.map(({ id }) => id)).toEqual([PLAN]);
    expect(plan.steps).toEqual([]);
    // The office is a choice of its own.
    expect(design()).toEqual(roomLayoutDesign('kitchen'));
    expect(button(words.importOffice)).toBeTruthy();
}, 20_000);

it('regression: who may not change the workspace is told so, and nothing is asked of the host', async () => {
    const arrange = arranger(false), { page } = await bring(await worldFile(), worldHere({ arrange }));
    expect(within(page).getByText(words.arrangeRefused)).toBeTruthy();
    expect(within(page).queryByRole('button')).toBeNull();
    expect(arrange.apply).not.toHaveBeenCalled();
}, 20_000);

it('regression: what is not here any more is listed, and what the host could not do is listed after', async () => {
    const arrange = arranger(), here = worldHere({ arrange });
    arrange.apply.mockResolvedValueOnce({ done: true, left: [{ part: 'thing', id: 'town:make', name: 'Make', why: 'refused' }] });
    const { page } = await bring(await worldFile(), { ...here, places: here.places.filter(({ id }) => id !== 'canvas:insights'), sessions: { ...here.sessions!, list: here.sessions!.list.slice(0, 2) } });
    // Neither stood anywhere but where it was designed, so the session alone is told of.
    expect(await within(page).findByText(`Old: ${words.arrangeWhy.goneSession}`)).toBeTruthy();
    fireEvent.click(button(words.arrangeApply));
    expect(await within(page).findByText(`Make: ${words.arrangeWhy.refused}`)).toBeTruthy();
}, 20_000);

it('regression: once an Undo took it back the page shows the plan again, ready to be applied again', async () => {
    const arrange = arranger(), stop = vi.fn();
    let undo = () => undefined as void;
    arrange.apply.mockResolvedValueOnce({ done: true, left: [], undone: (listener) => { undo = listener; return stop; } });
    const { page } = await bring(await worldFile(), worldHere({ arrange }));
    fireEvent.click(await within(page).findByRole('button', { name: words.arrangeApply }));
    expect(await within(page).findByText(words.arrangeDone)).toBeTruthy();
    expect(within(page).queryByRole('button', { name: words.arrangeApply })).toBeNull();

    act(() => undo());
    expect(within(page).queryByText(words.arrangeDone)).toBeNull();
    expect(within(page).getByText('Objects: 1')).toBeTruthy();
    expect(stop).toHaveBeenCalledOnce();
    fireEvent.click(within(page).getByRole('button', { name: words.arrangeApply }));
    expect(await within(page).findByText(words.arrangeDone)).toBeTruthy();
    expect(arrange.apply).toHaveBeenCalledTimes(2);
}, 20_000);

it('regression: the plan is made again once the changes of the World have settled, not for each of them', async () => {
    const arrange = arranger(), { page, change } = await bring(await worldFile(), worldHere({ arrange }));
    await within(page).findByText('Objects: 1');
    const planned = vi.mocked(arrangePlan);
    planned.mockClear();
    const changes = Array.from({ length: 5 }, () => worldHere({ arrange }));
    for (const one of changes) change(one);
    expect(planned).not.toHaveBeenCalled();
    await waitFor(() => expect(planned).toHaveBeenCalled(), { timeout: 5_000 });
    expect(planned).toHaveBeenCalledOnce();
    expect(planned.mock.calls[0]![0]).toBe(changes.at(-1));
}, 20_000);

describe('the repository paths in the ids of moved buildings and districts', () => {
    const MOVED = { 'building:app/src/pay.ts': { x: 40, z: -60, w: 1, d: 1 } };
    /** The export page with the whole World chosen, and what was saved from it. */
    async function exporting(things: Record<string, { x: number; z: number; w: number; d: number }>) {
        const saved: string[] = [], saveFile = (data: ArrayBuffer) => { saved.push(new TextDecoder().decode(data)); };
        render(<RailHost initial={roomLayoutDesign('standup')} ports={{ ...HOST, saveFile }} surroundings={worldHere({ layout: { things } })} state={{ current: null }} />);
        press(words.exportModel);
        fireEvent.click(screen.getByLabelText(words.exportWorld));
        const save = async () => {
            press(words.exportPrepare);
            fireEvent.click(await screen.findByRole('button', { name: words.exportSave }, { timeout: 10_000 }));
            return saved.at(-1)!;
        };
        return { save };
    }

    it('regression: are told of before the file is written, and are in it as the person leaves it', async () => {
        const { save } = await exporting(MOVED);
        expect(screen.getByText(words.exportCityHint)).toBeTruthy();
        expect(screen.getByLabelText<HTMLInputElement>(words.exportWithoutCity).checked).toBe(false);
        expect(await save()).toContain('app/src/pay.ts');
    }, 20_000);

    it('regression: are not in the file when the person leaves the places out, and the page says so', async () => {
        const { save } = await exporting(MOVED);
        fireEvent.click(screen.getByLabelText(words.exportWithoutCity));
        expect(await save()).not.toContain('app/src');
        expect(screen.getByText('Places of moved code buildings and districts: 1')).toBeTruthy();
    }, 20_000);

    it('regression: are not spoken of where none was moved', async () => {
        await exporting({});
        expect(screen.queryByText(words.exportCityHint)).toBeNull();
        expect(screen.queryByLabelText(words.exportWithoutCity)).toBeNull();
    });
});

it('regression: a World that could not be arranged says so, and the button stays', async () => {
    const arrange = arranger(), { page } = await bring(await worldFile(), worldHere({ arrange }));
    arrange.apply.mockResolvedValueOnce({ done: false, left: [] });
    fireEvent.click(await within(page).findByRole('button', { name: words.arrangeApply }));
    expect(await within(page).findByText(words.arrangeFailed)).toBeTruthy();
    await waitFor(() => expect(button(words.arrangeApply)).toBeTruthy());
}, 20_000);

it('regression: where nothing could be done the page says what was refused', async () => {
    const arrange = arranger(), { page } = await bring(await worldFile(), worldHere({ arrange }));
    arrange.apply.mockResolvedValueOnce({ done: false, left: [{ part: 'thing', id: 'town:make', name: 'Make', why: 'refused' }] });
    fireEvent.click(await within(page).findByRole('button', { name: words.arrangeApply }));
    expect(await within(page).findByText(words.arrangeFailed)).toBeTruthy();
    expect(within(page).getByText(`Make: ${words.arrangeWhy.refused}`)).toBeTruthy();
}, 20_000);
