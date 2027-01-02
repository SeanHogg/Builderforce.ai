/**
 * A press on a place that stands without a session of its own, always answered: the host opens it, or, where it cannot do that now, the
 * World's object panel titled with the place says why (`groundPlaceAbsence`). Every host answers through this; which of its places a
 * press may be on, and what opens one, is all that is its own.
 */

import { useCallback, useMemo, useState } from 'react';
import type { AgentWorldCopy, AgentWorldSurfaceProps } from './agentWorldTypes';
import { absenceText, type WorldAbsence } from './worldHostContract';

export interface AnsweredPlace {
    /** `open` runs unless there is an `absence`, which is then told of the place. Keep neither: both are read at the press. */
    press(place: { readonly title: string } | undefined, open: () => void): void;
    /** What was told is put away, as another press does. */
    hush(): void;
    /** What the World shows of it; undefined while nothing is told. */
    objectView: AgentWorldSurfaceProps['objectView'];
}

/** `absence`: why no place can be opened now; null when each can. Keep `copy` between renders. */
export function useAnsweredPlace(absence: WorldAbsence | null, copy: Partial<AgentWorldCopy>): AnsweredPlace {
    const [told, setTold] = useState<{ title: string; reason: WorldAbsence } | null>(null);
    const hush = useCallback(() => setTold(null), []);
    const press = useCallback<AnsweredPlace['press']>((place, open) => {
        if (absence && place) { setTold({ title: place.title, reason: absence }); return; }
        hush();
        open();
    }, [absence, hush]);
    // Said for as long as it is so.
    const objectView = useMemo<AnsweredPlace['objectView']>(() => (told && told.reason === absence ? {
        title: told.title, running: false, chromeless: true, onClose: hush,
        body: <article><p role="status">{absenceText(told.reason, copy)}</p></article>,
    } : undefined), [absence, copy, hush, told]);
    return useMemo(() => ({ press, hush, objectView }), [press, hush, objectView]);
}
