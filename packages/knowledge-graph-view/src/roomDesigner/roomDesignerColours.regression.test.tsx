// @vitest-environment jsdom
/** The Room designer's colour inputs show the colour the World draws, from the palette the token reader hands over (`rgb()`). */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { roomLayoutDesign, type CanvasRoomDesign, type RoomFurnitureKind } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { ROOM_DESIGNER_LABELS_EN as L, RoomDesignerRail } from './index';

afterEach(cleanup);

const palette = {
    floor: 'rgb(52, 62, 76)', wall: 'rgb(35, 42, 55)', wood: 'rgb(168, 123, 81)', fabric: 'rgb(91, 123, 181)', partition: 'rgb(154, 166, 181)',
} as unknown as RoomPalette;

function show(kind: RoomFurnitureKind, color?: string): void {
    const base = roomLayoutDesign('standup');
    const design: CanvasRoomDesign = { ...base, furniture: [{ id: 'p', kind, position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...(color ? { color } : {}) }] };
    render(<RoomDesignerRail design={design} title="HQ" palette={palette} labels={L} ports={{ upload: vi.fn(async () => null), download: vi.fn() }}
        change={vi.fn()} applyPreset={vi.fn()} selection={{ id: 'p', select: vi.fn() }} />);
}
const valueOf = (label: string) => screen.getByLabelText<HTMLInputElement>(label, { selector: 'input' }).value;

it('regression: the floor and wall swatches show the theme\'s colours, not black', () => {
    show('sofa');
    expect(valueOf(L.floorColor)).toBe('#343e4c');
    expect(valueOf(L.wallColor)).toBe('#232a37');
});

it.each([['sofa', '#5b7bb5'], ['chair', '#5b7bb5'], ['desk', '#a87b51'], ['partition', '#9aa6b5'], ['rug', '#6b4c8f']] as const)(
    'regression: a picked %s\'s swatch shows the colour it is drawn in (%s)', (kind, hex) => {
        show(kind);
        expect(valueOf(L.color)).toBe(hex);
    });

it('a piece\'s own colour is shown first', () => {
    show('sofa', '#123456');
    // Its label also holds the reset button now, so the input is read by its place: the first colour input.
    expect(document.querySelector<HTMLInputElement>('input[type="color"]')!.value).toBe('#123456');
});
