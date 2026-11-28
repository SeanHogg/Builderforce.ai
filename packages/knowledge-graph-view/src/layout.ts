/**
 * Where the view reflows, by CONTAINER width (the view is a canvas surface, a webview tab and a
 * side panel, so the viewport says nothing). ONE place for every breakpoint; nothing else
 * spells these numbers.
 *
 *  - below PHONE_WIDTH   the phone: the Lines list is a sheet, the node a bottom sheet.
 *  - below COMPACT_WIDTH  compact: the 60-node focus, the node is a bottom sheet.
 *  - at or under DRAWER_SHEET_WIDTH  the design prototype's `max-width: 900px` rules: the header wraps (the spine on its own row, the search button gone)
 *    and the drawer is a bottom sheet over the stage.
 *  - `columnsOf`: above 1200px three columns (Code | Picture | Answer, the Answer a fixed column); 901..1200px the picture plus ONE side column
 *    (Code or Answer); at or under 900px ONE pane at a time (Code | Picture | Answer). The switch and its state are `surface/usePane.ts`.
 *  - a STAGE box under CODE_SPLIT_WIDTH shows the code pane or the picture (`onePaneStage`).
 *  - below LINES_STACK_WIDTH  the 250px Lines rail stacks: its list sits above the path strip.
 */

import { COMPACT_WIDTH } from './graphModel';

export { COMPACT_WIDTH };
export const PHONE_WIDTH = 480;
export const DRAWER_SHEET_WIDTH = 900;
export const LINES_STACK_WIDTH = 840;

export interface SurfaceLayout {
    /** Narrower than COMPACT_WIDTH. */
    compact: boolean;
    /** Narrower than PHONE_WIDTH. */
    phone: boolean;
    /** The Lines list is stacked above the path strip (a phone has it in a sheet instead). */
    linesStacked: boolean;
    /** At or under DRAWER_SHEET_WIDTH: the wrapped header, the Code | Picture switch and the drawer as a bottom sheet. */
    drawerSheet: boolean;
}

/** The overlay's fallback height before `SceneOverlay` publishes `--kg-scene-top` (the scene box's own `top`). */
export const SCENE_TOP_FALLBACK = '88px';

/** The Lines rail beside the scene. */
export const LINES_RAIL_WIDTH = 250;
/** A collapsed dock keeps this much of itself: a thin rail the edge chevron sits on. */
export const DOCK_RAIL = 28;
/**
 * The stage box from which the code pane splits beside the picture (`stage/overlay/CodeDock`). Under it the stage shows
 * ONE of the two. Above the wide-columns width the box is the container less the Answer column (`answerColumnPx`): at least 865px, so the code
 * pane always splits beside the picture there, as the prototype's three-column `#main` does. The Lines list is not a column of that box on a camera
 * with a code pane (it is a tab of the pane itself); the 250px rail beside the scene exists only on cameras without one, which have no code split.
 */
export const CODE_SPLIT_WIDTH = 800;

/** The design prototype's `max-width: 1200px` rule: at or under it the Answer is no longer a fixed third column. */
export const WIDE_COLUMNS_WIDTH = 1200;
/** The Answer column beside the picture: the prototype's `minmax(320px, min(28%, 400px))`. */
export const ANSWER_COLUMN = 'max(320px, min(28%, 400px))';
/** `ANSWER_COLUMN` resolved for a container `width`, in px. */
export const answerColumnPx = (width: number): number => Math.max(320, Math.min(width * 0.28, 400));
/** The ONE side column of the 901..1200px layout (it shows the Code or the Answer): the prototype's `minmax(300px, 42%)`. */
export const SIDE_COLUMN = 'max(300px, 42%)';

/**
 * How many columns the container holds (the prototype's `#main` grid): `wide` is Code | Picture | Answer; `side` is the picture plus ONE side column
 * (Code or Answer); `single` (≤900px) is one pane at a time, picked by the Code | Picture | Answer switch.
 */
export type Columns = 'wide' | 'side' | 'single';
export function columnsOf(width: number): Columns {
    if (width <= 0 || width > WIDE_COLUMNS_WIDTH) return 'wide';
    return width > DRAWER_SHEET_WIDTH ? 'side' : 'single';
}

/** The stage shows the code pane OR the picture, never both: the code pane is on and the stage box is too narrow to split it. */
export const onePaneStage = (stageWidth: number): boolean => stageWidth > 0 && stageWidth < CODE_SPLIT_WIDTH;

/** `width` 0 (not measured yet) reads as the full layout. */
export function layoutOf(width: number): SurfaceLayout {
    const known = width > 0;
    return {
        compact: known && width < COMPACT_WIDTH,
        phone: known && width < PHONE_WIDTH,
        linesStacked: known && width < LINES_STACK_WIDTH,
        drawerSheet: known && width <= DRAWER_SHEET_WIDTH,
    };
}
