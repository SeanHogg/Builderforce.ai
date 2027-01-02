/**
 * BUILD ON THE GROUND (`worldLayers.ts`, id `build`): while the host has Build on, a press takes hold of what the mode moves
 * (`buildPress.ts`), a drag carries its outline over the ground, green where it may stand and red where it may not, and letting go puts
 * it down. What is chosen in the host's bar (a decoration, "Move here") follows the pointer until the ground is clicked. Empty ground
 * still turns the camera. Mounted only while there is something to do here.
 */

import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { movedPastSlop, pushEscapeLayer, rigOf } from '@builderforce/stage3d/kit';
import type { WorldLayout } from '@builderforce/creation-canvas-contract';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { fillTemplate } from '../../../template';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { BuildTool } from '../../../viewSpec/build/worldBuild';
import { useDeskState, isGroundTask } from '../../../viewSpec/sessions/sessionDesk';
import { standingOf } from '../../../viewSpec/sessions/sessionMoves';
import { StageBusContext, type StageBus } from '../../anchor/stageBus';
import { holdGround } from '../../interaction/groundHold';
import { groundUse } from '../../interaction/groundUse';
import { useOverlayRoot } from '../../interaction/overlayRoot';
import { stageBoxOf } from '../../interaction/stageBox';
import { claimPicks, markAt, stagePickOf } from '../../interaction/stagePick';
import { arrowSteps } from '../field/arrowSteps';
import { bindFieldGestures, type FieldGesturePorts } from '../field/fieldGestures';
import { FieldNotice } from '../field/FieldNotice';
import { fieldObjects } from '../field/fieldObjects';
import { fieldPreviewOf } from '../field/fieldPreview';
import { GROUND_ORDER } from '../field/groundOrder';
import { liftObjects, type Lift } from '../field/liftObjects';
import { toneOf, type GroundPoint } from '../field/ribbons';
import { useRibbonMesh } from '../field/useRibbonMesh';
import { focusGround, worldCameraOf } from '../field/worldCamera';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../hq/siteContext';
import { sessionAt } from '../sessions/sessionGround';
import { clearGround, islandPieces, sceneryLevel } from '../terrain/sceneryLayout';
import { useSceneryGround } from '../terrain/useSceneryGround';
import type { WorldLayerProps } from '../worldLayers';
import { readWorldDevice } from '../worldQuality';
import { withAdvice } from './buildCheck';
import { BuildGhost } from './buildGhost';
import { pickedGround, type BuildHand, type Grab, type Standing } from './buildGrabs';
import { carriedGrab, pressed } from './buildPress';
import { movablesOf } from './movables';
import { paintGrab } from './paintGrab';
import { useLookWhileBuilding } from './useLookWhileBuilding';
import { cityOf, worldThings } from './worldThings';
import './build.css';

const OUTLINE = { y: 0.07, half: 0.12, fill: 0.28 } as const;
/** So much of the view's width from its middle is surely on show, whatever the stage's shape; and so much ground is round a piece the camera goes to. */
const IN_VIEW = 0.25, PICKED_VIEW = 24;

export function BuildLayer({ colors }: WorldLayerProps) {
    const bus = useContext(StageBusContext), site = useContext(WorkspaceSiteContext);
    const build = site?.build, tool = build?.tool, looking = useLookWhileBuilding(tool);
    // A pen or an object that waits for its spot has the ground first.
    if (!bus || !site || !build || !tool || !looking || groundUse(site.editing)) return null;
    return <AtBuild key={site.sessions?.entered ?? ''} bus={bus} site={site} tool={tool} layout={build.layout} canLayout={build.canLayout} colors={colors} />;
}

interface AtBuildProps extends Pick<WorldLayerProps, 'colors'> { bus: StageBus; site: WorkspaceSiteValue; tool: BuildTool; layout: WorldLayout; canLayout: boolean }

function AtBuild({ bus, site, tool, layout, canLayout, colors }: AtBuildProps) {
    const { scene, gl } = useThree();
    const { places, editing, sessions } = site, copy = site.copy ?? AGENT_WORLD_COPY_EN;
    const desk = sessions?.manage?.desk, { task } = useDeskState(desk);
    // A session that is placed or merged has the ground: its own work draws and asks (`SessionWork`).
    const standsDown = task !== null && task.kind !== 'resize' && (isGroundTask(task) || task.kind === 'merge' || task.kind === 'pickMerge');
    const camera = useMemo(() => worldCameraOf(bus), [bus]), ghost = useMemo(() => new BuildGhost(), []), preview = fieldPreviewOf(bus);
    const objects = useMemo(() => fieldObjects(places), [places]);

    const level = useMemo(() => sceneryLevel(readWorldDevice(false)), []), { taken, ground } = useSceneryGround();
    const pieces = useMemo(() => islandPieces(level, taken, ground), [level, taken, ground]);
    const clear = useMemo(() => clearGround(taken, ground), [taken, ground]);

    // The city is laid out again when people move a part of it.
    const [city, setCity] = useState(() => cityOf(bus));
    useEffect(() => { const read = () => setCity(cityOf(bus)); read(); return bus.onPlacement(read); }, [bus]);
    const things = useMemo(() => worldThings(places, city), [places, city]);
    const handNow = (): BuildHand => ({ tool, layout, canLayout, places, objects, sessions, editing, copy, things, clear });
    const live = useRef({ handNow, tool, standsDown, task, pieces });
    live.current = { handNow, tool, standsDown, task, pieces };
    // What "Move here" lists in the host's bar.
    useEffect(() => { live.current.tool.offers(movablesOf(live.current.handNow(), pieces)); },
        [places, objects, things, pieces, layout.decor, canLayout, copy, editing?.editable, editing?.edges]);

    const { paint, carry } = tool;
    const [waiting, setWaiting] = useState<{ grab: Grab; name: string | null } | null>(null);
    /** Where the waiting outline is, for the keys and the button. */
    const spot = useRef<GroundPoint | null>(null), chosen = useRef<BuildTool['paint'] | BuildTool['carry']>(null);

    // What the bar chose is taken in hand, its outline in the middle of what the person looks at.
    useEffect(() => {
        const { handNow: hand, tool: now, pieces: all } = live.current, choice = paint ?? carry;
        // The same choice over ground that changed stays where it is.
        if (chosen.current !== choice) { chosen.current = choice; spot.current = null; }
        if (!choice) { setWaiting(null); return undefined; }
        const held = paint ? { grab: paintGrab(hand(), paint), name: null } : carriedGrab(hand(), carry!, all);
        if (!held || held.grab === 'locked') {
            setWaiting(null);
            now.say(held ? copy.buildLocked : null);
            now.carried();
            return undefined;
        }
        const { grab, name } = held, { x, z } = spot.current ?? camera.view();
        spot.current = { x, z };
        ghost.show(grab.at(x - grab.middle.x, z - grab.middle.z));
        setWaiting({ grab, name });
        return () => ghost.show(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each choice, and again when the ground it is judged on changed
    }, [paint, carry, layout, objects, things, pieces, clear, sessions?.list, sessions?.taken, sessions?.sites, camera, ghost]);

    const refused = (reason: string, { needs = 'land' }: Grab) => live.current.tool.say(withAdvice(reason, needs, copy));
    const aim = (to: GroundPoint): Standing | null => {
        if (!waiting) return null;
        const { grab } = waiting, at = grab.at(to.x - grab.middle.x, to.z - grab.middle.z);
        spot.current = to;
        ghost.show(at);
        return at;
    };
    const putDown = (to: GroundPoint | null) => {
        const at = to && aim(to);
        if (!waiting || !to || !at) return;
        if (at.reason) { refused(at.reason, waiting.grab); return; }
        waiting.grab.drop(to.x - waiting.grab.middle.x, to.z - waiting.grab.middle.z);
        // A decoration stays in hand for the next one; what was carried here is down.
        if (waiting.name !== null) live.current.tool.carried();
    };
    const spotting = useRef({ aim, putDown, refused, waiting });
    spotting.current = { aim, putDown, refused, waiting };

    useEffect(() => (standsDown ? undefined : holdGround(bus)), [bus, standsDown]);
    // While Build is on a click opens nothing. Again after a session's task, which claims them for itself.
    useEffect(() => (standsDown ? undefined : claimPicks(bus, () => true)), [bus, standsDown, task]);
    useEffect(() => pushEscapeLayer(() => { const { tool: now } = live.current; if (!now.drop()) now.leave(); }, 'mode'), []);
    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box || isGroundTask(task)) return undefined;
        box.dataset.groundUse = 'build';
        return () => { delete box.dataset.groundUse; };
    }, [gl, task]);
    // The handles of a session belong to the Session mode: they go with it, and with Build.
    const inSession = tool.mode === 'session';
    useEffect(() => (inSession && desk ? () => { if (desk.state.task?.kind === 'resize') desk.stop(); } : undefined), [inSession, desk]);

    const isWaiting = waiting !== null;
    useEffect(() => (isWaiting ? arrowSteps((dx, dz) => { const at = spot.current; if (at) spotting.current.aim({ x: at.x + dx, z: at.z + dz }); return at !== null; }) : undefined), [isWaiting]);

    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box) return undefined;
        /** Taken hold of by the press under way. */
        let held: { grab: Grab; lift: Lift; from: PointerEvent } | null = null, last: GroundPoint = { x: 0, z: 0 }, carried = false;
        const letGo = () => { held?.lift.restore(); held = null; preview.clear(); ghost.show(null); };
        const ports: FieldGesturePorts = {
            gesture: (shift, e) => {
                const { tool: now, standsDown: down, task: doing, handNow: hand, pieces: all } = live.current;
                if (down) return null;
                if (spotting.current.waiting) return 'place';
                const at = e && camera.groundAt(e.clientX, e.clientY);
                if (!e || !at) return null;
                const holding = hand();
                // The session with handles is dragged and merged by its own work.
                const own = doing?.kind === 'resize' ? standingOf(holding.sessions ?? { list: [] }, doing.id)?.stand.area : null;
                if (own && (shift || sessionAt(at, [{ id: 'own', area: own }]))) return null;
                const corner = gl.domElement.getBoundingClientRect();
                const on = stagePickOf(bus)?.objectAt(e.clientX, e.clientY) ?? markAt(bus, e.clientX - corner.left, e.clientY - corner.top);
                const grab = pressed(holding, { at, on, shift }, all);
                if (grab === 'locked') { now.say(holding.copy.buildLocked); return null; }
                if (!grab) return null;
                held = { grab, lift: liftObjects(scene, grab.lifted), from: e };
                return 'draw';
            },
            cameraPointers: () => rigOf(bus)?.pointers ?? null,
            groundAt: camera.groundAt,
            onMarkStart: () => { last = { x: 0, z: 0 }; carried = false; },
            onMark: (points) => {
                const from = points[0], to = points[points.length - 1];
                if (!held || !from || !to) return;
                last = { x: to.x - from.x, z: to.z - from.z };
                // The pointer's own slop, on the ground: a hand that trembles carries nothing away.
                const view = camera.view(), perPx = view.width / Math.max(1, gl.domElement.clientWidth);
                carried ||= movedPastSlop({ x: 0, y: 0, type: held.from.pointerType }, { clientX: last.x / perPx, clientY: last.z / perPx });
                if (!carried) return;
                held.lift.offset(last.x, last.z);
                if (held.grab.lifted.size) preview.set({ offsets: new Map([...held.grab.lifted].map((id) => [id, last])) });
                ghost.show(held.grab.at(last.x, last.z));
            },
            onMarkEnd: () => {
                const done = held;
                letGo();
                if (!done) return;
                if (!carried) { done.grab.click?.(); return; }
                const { reason } = done.grab.at(last.x, last.z);
                if (reason) spotting.current.refused(reason, done.grab); else done.grab.drop(last.x, last.z);
            },
            onBox: () => undefined, onBoxEnd: () => undefined, onTap: () => undefined,
            onPlaceMove: (at) => { if (at) spotting.current.aim(at); },
            onPlace: (at) => spotting.current.putDown(at),
            onCancel: letGo,
        };
        const unbind = bindFieldGestures(box, gl.domElement, () => ports);
        return () => { letGo(); unbind(); };
    }, [bus, camera, ghost, gl, preview, scene]);

    const picked = useMemo(() => pickedGround(tool.picked, layout, pieces), [tool.picked, layout, pieces]);
    // One chosen from a list may be anywhere: the camera goes to it, once for each choice.
    const found = useRef(picked);
    found.current = picked;
    useEffect(() => {
        const at = found.current, view = camera.view();
        if (!at || (Math.abs(at.x - view.x) < view.width * IN_VIEW && Math.abs(at.z - view.z) < view.width * IN_VIEW)) return;
        focusGround(bus, { ...at, width: PICKED_VIEW, depth: PICKED_VIEW });
    }, [bus, camera, tool.picked]);
    const { nodeEntity: open, errorText: blocked, worldAccent: accent } = colors;
    const outline = useRibbonMesh((ribbons) => {
        if (picked) ribbons.outline(picked, OUTLINE.half, OUTLINE.y, toneOf(accent));
        const css = ghost.standing?.reason ? blocked : open;
        for (const rect of ghost.standing?.rects ?? []) {
            ribbons.strip([{ x: rect.x, z: rect.z - rect.depth / 2 }, { x: rect.x, z: rect.z + rect.depth / 2 }], rect.width / 2, OUTLINE.y, toneOf(css, OUTLINE.fill));
            ribbons.outline(rect, OUTLINE.half, OUTLINE.y, toneOf(css));
        }
    }, [picked, open, blocked, accent, ghost], GROUND_ORDER.outline, ghost);

    // "Move here" has a button that puts it down, for who has no pointer; a decoration is named in the host's bar.
    useOverlayRoot(gl.domElement.parentElement, waiting ? <FieldNotice key={waiting.name ?? paint ?? ''} text={fillTemplate(copy.placeHint, { name: waiting.name ?? copy.buildDecoration })}
        onPress={() => putDown(spot.current)} onCancel={() => { live.current.tool.drop(); }} /> : null);
    return <group scale={U}><primitive object={outline} /></group>;
}
