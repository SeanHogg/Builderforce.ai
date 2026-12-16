/**
 * Named layout numbers for the crowd, the plates and the focus dim. One place, so a caller
 * does not repeat a spacing or a cap.
 */

/** Metres between idle agents in the crowd grid. */
export const CROWD_SPACING = 1.2;

/** Columns in the idle crowd before the next row. */
export const CROWD_COLUMNS = 8;

/** Stand beside the room, not inside its mark. */
export const ANCHOR_OFFSET = { x: 0.6, y: 0, z: 0.6 } as const;

/** A follower (a sub-agent) stands this many crowd spacings behind the agent that started it… */
export const FOLLOW_BEHIND = 0.9;

/** …and its followers this many spacings apart, side by side. */
export const FOLLOW_SPREAD = 0.7;

/** DOM plates drawn at once. The rest collapse; the stage only projects the top N. */
export const PLATE_LIMIT = 8;

/** Approximate glyph width used before the DOM has measured the plate. */
export const PLATE_CHAR_PX = 7;

export const PLATE_PAD_PX = 16;

export const PLATE_HEIGHT_PX = 28;

/** Opacity of a chat that is not the one drilled into. Not a colour. */
export const FOCUS_DIM_OPACITY = 0.28;

/** A tether shorter than this is the agent already standing on its slot. */
export const TETHER_EPSILON = 0.05;

/** Overlap of the smaller plate, above which the lower-priority plate hides. 0 = any overlap. */
export const PLATE_OVERLAP = 0;
