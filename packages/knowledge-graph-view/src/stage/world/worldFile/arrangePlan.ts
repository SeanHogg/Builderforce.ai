/**
 * WHAT A WORLD FILE WOULD CHANGE HERE: everything is matched by its id and judged on this ground, in an order in which each step has the
 * room the next one needs. What is not here any more, what this person may not change and what cannot stand there is listed, and stays
 * as it is. No session and no object is made or taken away. Pure: the host writes it (`WorldArranger`).
 */

import { isPlacedArea, type SessionArea } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import type { RoomSurroundings } from '../../../roomDesigner/roomDesignerTypes';
import type { WorldSessionEntry } from '../../../viewSpec/sessions/worldSessions';
import type { CityGroundList } from '../build/worldThings';
import { arrangeObjects } from './arrangeObjects';
import { nameIn, type ArrangePlan, type ArrangeStep, type LeftOut } from './arrangement';
import { idsOf, partOf, patchOf, wantedLayout } from './arrangeLayout';
import { fittingPatch, withinLimits } from './fittingPatch';
import { GroundAhead } from './groundAhead';

interface Waiting { title: string; area: SessionArea; said: string }

const standsSo = ({ stand }: WorldSessionEntry, area: SessionArea): boolean => (isPlacedArea(area)
    ? stand.on === 'ground' && (['x', 'y', 'w', 'h', 'hue'] as const).every((side) => stand.area[side] === area[side])
    : stand.on === 'off');

/** The sessions the file has somewhere else. */
function wantedSessions(file: TwinWorld, { from: { sessions } }: GroundAhead, left: LeftOut[]): Map<string, Waiting> {
    const here = new Map(sessions?.list.map((entry) => [entry.id, entry])), wanted = new Map<string, Waiting>();
    for (const { id, area } of file.sessions) {
        const entry = here.get(id);
        if (!entry) { left.push({ part: 'session', id, name: nameIn(file, id), why: 'goneSession' }); continue; }
        if (standsSo(entry, area)) continue;
        if (entry.canEdit && sessions?.manage) wanted.set(id, { title: entry.title, area, said: '' });
        else left.push({ part: 'session', id, name: entry.title, why: 'notYours' });
    }
    return wanted;
}

/** Puts every session that has its ground now there, and again while one of them made room for another. */
function placeSessions(ahead: GroundAhead, waiting: Map<string, Waiting>, steps: ArrangeStep[]): number {
    let placed = 0;
    for (let some = true; some;) {
        some = false;
        for (const [id, session] of [...waiting]) {
            const said = ahead.areaRefused(id, session.area);
            if (said !== null) { session.said = said; continue; }
            ahead.put(id, session.area);
            steps.push({ kind: 'session', id, area: session.area, holds: [{ part: 'session', id, name: session.title, why: 'refused' }] });
            waiting.delete(id);
            placed += 1;
            some = true;
        }
    }
    return placed;
}

export function arrangePlan(from: RoomSurroundings, file: TwinWorld, city: CityGroundList = []): ArrangePlan {
    const ahead = new GroundAhead(from, city), left: LeftOut[] = [], steps: ArrangeStep[] = [];
    // A file whose writer left the city out says nothing of where it stood.
    const own = !file.cityLeftOut && file.sessions.some(({ id }) => from.sessions?.list.some((entry) => entry.id === id));
    const waiting = wantedSessions(file, ahead, left), all = waiting.size, done = new Set<string>();
    const things = new Map(ahead.things().map(({ id, name }) => [id, name]));
    const leftOut = (id: string, why: LeftOut['why']): LeftOut => ({ part: partOf(id), id, name: things.get(id) ?? nameIn(file, id), why });
    let patch = wantedLayout(file, ahead, own, left), takenAway = 0;
    for (;;) {
        const fitting = fittingPatch(ahead, patch), refused = new Map(fitting.refused), parts = withinLimits(fitting.patch), before = done.size;
        let early = 0;
        for (const part of parts) {
            // A part of a step that is too much for one is judged again: what makes its room may be in the next one.
            const fits = parts.length > 1 ? fittingPatch(ahead, part) : { patch: part, refused: new Map<string, string>() }, ids = idsOf(fits.patch);
            for (const [id, said] of fits.refused) refused.set(id, said);
            early += fits.refused.size;
            if (!ids.length) continue;
            steps.push({ kind: 'layout', patch: fits.patch, holds: ids.map((id) => leftOut(id, 'refused')) });
            ahead.take(fits.patch);
            for (const id of ids) done.add(id);
            takenAway += Object.values(fits.patch.decor ?? {}).filter((piece) => piece === null).length;
        }
        patch = patchOf(patch, (id) => !done.has(id));
        // A session that went away may have left the room a town needs, and so may a later part.
        if ((placeSessions(ahead, waiting, steps) && refused.size) || (early && done.size > before)) continue;
        for (const [id, said] of refused) left.push(leftOut(id, { said }));
        break;
    }
    for (const [id, { title, said }] of waiting) left.push({ part: 'session', id, name: title, why: { said } });
    const { objects, changed } = arrangeObjects(file, ahead, left), moved = [...done].filter((id) => partOf(id) === 'thing').length;
    return { steps, objects, changes: { thing: moved, landscape: done.size - moved, session: all - waiting.size, object: changed }, takenAway, left };
}
