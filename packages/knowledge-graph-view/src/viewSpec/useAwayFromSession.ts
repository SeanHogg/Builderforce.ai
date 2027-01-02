/**
 * Whether the camera is away from the session that is entered: it was flown to a town or out over the whole World, and has not come to
 * rest on the session's ground since. Entering a session ends it. The session stays entered all the while; only what says where the
 * person is asks (`worldCrumbs`).
 */
import { useEffect, useRef, useState } from 'react';
import { groundRectOfArea } from '../stage/world/sessions/sessionGround';
import { standsOnGround, type WorldSessions } from './sessions/worldSessions';
import { offGround } from './useTownLeft';
import type { WorldVisit } from './useWorldVisit';
import type { RigChrome } from './worldGraph';

export function useAwayFromSession(visit: WorldVisit | undefined, rest: RigChrome['rest'], sessions: Pick<WorldSessions, 'entered' | 'list'> | undefined): boolean {
    const [away, setAway] = useState(false);
    const now = useRef(rest), entered = sessions?.entered;
    /** Where the camera rested when it was sent away: that rest is no return. */
    const left = useRef(rest);
    now.current = rest;
    useEffect(() => { setAway(false); }, [entered]);
    const nonce = visit?.nonce;
    useEffect(() => {
        if (nonce === undefined) return;
        left.current = now.current;
        setAway(true);
    }, [nonce]);
    const own = sessions?.list.find(({ id }) => id === entered), area = own && standsOnGround(own) ? own.stand.area : null;
    const back = away && nonce === undefined && rest !== undefined && rest !== left.current && area !== null && !offGround(groundRectOfArea(area), rest);
    useEffect(() => { if (back) setAway(false); }, [back]);
    return away;
}
