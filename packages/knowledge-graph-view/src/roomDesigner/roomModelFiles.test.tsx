// @vitest-environment jsdom
/** 3D files in and out of the Room design tab, through the real engine: only the WebGL preview is left out. */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { RailHost, stlFile, type RailState } from './railFixture';
import { ROOM_DESIGNER_LABELS_EN as words, type RoomDesignerPorts, type RoomSurroundings } from './index';

vi.mock('./RoomModelPreview', () => ({ default: () => null }));

/** A host that keeps its files in memory. */
function host() {
    const files = new Map<string, ArrayBuffer>();
    const saved: { data: ArrayBuffer; fileName: string }[] = [];
    const ports: RoomDesignerPorts = {
        upload: async (file) => {
            const url = `https://files.example/${files.size}-${file.name}`;
            files.set(url, await file.arrayBuffer());
            return url;
        },
        download: vi.fn(),
        readModel: async (url) => files.get(url)!,
        saveFile: (data, fileName) => { saved.push({ data, fileName }); },
        bindings: async () => ({ choices: { person: [{ id: 'u1', name: 'Ada' }] } }),
    };
    return { ports, saved };
}

function open(initial: CanvasRoomDesign, ports: RoomDesignerPorts, more: { surroundings?: RoomSurroundings } = {}) {
    const state: { current: RailState | null } = { current: null };
    const { unmount } = render(<RailHost initial={initial} ports={ports} state={state} {...more} />);
    return { now: () => state.current!, unmount };
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { selector: 'select' }), { target: { value } });
const importFile = (file: File) => {
    press(words.uploadModel);
    fireEvent.change(screen.getByLabelText(words.uploadModel, { selector: 'input' }), { target: { files: [file] } });
};
const exportFile = async () => {
    press(words.exportPrepare);
    fireEvent.click(await screen.findByRole('button', { name: words.exportSave }));
};

/** The design without what storing its models again changes: where they are, and that they are GLB files now. */
const arrangement = (design: CanvasRoomDesign): unknown => canvasRoomDesignFrom(JSON.parse(JSON.stringify({
    ...design, furniture: design.furniture.map((item) => (item.model ? { ...item, model: { ...item.model, url: 'https://files.example/model', format: 'glb' } } : item)),
})));

it('FLOW: import, level, layer, height, nest, bind, export, and the file opens again as the same office', async () => {
    const { ports, saved } = host();
    const first = open(roomLayoutDesign('standup'), ports);

    importFile(stlFile());
    await screen.findByRole('button', { name: words.importPlace });
    expect(screen.getByText('0.25 × 1 × 0.5 m')).toBeTruthy();
    expect(screen.getByText(words.warning['no-units'])).toBeTruthy();
    press(words.importPlace);
    await waitFor(() => expect(first.now().design.furniture.at(-1)!.kind).toBe('model'));
    const model = first.now().design.furniture.at(-1)!;

    press(words.addLevel);
    press(words.addLayer);
    fireEvent.click(screen.getByTestId('room-add-desk'));
    const desk = first.now().design.furniture.at(-1)!;
    const level = first.now().design.levels![0]!.id;
    const layer = first.now().design.layers![0]!.id;
    await screen.findByRole('option', { name: 'Ada' });
    choose(words.belongsTo, 'person:u1');
    choose(words.layer, layer);

    act(() => first.now().pick(model.id));
    choose(words.level, level);
    choose(words.layer, layer);
    fireEvent.change(screen.getByLabelText(words.elevation), { target: { value: '0.75' } });
    choose(words.inside, desk.id);
    const designed = first.now().design;
    expect(designed.furniture.find(({ id }) => id === desk.id)).toMatchObject({ levelId: level, layerId: layer, binding: { kind: 'person', id: 'u1' } });
    const nested = designed.furniture.find(({ id }) => id === model.id)!;
    expect(nested).toMatchObject({ parentId: desk.id, layerId: layer });
    expect(nested.position[1]).toBeCloseTo(0.75);

    press(words.exportModel);
    await exportFile();
    expect(saved.map(({ fileName }) => fileName)).toEqual(['hq.glb']);
    expect(screen.getByText(/who it belongs to, because it is private$/)).toBeTruthy();
    first.unmount();

    const second = open(roomLayoutDesign('kitchen'), ports);
    importFile(new File([saved[0]!.data], 'hq.glb'));
    fireEvent.click(await screen.findByRole('button', { name: words.importOffice }));
    press(words.importReplaceConfirm);
    await screen.findByText(words.importOpened);
    // Equal but for the person at the desk, who stays out of a file.
    const unmanned: CanvasRoomDesign = { ...designed, furniture: designed.furniture.map(({ binding: _private, ...item }) => item) };
    expect(arrangement(second.now().design)).toEqual(arrangement(unmanned));
    press(words.undo);
    expect(second.now().design).toEqual(roomLayoutDesign('kitchen'));
});

it('regression: no person or meeting id is anywhere in the exported file, and each is listed as left out; agents and sessions stay', async () => {
    const { ports, saved } = host();
    const ids = { person: 'person-9c1e', meeting: 'meeting-9c1e', agent: 'agent-9c1e', session: 'session-9c1e' } as const;
    const kinds = Object.keys(ids) as (keyof typeof ids)[];
    open(canvasRoomDesignFrom({
        ...roomLayoutDesign('standup'), schemaVersion: 3,
        furniture: kinds.map((kind, at) => ({ id: `desk-${at}`, kind: 'desk', position: [at - 2, 0, 0], yaw: 0, scale: [1, 1, 1], binding: { kind, id: ids[kind] } })),
    }), ports);
    press(words.exportModel);
    await exportFile();
    const text = new TextDecoder().decode(saved[0]!.data);
    expect(kinds.filter((kind) => text.includes(ids[kind]))).toEqual(['agent', 'session']);
    expect(screen.getAllByText(/who it belongs to, because it is private$/)).toHaveLength(2);
});

it('regression: a file the engine refuses says why, and nothing is placed', async () => {
    const { now } = open(roomLayoutDesign('standup'), host().ports);
    importFile(new File(['nothing'], 'notes.txt'));
    expect((await screen.findByRole('alert')).textContent).toBe(`notes.txt${words.refusal['unsupported-format']}`);
    expect(now().design).toEqual(roomLayoutDesign('standup'));
});

it('regression: the whole World goes out with its objects named, but a private one without its name', async () => {
    const { ports, saved } = host();
    open(roomLayoutDesign('standup'), ports, { surroundings: {
        places: [{ id: 'object:plan', title: 'Launch plan', landmark: 'card' }, { id: 'object:pay', title: 'Salaries', landmark: 'card' }],
        privateIds: new Set(['object:pay']),
    } });
    press(words.exportModel);
    fireEvent.click(screen.getByLabelText(words.exportWorld));
    await exportFile();
    expect(screen.getByText('Names of private objects around the office: 1')).toBeTruthy();
    const text = new TextDecoder().decode(saved[0]!.data);
    expect(text).toContain('Launch plan');
    expect(text).not.toContain('Salaries');
});
