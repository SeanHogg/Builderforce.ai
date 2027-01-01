/** regression: while 3D model files are not offered, neither host's Room design tab shows a way in to them, and the rest of the tab stays. */
import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import { ROOM_DESIGNER_LABELS_EN as words } from './index';
import { GREY_PALETTE } from './railFixture';

vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => GREY_PALETTE }));
const offered = vi.hoisted(() => ({ value: false }));
vi.mock('./modelFilesOffered', () => ({ get MODEL_FILES_OFFERED() { return offered.value; } }));
const { RoomDesignTab } = await import('./RoomDesignTab');

function openTab() {
    render(<RoomDesignTab theme="dark" design={roomLayoutDesign('standup')} change={vi.fn()} applyPreset={vi.fn()} title="HQ" surroundings={undefined}
        selection={{ id: null, select: vi.fn(), view: { inside: null, level: undefined } as never }} labels={words}
        ports={{ upload: async () => null, download: vi.fn(), saveFile: vi.fn(), readModel: undefined, bindings: async () => ({ choices: {} }) }} />);
}
const shown = () => [words.uploadModel, words.exportModel].map((name) => screen.queryByRole('button', { name }) !== null);

afterEach(() => { offered.value = false; });

it('regression: no import or export of 3D files is shown while they are not offered', () => {
    openTab();
    expect(shown()).toEqual([false, false]);
    expect(screen.queryByText(words.models)).toBeNull();
    expect(screen.getByTestId('room-add-desk')).toBeTruthy();
    expect(screen.getByRole('button', { name: words.uploadDesign })).toBeTruthy();
});

it('both are shown once they are offered', () => {
    offered.value = true;
    openTab();
    expect(shown()).toEqual([true, true]);
});
