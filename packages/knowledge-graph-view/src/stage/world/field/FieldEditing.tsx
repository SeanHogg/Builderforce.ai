/**
 * The field being edited: it joins the host's editing port to the stage. It hands the host the camera, keeps the one selection in
 * step (`useFieldSelection`), binds the ground's gestures (`fieldGestures`) and mounts the DOM that stands on the field: the grips,
 * the connections' words, the selecting box and what the field waits for. It owns no rule about objects: the host does.
 */

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import { rigOf } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { fillTemplate } from '../../../template';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import { WorldModeContext } from '../../../viewSpec/worldMode';
import type { StageBus } from '../../anchor/stageBus';
import { groundUse } from '../../interaction/groundUse';
import { useOverlayRoot } from '../../interaction/overlayRoot';
import { stageBoxOf } from '../../interaction/stageBox';
import { claimPicks, stagePickOf } from '../../interaction/stagePick';
import { centreOf } from '../../interaction/targets';
import { EdgeLabels } from './EdgeLabels';
import { fieldDrags } from './fieldDrags';
import { bindFieldGestures, type ClientBox, type FieldGesturePorts } from './fieldGestures';
import { FieldGrips } from './FieldGrips';
import { FieldNotice } from './FieldNotice';
import { PeopleCursors } from './FieldPeople';
import { FieldSign } from './FieldSign';
import type { FieldObjects } from './fieldObjects';
import type { FieldPreview } from './fieldPreview';
import { objectsInBox, type ScreenBox } from './fieldScreen';
import { SelectingBox } from './SelectingBox';
import { useFieldSelection } from './useFieldSelection';
import { useSettledView } from './useSettledView';
import { worldCameraOf } from './worldCamera';
import './field.css';

type Armed = { from: string; outlet?: string } | null;

export function FieldEditing({ bus, editing, objects, preview }: { bus: StageBus; editing: WorldEditing; objects: FieldObjects; preview: FieldPreview }) {
    const { scene, gl } = useThree();
    const host = gl.domElement.parentElement;
    const { mode } = useContext(WorldModeContext);
    const copy = useContext(WorldGraphContext)?.copy ?? AGENT_WORLD_COPY_EN;
    const [armed, setArmed] = useState<Armed>(null);
    const walking = mode === 'walk';
    const camera = useMemo(() => worldCameraOf(bus), [bus]);
    const live = useRef({ editing, objects, walking });
    live.current = { editing, objects, walking };

    const { onCamera } = editing;
    useEffect(() => { onCamera(camera); return () => onCamera(null); }, [camera, onCamera]);
    useSettledView(bus, camera, editing.onView);
    useFieldSelection(bus, editing, objects);
    useEffect(() => () => preview.clear(), [preview]);

    /** The waiting object goes down here (design units). */
    const putDown = useCallback((x: number, z: number) => { preview.clear(); live.current.editing.placing?.at(x, z); }, [preview]);
    const use = groundUse(editing), placingNow = use === 'place';
    // Said on the stage's box, for the plates and signs other layers stand over the ground (`worldOverlays.css`, `field.css`).
    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box || !use) return undefined;
        box.dataset.groundUse = use;
        return () => { delete box.dataset.groundUse; };
    }, [gl, use]);

    // A connection waiting for its other end takes the next pick, by badge, key or click. One whose start is gone waits no more.
    // So does an object waiting for its spot, which comes first: picking another object puts it down there and opens nothing.
    const from = armed && objects.has(armed.from) && editing.editable ? armed : null;
    useEffect(() => {
        if (placingNow) return claimPicks(bus, (t) => { const [x, z] = centreOf(t); putDown(x / U, z / U); return true; });
        return from ? claimPicks(bus, (t) => {
            setArmed(null);
            if (live.current.editing.canConnect(from.from, t.key)) live.current.editing.connect(from.from, t.key, from.outlet);
            return true;
        }) : undefined;
    }, [bus, from, placingNow, putDown]);

    useEffect(() => {
        const box = stageBoxOf(gl.domElement);
        if (!box) return undefined;
        const local = ({ left, top, right, bottom }: ClientBox): ScreenBox => {
            const r = box.getBoundingClientRect();
            return { left: left - r.left, top: top - r.top, right: right - r.left, bottom: bottom - r.top };
        };
        /** The pen of the stroke under way, as it was put down: the ground under the board may move before the stroke ends. */
        let pen: WorldEditing['pen'] = null;
        const ports: FieldGesturePorts = {
            gesture: (shift) => {
                const now = live.current;
                if (now.walking) return null;
                return groundUse(now.editing) ?? (shift || now.editing.gesture === 'select' ? 'box' : null);
            },
            cameraPointers: () => rigOf(bus)?.pointers ?? null,
            groundAt: camera.groundAt,
            onMark: (points) => preview.set({ mark: points }),
            onMarkStart: () => { pen = live.current.editing.pen; },
            onMarkEnd: (points) => { preview.clear(); pen?.stroke(points); },
            onBox: (client) => { const b = local(client); preview.set({ box: { left: b.left, top: b.top, width: b.right - b.left, height: b.bottom - b.top } }); },
            onBoxEnd: (client, add) => {
                preview.clear();
                if (bus.projector) live.current.editing.select(objectsInBox(bus.projector, live.current.objects, local(client)), add ? 'add' : 'only');
            },
            onTap: (x, y, add) => {
                const on = stagePickOf(bus)?.objectAt(x, y);
                if (on && live.current.objects.has(on.key)) live.current.editing.select([on.key], 'toggle');
                else if (!add) live.current.editing.select([], 'only');
            },
            onPlaceMove: (at) => {
                const placing = live.current.editing.placing;
                preview.set({ ghost: at && placing ? { ...at, width: placing.width, depth: placing.depth } : null });
            },
            onPlace: (at) => putDown(at.x, at.z),
            onCancel: () => preview.clear(),
        };
        return bindFieldGestures(box, gl.domElement, () => ports);
    }, [bus, gl, camera, preview, putDown]);

    const grips = useMemo(() => fieldDrags(bus, scene, preview, () => live.current,
        (id, outlet) => setArmed((cur) => (cur?.from === id && cur.outlet === outlet ? null : { from: id, ...(outlet ? { outlet } : {}) }))), [bus, scene, preview]);

    const { placing, people, sign } = editing;
    useOverlayRoot(host, <>
        {walking ? null : <EdgeLabels bus={bus} edges={editing.edges} objects={objects} preview={preview} />}
        {sign && !walking ? <FieldSign bus={bus} sign={sign} /> : null}
        {people ? <PeopleCursors bus={bus} people={people} /> : null}
        <FieldGrips bus={bus} copy={copy} objects={objects} selected={editing.selected} designing={mode === 'design'}
            hidden={walking || !!use || !editing.editable} connectable={editing.connectable} armed={from} preview={preview} ports={grips} />
        <SelectingBox preview={preview} />
        {placing ? <FieldNotice key="placing" text={fillTemplate(copy.placeHint, { name: placing.name })}
            onPress={() => { const view = camera.view(); putDown(view.x, view.z); }} onCancel={() => { preview.clear(); placing.cancel(); }} /> : null}
        {from && !placing ? <FieldNotice key="connecting" text={connectText(copy, objects, from.from)} onCancel={() => setArmed(null)} /> : null}
    </>);
    return null;
}

function connectText(copy: AgentWorldCopy, objects: FieldObjects, id: string): string {
    return fillTemplate(copy.connectPick, { name: objects.get(id)?.row.title });
}
