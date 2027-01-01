/** Test helpers: the Room designer's rail opened over a design, and the hands of a person using it. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { CanvasRoomDesign, RoomFurniture } from '@builderforce/creation-canvas-contract';
import { RailHost, type RailState } from './railFixture';
import { ROOM_DESIGNER_LABELS_EN as words, type RoomDesignerPorts } from './index';

/** A host that stores nothing and can save no 3D file. */
const BARE_HOST: RoomDesignerPorts = { upload: async () => null, download: () => undefined };

export function openRail(initial: CanvasRoomDesign, { ports = {}, picked = null }: { ports?: Partial<RoomDesignerPorts>; picked?: string | null } = {}) {
    const state: { current: RailState | null } = { current: null };
    const { unmount } = render(<RailHost initial={initial} picked={picked} ports={{ ...BARE_HOST, ...ports }} state={state} />);
    const now = () => state.current!;
    return {
        now,
        unmount,
        pick: (id: string) => act(() => now().pick(id)),
        /** A piece of the design as it is now. */
        piece: (id: string): RoomFurniture => now().design.furniture.find((item) => item.id === id)!,
    };
}

export const button = (name: string) => screen.getByRole('button', { name });
export const press = (name: string) => fireEvent.click(button(name));
/** Whether a control refuses to be used, however it says so. */
export const isOff = (control: Element): boolean => (control as HTMLButtonElement).disabled || control.getAttribute('aria-disabled') === 'true';

export const input = (label: string) => screen.getByLabelText<HTMLInputElement>(label, { selector: 'input' });
export const select = (label: string) => screen.getByLabelText<HTMLSelectElement>(label, { selector: 'select' });
export const type = (label: string, value: string) => fireEvent.change(input(label), { target: { value } });
export const choose = (label: string, value: string) => fireEvent.change(select(label), { target: { value } });
export const chooseFile = (label: string, file: File) => fireEvent.change(input(label), { target: { files: [file] } });
/** Open the import page and choose a file on it. */
export const importFile = (file: File) => {
    press(words.uploadModel);
    chooseFile(words.uploadModel, file);
};
