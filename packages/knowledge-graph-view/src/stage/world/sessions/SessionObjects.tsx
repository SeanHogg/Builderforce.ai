/**
 * What stands in the sessions whose board is not on the ground: the same models as on the board that is entered (`ObjectModels`), plainer
 * and no more of them than the World can carry, from what the list of sessions tells of them. They are not things of their own here: a
 * press on them is a press on the session's ground, which enters it.
 */

import { useMemo } from 'react';
import { shareOut } from '@builderforce/creation-canvas-contract';
import type { WorldColors } from '../../../scene/themeTokens';
import type { StandingSession } from '../../../viewSpec/sessions/worldSessions';
import type { StageBus } from '../../anchor/stageBus';
import { boardRectToGround } from '../field/boardGround';
import type { FieldObject } from '../field/fieldObjects';
import { FieldPreview } from '../field/fieldPreview';
import { ObjectModels } from '../field/objects/ObjectModels';
import { boardOriginIn, sessionAt } from './sessionGround';

/** As many as are drawn in all the sessions together, shared out between them. */
export const MOST_DRAWN = 800;

/** The objects of every session but the one whose board draws its own, where they stand. One whose middle is outside its session's area is left out. */
export function objectsOfOthers(sessions: readonly StandingSession[], drawn: string | null): FieldObject[] {
    // Shared between all of them, so a session that is entered changes nothing in the others.
    const shares = shareOut(sessions.map(({ marks }) => marks ?? []), MOST_DRAWN);
    return sessions.flatMap(({ id, corner, stand: { area } }, session) => {
        if (id === drawn) return [];
        const origin = boardOriginIn(area, corner ?? null);
        return shares[session]!.flatMap(([kind, x, y, width, height], index): FieldObject[] => {
            const at = { ...boardRectToGround({ x, y, width, height }, origin), kind };
            return sessionAt(at, [{ id, area }]) ? [{ row: { id: `${id}:${index}`, title: '', object: at }, at }] : [];
        });
    });
}

const NONE: readonly string[] = [];

/** `drawn`: the session whose board's own objects stand on the ground now; null while none do. */
export function SessionObjects({ bus, sessions, drawn, world }: { bus: StageBus; sessions: readonly StandingSession[]; drawn: string | null; world: WorldColors }) {
    const objects = useMemo(() => objectsOfOthers(sessions, drawn), [sessions, drawn]);
    // Nothing is ever moved or sized here, so no gesture on the entered board has these drawn again.
    const still = useMemo(() => new FieldPreview(() => undefined), []);
    return <ObjectModels bus={bus} objects={objects} selected={NONE} preview={still} world={world} shadows={false} pointable={false} plain />;
}
