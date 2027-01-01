/** Test fixtures: the Room designer's rail over a design it holds, as a host would, and a small model file. */
import { useState } from 'react';
import { roomLayoutDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomPalette } from '@builderforce/stage3d';
import { ROOM_DESIGNER_LABELS_EN, RoomDesignerRail, useRoomView, type RoomDesignerPorts, type RoomSurroundings } from './index';

/** Every role the same grey. */
export const GREY_PALETTE = new Proxy({} as RoomPalette, { get: () => '#808080' });

/** A shape 1 × 2 × 4 in the file's own x, y and z: with no unit, 0.25 × 1 × 0.5 m in the room. */
const STL = 'solid part\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 2 0\nvertex 0 0 4\nendloop\nendfacet\nendsolid part\n';
export const stlFile = (name = 'part.stl'): File => new File([STL], name, { type: 'model/stl' });

/** What the rail is showing, for a test to read and to pick a piece with, as the World's Design mode does. */
export interface RailState { design: CanvasRoomDesign; pick(id: string | null): void; inside: string | null; level: string | null | undefined }

export function RailHost({ initial, picked: first = null, ports, surroundings, state }: {
    initial: CanvasRoomDesign;
    picked?: string | null;
    ports: RoomDesignerPorts;
    surroundings?: RoomSurroundings;
    /** Filled on every render. */
    state: { current: RailState | null };
}) {
    const [design, setDesign] = useState(initial);
    const [picked, pick] = useState<string | null>(first);
    const view = useRoomView(design);
    state.current = { design, pick, inside: view.inside, level: view.level };
    return <RoomDesignerRail design={design} change={setDesign} applyPreset={(layout) => setDesign(roomLayoutDesign(layout))} title="HQ"
        selection={{ id: picked, select: pick, view }} surroundings={surroundings} palette={GREY_PALETTE} labels={ROOM_DESIGNER_LABELS_EN} ports={ports} />;
}
