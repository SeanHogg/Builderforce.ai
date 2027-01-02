/**
 * The arrangement of the World as a 3D file keeps it (`TwinWorld`): what people changed on the ground, and where everything stands, by
 * its stable id. A name goes in only where it may leave the workspace: nothing confidential or restricted, and no session's title this
 * person may not change. Design units. Pure.
 */

import { groundSettled, type SessionAreaRect, type ThingSpot, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { TWIN_WORLD_MAX, TWIN_WORLD_VERSION, type TwinWorld } from '@builderforce/stage3d/models';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { worldThings } from '../build/worldThings';

export interface WorldToRecord {
    /** Every row, the towns' too, as the workspace laid them out (`rowsAsLaid`). */
    rows: readonly AgentWorldRow[];
    layout: WorldLayout;
    sessions?: Pick<WorldSessions, 'list' | 'taken'> | undefined;
    /** Rows whose title is confidential or restricted. */
    privateIds?: ReadonlySet<string> | undefined;
}

export interface WorldRecord {
    world: TwinWorld;
    /** Sessions whose title stayed behind. */
    untitled: number;
    /** Ground of sessions this person is not in, which is not in the file at all. */
    others: number;
}

/** Ground as the layout keeps a thing's: its middle and its size. */
export const spotOfRect = ({ x, y, w, h }: SessionAreaRect): ThingSpot => ({ x: groundSettled(x + w / 2), z: groundSettled(y + h / 2), w: groundSettled(w), d: groundSettled(h) });

/** The title of a session may leave the workspace with whoever may change it. */
export const sharesTitle = ({ canEdit }: Pick<WorldSessions['list'][number], 'canEdit'>): boolean => canEdit;

export function worldRecord({ rows, layout, sessions, privateIds = new Set() }: WorldToRecord): WorldRecord {
    const names: Record<string, string> = {}, named = (id: string, name: string) => { if (name) names[id] = name.slice(0, TWIN_WORLD_MAX.name); };
    const stands: Record<string, ThingSpot> = {}, objects: Record<string, ThingSpot> = {}, areas: TwinWorld['sessions'][number][] = [];
    for (const { id, name, rect, rows: own } of worldThings(rows).slice(0, TWIN_WORLD_MAX.stands)) {
        stands[id] = spotOfRect(rect);
        if (!own.some((row) => privateIds.has(row))) named(id, name);
    }
    for (const { id, title, object } of rows.filter((row) => row.object).slice(0, TWIN_WORLD_MAX.objects)) {
        const { x, z, width, depth } = object!;
        objects[id] = { x: groundSettled(x), z: groundSettled(z), w: groundSettled(width), d: groundSettled(depth) };
        if (!privateIds.has(id)) named(id, title);
    }
    let untitled = 0;
    for (const session of sessions?.list ?? []) {
        const { id, title, stand } = session;
        if (stand.on === 'full' || areas.length >= TWIN_WORLD_MAX.sessions) continue;
        areas.push({ id, area: stand.on === 'off' ? { off: true } : { ...stand.area } });
        if (sharesTitle(session)) named(id, title); else untitled += 1;
    }
    return { world: { version: TWIN_WORLD_VERSION, layout, stands, sessions: areas, objects, names }, untitled, others: sessions?.taken.length ?? 0 };
}
