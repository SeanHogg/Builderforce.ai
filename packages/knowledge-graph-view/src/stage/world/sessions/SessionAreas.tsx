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
import { canChoose, chooseSession, isManaged } from '../../../viewSpec/sessions/sessionActions';
import { standsOnGround, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { wholeGround } from '../../../viewSpec/worldTowns';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { GROUND_ORDER } from '../field/groundOrder';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { useWholeView } from '../field/useWholeView';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { drawArea } from './areaRibbons';
import { groundRectOfArea, sessionAt } from './sessionGround';
import { SessionPlates } from './SessionPlates';
import { SessionWork } from './SessionWork';
import { useGroundClicks } from './useGroundClicks';

export function SessionAreas({ world }: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const sessions = useContext(WorkspaceSiteContext)?.sessions;
    return bus && sessions ? <Areas bus={bus} sessions={sessions} line={world?.sessionLine} /> : null;
}

/** drei `Html` holds the labels' box still over the whole canvas. */
const fillCanvas = (_object: unknown, _camera: unknown, size: { width: number; height: number }) => [size.width / 2, size.height / 2];
const CLICK_THROUGH: CSSProperties = { pointerEvents: 'none' };

function Areas({ bus, sessions, line }: { bus: StageBus; sessions: WorldSessions; line: string | undefined }) {
    const site = useContext(WorkspaceSiteContext);
    const copy = site?.copy ?? AGENT_WORLD_COPY_EN;
    const { entered, list } = sessions;
    const standing = useMemo(() => list.filter(standsOnGround), [list]);
    const mesh = useRibbonMesh((ribbons) => {
        for (const { id, stand: { area } } of standing) drawArea(ribbons, groundRectOfArea(area), area.hue, id === entered, line);
    }, [standing, entered, line], GROUND_ORDER.area);
    const places = site?.places;
    useWholeView(bus, useMemo(() => wholeGround(places ?? [], list), [places, list]), entered, site?.panelShare);
    const choose = (id: string) => chooseSession(sessions, id);
    useGroundClicks(bus, (point) => {
        const id = sessionAt(point, standing.map((session) => ({ id: session.id, area: session.stand.area })));
        return id && canChoose(sessions, id) ? id : null;
    }, choose);

    return <>
        <group scale={U}><primitive object={mesh} /></group>
        <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[1, 0]}>
            <SessionPlates bus={bus} sessions={standing} entered={entered} copy={copy} onEnter={choose} />
        </Html>
        {isManaged(sessions) ? <SessionWork bus={bus} sessions={sessions} copy={copy} panelShare={site?.panelShare} /> : null}
    </>;
}