/**
 * Where the HQ room stands, in the design's units (the layer scales them by `U`): on the plaza at the world's centre, its
 * caption over the middle of its back wall. Pure. The room's walls are `hqShell`'s; its neighbours are laid out by the board
 * (`../board/boardLayout`), the kiosks (`../kiosk/kioskLayout`) and the lots (`../lots/lotLayout`).
 */

import { defaultCanvasRoomDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';

/** The HQ stands on the plaza (0.1 high, M:1546); its floor is centred this high (M:1691). */
export const HQ_BASE = 0.12;
/** The caption floats this far over the walls' top. */
export const HQ_CAPTION_RISE = 0.6;

/** The room's size, as its caption needs it: a `CanvasRoomDesign` (the host's, or the stand-up room's). */
export type HqRoomSize = { floor: Pick<CanvasRoomDesign['floor'], 'depth'>; wall: Pick<CanvasRoomDesign['wall'], 'height'> };

/**
 * The ONE answer to "which room does the HQ draw": the host's design, or — no design given — the stand-up room
 * (`defaultCanvasRoomDesign`: the design's open, furnished plaza room, M:1465-1474).
 */
export function hqDesignOf(design: CanvasRoomDesign | undefined): CanvasRoomDesign {
    return design ?? defaultCanvasRoomDesign();
}

/** Where the HQ's caption pins (design units, from the world's centre): over the middle of the back wall. */
export function hqCaptionAt(design: HqRoomSize): [number, number, number] {
    return [0, HQ_BASE + design.wall.height + HQ_CAPTION_RISE, -design.floor.depth / 2];
}
