/**
 * The interaction layer's tag for a place drawn in the world (its badge, hover and action bar find it on the group's
 * `userData`): the lots, cards, kiosks, the HQ room, the board's pad and the landmarks all tag their object through here,
 * keyed by the shell place row it opens, its kind from the place registry (`kindOfPlace`).
 */

import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { handleTag, type HandleTag } from '../interaction/affordances';
import { placeActions, type WorkspaceSiteValue } from './hq/siteContext';
import { kindOfPlace } from './placeRegistry';

/** What a place's tag may add: a name other than the row's, a stage halo, its own Run / Publish (`placeActions`), and that it is pointed at part by part. */
export type PlaceHandleExtra = Partial<Pick<HandleTag, 'name' | 'highlight' | 'actions' | 'alsoOpens' | 'apart'>>;

/** The tag of ONE place row's object. `running` undefined ⇒ the object does not run. */
export function placeHandle(row: AgentWorldRow, running?: boolean, extra: PlaceHandleExtra = {}): ReturnType<typeof handleTag> {
    return handleTag({
        key: row.id, kind: kindOfPlace(row), name: extra.name ?? row.title,
        ...(running === undefined ? {} : { running }),
        ...(extra.highlight ? { highlight: true } : {}),
        ...(extra.actions ? { actions: extra.actions } : {}),
        ...(extra.alsoOpens?.length ? { alsoOpens: extra.alsoOpens } : {}),
        ...(extra.apart ? { apart: true } : {}),
    });
}

/** The name of a world object that stands for these rows: every row's title, in order (`Chat · Room design`). */
export function placeName(rows: readonly Pick<AgentWorldRow, 'title'>[]): string {
    return rows.map((row) => row.title).join(' · ');
}

/**
 * The tag of ONE world object that stands for several places (the HQ for Chat and Room design, the board pad for Board and
 * Ideas, the launch pad for Launch and the tour): named for all of them, keyed by the first, which its Run / Publish act on,
 * with one further Open chip for each of the others. Running while any of them runs.
 */
export function sharedPlaceHandle(
    rows: readonly AgentWorldRow[],
    site: Pick<WorkspaceSiteValue, 'run' | 'placeAction'> | null | undefined,
    extra: PlaceHandleExtra = {},
): ReturnType<typeof handleTag> {
    const first = rows[0]!;
    const running = rows.some((row) => site?.run?.[row.id] === 'running');
    const actions = placeActions(site, first.id);
    return placeHandle(first, running || undefined, {
        name: placeName(rows),
        alsoOpens: rows.slice(1).map((row) => ({ id: row.id, name: row.title })),
        ...(actions ? { actions } : {}),
        ...extra,
    });
}
