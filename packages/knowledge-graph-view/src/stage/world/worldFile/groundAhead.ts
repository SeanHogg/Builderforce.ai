/**
 * The World's ground while the arrangement of a file is planned on it: as it is now, and as it will be after each step that was decided.
 * Every question about it is asked of Build's own rules (`../build/buildCheck.ts`) and the sessions' (`../sessions/sessionGround.ts`). Pure.
 */

import {
    DESIGN_LAYOUT, fixedSites, isPlacedArea, patchedLayout, sitesAsLaid, type PlacedSessionArea, type SessionArea, type WorldLayout, type WorldLayoutPatch,
} from '@builderforce/creation-canvas-contract';
import type { RoomSurroundings } from '../../../roomDesigner/roomDesignerTypes';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { inTheWayOf } from '../../../viewSpec/sessions/sessionMoves';
import { groundText, reasonOf } from '../../../viewSpec/sessions/sessionWords';
import type { WorldSessionEntry, WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { shifted, type BuildGround } from '../build/buildCheck';
import { rowsAsLaid } from '../build/layoutRows';
import { worldThings, type CityGroundList, type WorldThing } from '../build/worldThings';
import { fieldObjects, type FieldObjects } from '../field/fieldObjects';
import { groundRefusal } from '../sessions/sessionGround';
import { rowsInWorld } from './rowsInWorld';

const areaOn = ({ stand }: WorldSessionEntry): PlacedSessionArea | null => (stand.on === 'ground' ? stand.area : null);

export class GroundAhead {
    layout: WorldLayout;
    readonly copy: NonNullable<RoomSurroundings['copy']>;
    /** Every row of the World, where the design has it. */
    private readonly rows: readonly AgentWorldRow[];
    private list: readonly WorldSessionEntry[];

    constructor(readonly from: RoomSurroundings, private readonly city: CityGroundList = []) {
        this.layout = from.layout ?? DESIGN_LAYOUT;
        this.copy = from.copy ?? AGENT_WORLD_COPY_EN;
        this.rows = rowsInWorld(from);
        this.list = from.sessions?.list ?? [];
    }

    private get sessions(): WorldSessions | undefined {
        const { sessions } = this.from;
        return sessions && { ...sessions, list: this.list, sites: sitesAsLaid(fixedSites(), this.layout) };
    }

    things(layout: WorldLayout = this.layout): WorldThing[] { return worldThings(rowsAsLaid(this.rows, layout), this.city); }

    /** The ground of the open session, before anything moved and as it is decided by now. */
    get opened(): { before: PlacedSessionArea | null; after: PlacedSessionArea | null } {
        const { list = [], entered = null } = this.from.sessions ?? {}, of = (all: readonly WorldSessionEntry[]) => {
            const entry = all.find(({ id }) => id === entered);
            return entry ? areaOn(entry) : null;
        };
        return { before: of(list), after: of(this.list) };
    }

    /** The open session's objects, gone along with its area. */
    private objects(): FieldObjects {
        const { before, after } = this.opened, now = fieldObjects(this.from.places);
        const dx = before && after ? after.x - before.x : 0, dz = before && after ? after.y - before.y : 0;
        return dx || dz ? new Map([...now].map(([id, { row, at }]) => [id, { row, at: shifted(at, dx, dz) }])) : now;
    }

    /** What Build's rules are asked with. `patch`: a step that is only thought of. */
    ground(patch: WorldLayoutPatch = {}): BuildGround {
        const next = patchedLayout(this.layout, patch);
        // The step itself is put on the layout by the rule; what only stands along with it (a kiosk's neighbours) is read with it done.
        return { layout: this.layout, places: this.rows, things: this.things(next), objects: this.objects(), sessions: this.sessions, copy: this.copy };
    }

    take(patch: WorldLayoutPatch): void { this.layout = patchedLayout(this.layout, patch); }

    /** Why a session may not stand here now; null when it may. Who nobody placed makes room by the placement rule. */
    areaRefused(id: string, area: SessionArea): string | null {
        const { sessions } = this;
        if (!sessions || !isPlacedArea(area)) return null;
        const placed = { ...sessions, list: sessions.list.filter(({ stand }) => stand.on === 'ground' && !stand.auto) };
        const refusal = groundRefusal(area, inTheWayOf(placed, [id]));
        return refusal && groundText(reasonOf(refusal), this.copy);
    }

    put(id: string, area: SessionArea): void {
        this.list = this.list.map((entry) => (entry.id !== id ? entry : { ...entry, stand: isPlacedArea(area) ? { on: 'ground', auto: false, area } : { on: 'off' } }));
    }
}
