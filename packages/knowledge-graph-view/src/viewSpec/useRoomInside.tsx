/**
 * Being in the HQ's building: the piece a person went inside of and the level they look at (`WorldRoom.view`), as the shell's own
 * pieces: the breadcrumb that grows with each piece entered (the one path, `joinScene`), the step out for Esc, and the elevator
 * between the levels (the code buildings' own, `WorldElevator`). Nothing while a person is away from the city.
 */
import { useMemo, type ReactNode } from 'react';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS, type KnowledgeGraphLabels } from '../labels';
import { roomTrail } from '../roomDesigner/roomView';
import { WorldElevator } from '../stage/host/WorldElevator';
import type { AgentWorldCopy, WorldRoom } from './agentWorldTypes';
import { joinScene } from './interior/interiorLevel';
import type { SceneChrome } from './worldGraph';
import { useNarrowViewport } from './WorldViewsMenu';

/** The ground's row: no level has this id, as a level's own is never empty. */
const GROUND = '@ground';

export interface RoomInside {
    /** The path with the pieces a person is inside of at its end. */
    scene: SceneChrome | null;
    /** Out of the piece, into the one around it. Undefined outside every piece. */
    leave: (() => void) | undefined;
    /** Undefined for a room with one storey. */
    elevator: ReactNode;
}

export interface RoomInsideInputs {
    room: WorldRoom | undefined;
    copy: AgentWorldCopy;
    labels: KnowledgeGraphLabels | undefined;
    /** The path so far: the city, and what a person drilled into. */
    outer: SceneChrome | null;
    /** Another view, or inside another object: the HQ is not on show. */
    away: boolean;
}

/** The storeys from the highest down, the ground as the first floor and the basements under it. */
function storeys(design: CanvasRoomDesign, ground: string) {
    const levels = [...(design.levels ?? [])].sort((a, b) => b.elevation - a.elevation);
    const above = levels.filter((level) => level.elevation >= 0);
    return [
        ...above.map(({ id, name }, index) => ({ id, name, number: above.length + 1 - index })),
        { id: GROUND, name: ground, number: 1 },
        ...levels.slice(above.length).map(({ id, name }, index) => ({ id, name, number: -1 - index })),
    ];
}

export function useRoomInside({ room, copy, labels = DEFAULT_KNOWLEDGE_GRAPH_LABELS, outer, away }: RoomInsideInputs): RoomInside {
    const design = room?.design;
    const inside = room?.view?.inside ?? null;
    const trail = useMemo(() => (design ? roomTrail(design, inside) : []), [design, inside]);
    const view = room?.view;
    const narrow = useNarrowViewport();
    if (!design || !view || away || (outer?.crumbs.length ?? 0) > 1) return { scene: outer, leave: undefined, elevator: undefined };
    const names = trail.map((piece) => room.pieceName?.(piece) ?? copy.furniture);
    const to = (frames: number) => view.enter(trail[frames - 1]?.id ?? null);
    const shown = view.level === null ? GROUND : view.level;
    return {
        scene: trail.length ? joinScene(outer, copy.home, names, to) : outer,
        leave: trail.length ? () => to(trail.length - 1) : undefined,
        elevator: design.levels?.length ? <div className="hud aw-elevator" data-testid="agent-world-room-elevator">
            <WorldElevator narrow={narrow} zoom={labels.surface.zoom}
                elevator={{ buildingId: 'hq', floors: storeys(design, copy.roomGround).map(({ id, name, number }) => ({ layerId: id, number, label: name, selected: shown === id })) }}
                onFloor={(_building, id) => view.showLevel(id === GROUND ? null : id)}
                {...(shown === undefined ? {} : { onLeave: () => view.showLevel(undefined), leaveLabel: copy.roomWhole })} />
        </div> : undefined,
    };
}
