/**
 * What the next press over the ground does when a tool is in hand: it puts down the waiting object, or the pen draws. The ONE
 * condition under which the objects' own controls step aside: the field's gestures, the grips, the action bar and the badges all
 * ask here, so no press starts as one thing and ends as another.
 */

import type { WorldEditing } from '../../viewSpec/worldEditing';

export type GroundUse = 'place' | 'draw';

export function groundUse(editing: Pick<WorldEditing, 'placing' | 'pen'> | null | undefined): GroundUse | null {
    if (editing?.placing) return 'place';
    return editing?.pen ? 'draw' : null;
}
