import { isAroundOffice } from '@builderforce/creation-canvas-contract';
import type { TwinDocument } from '@builderforce/stage3d/models';

/** The office a file of ours holds, or null for any other file. What stood around it, and the arrangement of that, are the World's own. */
export function officeOfTwin(twin: TwinDocument | null): TwinDocument | null {
    if (!twin) return null;
    const { world: _arrangement, pieces, models, ...office } = twin;
    return { ...office, pieces: pieces.filter(({ id }) => !isAroundOffice(id)), models: models.filter(({ id }) => !isAroundOffice(id)) };
}
