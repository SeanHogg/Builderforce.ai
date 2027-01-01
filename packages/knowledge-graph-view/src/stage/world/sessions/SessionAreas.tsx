/**
 * The World's layer of sessions (`worldLayers.ts`, id `session-areas`): every session on the ground as its coloured area with its
 * label. The entered one is lit; its objects stand in it, drawn by their own layers. Of the others only the area and the label are
 * drawn, all areas in one draw. A click on another area enters it.
 */

import { useContext, useMemo } from 'react';
import { Html } from '@react-three/drei';
import type { CSSProperties } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { sessionTone, standsOnGround, type StandingSession, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { wholeGround } from '../../../viewSpec/worldTowns';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { toneOf, type Ribbons } from '../field/ribbons';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { useWholeView } from '../field/useWholeView';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { groundRectOfArea, sessionAt } from './sessionGround';
import { SessionPlates } from './SessionPlates';
import { useGroundClicks } from './useGroundClicks';

/** Over the land, under what stands or is drawn on it. */
const AREA_Y = 0.02;
const AREA_ORDER = 1;
/** The mockup's: an area lies faintly on the land, the entered one clearly. */
const FILL = { entered: 0.24, other: 0.12 } as const;
const EDGE = { entered: 0.14, other: 0.08 } as const;

export function SessionAreas(_props: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const sessions = useContext(WorkspaceSiteContext)?.sessions;
    return bus && sessions ? <Areas bus={bus} sessions={sessions} /> : null;
}

/** One session's ground: filled, and its edge drawn round it. */
function drawArea(ribbons: Ribbons, { stand: { area } }: StandingSession, entered: boolean): void {
    const tone = sessionTone(area.hue), rect = groundRectOfArea(area), how = entered ? 'entered' : 'other';
    ribbons.strip([{ x: rect.x, z: area.y }, { x: rect.x, z: area.y + area.h }], area.w / 2, AREA_Y, toneOf(tone, FILL[how]));
    ribbons.outline(rect, EDGE[how], AREA_Y, toneOf(tone, entered ? 1 : 0.8));
}

/** drei `Html` holds the labels' box still over the whole canvas. */
const fillCanvas = (_object: unknown, _camera: unknown, size: { width: number; height: number }) => [size.width / 2, size.height / 2];
const CLICK_THROUGH: CSSProperties = { pointerEvents: 'none' };

function Areas({ bus, sessions }: { bus: StageBus; sessions: WorldSessions }) {
    const site = useContext(WorkspaceSiteContext);
    const copy = site?.copy ?? AGENT_WORLD_COPY_EN;
    const { entered, list } = sessions;
    const standing = useMemo(() => list.filter(standsOnGround), [list]);
    const mesh = useRibbonMesh((ribbons) => { for (const session of standing) drawArea(ribbons, session, session.id === entered); }, [standing, entered], AREA_ORDER);
    const places = site?.places;
    useWholeView(bus, useMemo(() => wholeGround(places ?? [], list), [places, list]), entered, site?.panelShare);
    useGroundClicks(bus, (point) => {
        const id = sessionAt(point, standing.map((session) => ({ id: session.id, area: session.stand.area })));
        return id && id !== entered ? id : null;
    }, sessions.enter);

    return <>
        <group scale={U}><primitive object={mesh} /></group>
        <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[1, 0]}>
            <SessionPlates bus={bus} sessions={standing} entered={entered} copy={copy} onEnter={sessions.enter} />
        </Html>
    </>;
}