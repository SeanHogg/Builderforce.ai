import type { TwinDocument } from '@builderforce/stage3d/models';

/** The one piece (and its model) an export of the whole World puts around the office. A design's own pieces never have this id. */
export const SURROUNDINGS_ID = 'world:surroundings';

/** The office a file holds, or null: one level or one piece has no ground of its own. What stood around it is the World's own to draw. */
export function officeOfTwin(twin: TwinDocument | null): TwinDocument | null {
    if (!twin?.room) return null;
    return {
        ...twin,
        pieces: twin.pieces.filter(({ id }) => id !== SURROUNDINGS_ID),
        models: twin.models.filter(({ id }) => id !== SURROUNDINGS_ID),
    };
}
