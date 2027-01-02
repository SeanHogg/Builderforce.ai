/**
 * How a hidden object looks while hidden objects are on show (`WorldObjectPlacement.hidden`): at this share of its strength. Flat
 * things (a fence, a pen mark) are drawn that weak themselves; a card, a kiosk, a website lot or a landmark is drawn by a layer that
 * knows nothing of it, so a veil of the ground's own colour lies over it (`FieldVeils`). Pure.
 */

import type { WorldObjectPlacement } from '../../../viewSpec/worldEditing';
import { placeEntryOf, type PlaceGroup } from '../placeRegistry';
import type { FieldObject, FieldObjects } from './fieldObjects';
import { objectHeight } from './objects/objectFootprint';

export const FAINT = 0.42;

/** The opacity of a flat thing of this object, which is `full` where it is not hidden. */
export const faintly = (at: Pick<WorldObjectPlacement, 'hidden'>, full = 1): number => (at.hidden ? full * FAINT : full);

/** A veil reaches this far past its object, so its edges are under it too. */
const VEIL_MARGIN = 0.1;
/** How high a veil stands over what each group draws, design units. A card's model is as high as its rectangle makes it. */
const VEIL_HEIGHT: Partial<Record<PlaceGroup, (at: WorldObjectPlacement) => number>> = {
    card: (at) => objectHeight(at) + VEIL_MARGIN, kiosk: () => 3.1, lot: () => 8, landmark: () => 6,
};

export interface Veil { id: string; at: [number, number, number]; size: readonly [number, number, number] }

const veilOf = ({ row, at }: FieldObject): Veil | null => {
    const heightOf = VEIL_HEIGHT[placeEntryOf(row).group];
    if (!at.hidden || !heightOf) return null;
    const height = heightOf(at);
    return { id: row.id, at: [at.x, height / 2, at.z], size: [at.width + VEIL_MARGIN * 2, height, at.depth + VEIL_MARGIN * 2] };
};

/** One veil for each hidden object another layer draws. */
export function veilsOf(objects: FieldObjects): Veil[] {
    return [...objects.values()].flatMap((object) => veilOf(object) ?? []);
}
