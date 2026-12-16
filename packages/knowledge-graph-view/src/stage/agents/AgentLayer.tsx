import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedMesh, LineBasicMaterial, LineSegments } from 'three';
import { useThree } from '@react-three/fiber';
import { ANCHOR_OFFSET, CROWD_COLUMNS, CROWD_SPACING, agentLayerFrame, projectedAgentPlates, visibleAgents, type SlotPosition } from '@builderforce/agent-world/stage';
import type { WorldActivity } from '../../viewSpec/worldActivity';
import { WorldAskCard } from '../../viewSpec/WorldAskCard';
import { pathOf } from '../../graphModel';
import type { ThemeColors } from '../../scene/themeColors';
import type { Placement } from '../types';
import type { StageBus } from '../anchor/stageBus';
import { slotTopY } from '../anchor/useSlotAnchor';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { agentGeometry } from '@builderforce/stage3d/stage';
import { worldMaterial } from '../world/worldMaterial';

const noProjection = new Map<string, { x: number; y: number }>();

export function agentLayout(activity: WorldActivity, keys: readonly string[], placement: Placement, bus: StageBus) {
    const focused = new Set(activity.agents.map(a => a.focus).filter(Boolean));
    const slots: SlotPosition[] = [];
    keys.forEach((key, i) => {
        if (i >= placement.scale.length || !focused.size) return;
        const ref = key.startsWith('node:') ? key.slice(5) : key;
        const ids = [key, ref, ...(key.startsWith('node:') ? [pathOf(ref)] : [])];
        for (const id of new Set(ids)) {
            if (!id || !focused.has(id)) continue;
            const door = placement.agentDoors?.[i];
            slots.push(door ? { id, x: door[0], y: door[1] * bus.extrudeScale(), z: door[2] }
                : { id, x: placement.position[i * 3]!, y: slotTopY(bus, placement, i), z: placement.position[i * 3 + 2]! });
            focused.delete(id);
        }
    });
    const shown = visibleAgents(activity.agents, activity.hiddenChats);
    const target = placement.rig.home.target;
    const world = placement.cacheKey.split('|')[1] === 'world';
    const unit = world ? U : Math.max(1, Math.min(U, Math.max(placement.bounds.max[0] - placement.bounds.min[0], placement.bounds.max[2] - placement.bounds.min[2]) / 75));
    const slotIds = new Set(slots.map(slot => slot.id));
    const count = shown.filter(a => !a.focus || !slotIds.has(a.focus)).length;
    const crowd = { origin: { x: (world && placement.level?.level === 'world' ? 0 : target[0]) - (Math.max(1, Math.min(CROWD_COLUMNS, count)) - 1) * unit * CROWD_SPACING / 2,
        y: Math.max(0, placement.bounds.min[1]), z: world && placement.level?.level === 'world' ? 0 : target[2] },
        spacing: CROWD_SPACING * unit, anchorOffset: { x: ANCHOR_OFFSET.x * unit, y: ANCHOR_OFFSET.y * unit, z: ANCHOR_OFFSET.z * unit } };
    const frame = agentLayerFrame({ agents: activity.agents, slots, projected: noProjection, hiddenChats: activity.hiddenChats,
        ...(activity.focusedChat ? { focusedChatId: activity.focusedChat } : {}), crowd });
    return { shown, frame, unit };
}
export type ActivityLayout = ReturnType<typeof agentLayout>;

/** One instanced draw for the crowd and one line-segment draw for every working tether. */
export function AgentMeshes({ layout, colors }: { layout: ActivityLayout; colors: ThemeColors }) {
    const invalidate = useThree(s => s.invalidate);
    const capacity = 2 ** Math.ceil(Math.log2(Math.max(1, layout.shown.length)));
    const mesh = useMemo(() => {
        const crowd = new InstancedMesh(agentGeometry(layout.unit), worldMaterial(undefined, { vertexColors: true }), capacity);
        // Lit by the world rig; the figures cast the sun's shadow on the ground and the plaza.
        crowd.castShadow = true;
        crowd.name = 'world-agent-instances';
        crowd.frustumCulled = false;
        crowd.instanceMatrix.setUsage(DynamicDrawUsage);
        return crowd;
    }, [capacity, layout.unit]);
    const lines = useMemo(() => {
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(DynamicDrawUsage));
        const tethers = new LineSegments(g, new LineBasicMaterial({ transparent: true, opacity: .75 }));
        tethers.name = 'world-agent-tethers';
        tethers.frustumCulled = false;
        return tethers;
    }, [capacity]);
    useLayoutEffect(() => {
        mesh.count = layout.frame.poses.length;
        mesh.instanceMatrix.array.set(layout.frame.matrices);
        mesh.instanceMatrix.needsUpdate = true;
        const bg = new Color(colors.bg);
        layout.shown.forEach((agent, i) => {
            const c = new Color(agent.waiting ? colors.warnTop : colors.worldAccent);
            mesh.setColorAt(i, c.lerp(bg, 1 - layout.frame.dim[i]!.opacity));
        });
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        const positions = lines.geometry.getAttribute('position') as BufferAttribute;
        layout.frame.tethers.forEach(({ tether: { from, to } }, i) => {
            positions.setXYZ(i * 2, from.x, from.y + .4 * layout.unit, from.z);
            positions.setXYZ(i * 2 + 1, to.x, to.y, to.z);
        });
        positions.needsUpdate = true;
        lines.geometry.setDrawRange(0, layout.frame.tethers.length * 2);
        lines.material.color.set(colors.worldAccent);
        invalidate();
    }, [mesh, lines, colors, layout, invalidate]);
    useEffect(() => () => { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }, [mesh]);
    useEffect(() => () => { lines.geometry.dispose(); lines.material.dispose(); }, [lines]);
    return <><primitive object={mesh} /><primitive object={lines} /></>;
}

export function AgentPlates({ activity, layout, bus }: { activity: WorldActivity; layout: ActivityLayout; bus: StageBus }) {
    const container = useRef<HTMLDivElement>(null);
    const move = useCallback(() => {
        const projector = bus.projector;
        if (!container.current || !projector) return;
        const projected = new Map<string, { x: number; y: number }>();
        const xy = new Float64Array(2);
        for (const pose of layout.frame.poses) {
            if (projector.project(pose.x, pose.y + 2 * layout.unit, pose.z, xy)
                && xy[0]! >= 0 && xy[1]! >= 0 && xy[0]! <= projector.width && xy[1]! <= projector.height) {
                projected.set(pose.agentId, { x: xy[0]!, y: xy[1]! });
            }
        }
        const byId = projectedAgentPlates(layout.shown, projected, activity.focusedChat);
        for (const el of Array.from(container.current.children) as HTMLElement[]) {
            const id = el.dataset.agent!, plate = byId.get(id), at = projected.get(id);
            el.hidden = !plate?.visible || !at;
            if (el.hidden || !at) continue;
            el.dataset.dot = String(plate?.dot === true);
            el.style.left = Math.round(at.x) + 'px';
            el.style.top = Math.round(at.y) + 'px';
        }
    }, [activity.focusedChat, layout, bus]);
    useLayoutEffect(() => { move(); return bus.onFrame(move); }, [move, bus]);
    return <div ref={container} className="aw-agent-plates">{layout.shown.map((agent, i) =>
        <div key={agent.id} data-agent={agent.id} style={{ opacity: layout.frame.dim[i]!.opacity }} hidden>
            <button type="button" className="aw-agent-name ds-plate" aria-label={agent.name ?? agent.role} onClick={() => activity.selectAgent(agent.id)}>
                <span>{agent.name ?? agent.role}</span>
            </button>
            {activity.cards.filter(c => c.agentId === agent.id && c.presentation === 'agent').map(card =>
                <WorldAskCard key={card.id} card={card} activity={activity} />)}
        </div>)}</div>;
}
