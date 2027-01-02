/**
 * The World's layer of sessions (`worldLayers.ts`, id `session-areas`): every session on the ground as its coloured area with its
 * label, all areas in one draw. The entered one is lit; its board's objects stand in it, drawn by their own layers. What stands in the
 * others, and in it until those are there, is drawn here (`SessionObjects`). A click on another area enters it.
 */

import { useContext, useMemo } from 'react';
import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type { CSSProperties } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { canChoose, chooseSession, isManaged } from '../../../viewSpec/sessions/sessionActions';
import { standsOnGround, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { wholeGround } from '../../../viewSpec/worldTowns';
import { WorldFiguresContext } from '../../agents/figureMotion';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { GROUND_ORDER } from '../field/groundOrder';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { useWholeView } from '../field/useWholeView';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { drawArea } from './areaRibbons';
import { groundRectOfArea, sessionAt } from './sessionGround';
import { SessionObjects } from './SessionObjects';
import { SessionPlates } from './SessionPlates';
import { SessionWork } from './SessionWork';
import { useGroundClicks } from './useGroundClicks';

export function SessionAreas({ world }: WorldLayerProps) {
    const bus = useContext(StageBusContext);
    const sessions = useContext(WorkspaceSiteContext)?.sessions;
    return bus && sessions ? <Areas bus={bus} sessions={sessions} world={world} /> : null;
}

/** drei `Html` holds the labels' box still over the whole canvas. */
const fillCanvas = (_object: unknown, _camera: unknown, size: { width: number; height: number }) => [size.width / 2, size.height / 2];
const CLICK_THROUGH: CSSProperties = { pointerEvents: 'none' };

function Areas({ bus, sessions, world }: { bus: StageBus; sessions: WorldSessions } & Pick<WorldLayerProps, 'world'>) {
    const site = useContext(WorkspaceSiteContext), line = world?.sessionLine;
    const canvas = useThree((state) => state.gl.domElement);
    const copy = site?.copy ?? AGENT_WORLD_COPY_EN;
    const { entered, list } = sessions;
    const standing = useMemo(() => list.filter(standsOnGround), [list]);
    const mesh = useRibbonMesh((ribbons) => {
        for (const { id, stand: { area } } of standing) drawArea(ribbons, groundRectOfArea(area), area.hue, id === entered, line);
    }, [standing, entered, line], GROUND_ORDER.area);
    const places = site?.places;
    // Until the entered board's objects are there, and where it cannot be read, its session shows what the list tells of it, as before.
    const boardStands = useMemo(() => places?.some(({ object }) => object) ?? false, [places]);
    const shell = useContext(WorldFiguresContext) ?? undefined;
    useWholeView(bus, useMemo(() => wholeGround(places ?? [], list), [places, list]), entered, site?.panelShare, canvas, shell);
    const choose = (id: string) => chooseSession(sessions, id);
    useGroundClicks(bus, (point) => {
        const id = sessionAt(point, standing.map((session) => ({ id: session.id, area: session.stand.area })));
        return id && canChoose(sessions, id) ? id : null;
    }, choose);

    return <>
        <group scale={U}>
            <primitive object={mesh} />
            {world && <SessionObjects bus={bus} sessions={standing} drawn={boardStands ? entered : null} world={world} />}
        </group>
        <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[1, 0]}>
            <SessionPlates bus={bus} sessions={standing} entered={entered} copy={copy} onEnter={choose} />
        </Html>
        {isManaged(sessions) ? <SessionWork bus={bus} sessions={sessions} copy={copy} panelShare={site?.panelShare} /> : null}
    </>;
}