/**
 * The World's layer of sessions (`worldLayers.ts`, id `session-areas`): every session on the ground as its coloured area with its
 * label. The entered one is lit; its objects stand in it, drawn by their own layers. Of the others only the area and the label are
 * drawn, all areas in one draw. A click on another area enters it.
 */

import { useContext, useEffect, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type { CSSProperties } from 'react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { sessionTone, standsOnGround, type StandingSession, type WorldSessions } from '../../../viewSpec/sessions/worldSessions';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { groundUse } from '../../interaction/groundUse';
import { stageBoxOf } from '../../interaction/stageBox';
import { stagePickOf } from '../../interaction/stagePick';
import { HQ_YARD } from '../field/groundOnShow';
import { boundsOf } from '../field/placedSlots';
import { toneOf, type Ribbons } from '../field/ribbons';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { worldCameraOf } from '../field/worldCamera';
import { WorkspaceSiteContext } from '../hq/siteContext';
import type { WorldLayerProps } from '../worldLayers';
import { bindSessionClicks, type SessionClickPorts } from './sessionClicks';
import { groundRectOfArea, sessionAt } from './sessionGround';
import { SessionPlates } from './SessionPlates';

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
    const { mode } = useContext(WorldModeContext);
    const copy = useContext(WorldGraphContext)?.copy ?? AGENT_WORLD_COPY_EN;
    const { gl } = useThree();
    const { entered, list } = sessions;
    const standing = useMemo(() => list.filter(standsOnGround), [list]);
    const mesh = useRibbonMesh((ribbons) => { for (const session of standing) drawArea(ribbons, session, session.id === entered); }, [standing, entered], AREA_ORDER);
    useSessionCamera(bus, standing, entered);

    const ports = useRef<SessionClickPorts>(null!);
    ports.current = {
        taken: (x, y) => {
            if (mode === 'walk' || groundUse(site?.editing)) return true;
            const box = gl.domElement.getBoundingClientRect();
            return stagePickOf(bus)?.objectAt(x, y) != null || bus.pick(x - box.left, y - box.top) != null;
        },
        sessionAt: (x, y) => {
            const at = stagePickOf(bus)?.groundAt(x, y);
            const id = at && sessionAt({ x: at[0] / U, z: at[1] / U }, standing.map((session) => ({ id: session.id, area: session.stand.area })));
            return id && id !== entered ? id : null;
        },
        enter: sessions.enter,
    };
    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        return box ? bindSessionClicks(box, gl.domElement, () => ports.current) : undefined;
    }, [gl]);

    return <>
        <group scale={U}><primitive object={mesh} /></group>
        <Html fullscreen calculatePosition={fillCanvas} style={CLICK_THROUGH} zIndexRange={[1, 0]}>
            <SessionPlates bus={bus} sessions={standing} entered={entered} copy={copy} onEnter={sessions.enter} />
        </Html>
    </>;
}

/**
 * Entering a session flies to it, leaving one flies out over all of them. The board of the entered session may then show the view it
 * was left with: it asks the camera later, so its view wins. A camera somebody already moved is not taken from them by a list that
 * only now arrived.
 */
function useSessionCamera(bus: StageBus, standing: readonly StandingSession[], entered: string | null): void {
    const shown = useRef<string | null>(null);
    const opening = useRef<{ x: number; z: number; width: number } | null>(null);
    useEffect(() => { opening.current = worldCameraOf(bus).view(); }, [bus]);
    const area = standing.find(({ id }) => id === entered)?.stand.area;
    const known = entered === null ? standing.length > 0 : area !== undefined;
    useEffect(() => {
        const key = entered ?? '';
        if (!known || shown.current === key) return;
        const first = shown.current === null;
        shown.current = key;
        const camera = worldCameraOf(bus);
        if (first && entered === null) {
            const now = camera.view(), then = opening.current;
            if (then && (then.x !== now.x || then.z !== now.z || then.width !== now.width)) return;
        }
        const rect = area ? groundRectOfArea(area) : boundsOf([HQ_YARD, ...standing.map(({ stand }) => groundRectOfArea(stand.area))]);
        if (rect) camera.focus(rect);
        // The area as it is when the session is entered: one that is moved later does not pull the camera along.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bus, entered, known]);
}
