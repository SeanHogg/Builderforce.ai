/**
 * The interactive objects on the stage this frame, from the three places they already live — never a second scene model:
 *
 * - the stage's marks (`Placement.level.children`): buildings at the world level, rooms inside one, parts inside an object;
 * - the crowd (`ActivityLayout`): every shown agent, an `ask` when it waits on a person;
 * - the scene's tagged groups (`handleTag` on `userData`): landmarks, lots, kiosks, board cards, furniture, the elevator.
 *   A tag whose key is a shell place row's id is that place (its select and Open go through `openPlace`).
 */

import { Box3, type Object3D } from 'three';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import type { ActivityLayout } from '../agents/AgentLayer';
import type { Placement } from '../types';
import { agentKey, readHandleTag, type InteractKind, type Target } from './affordances';
import { kindOfPlace } from '../world/placeRegistry';
import type { PlaceAnchor } from '../world/placeAnchors';

/** A figure's box: this many crowd units wide and tall. */
const AGENT_HALF = 0.6, AGENT_TALL = 2.2;
/** A ring sits this much wider than its object. */
const RING_GROW = 1.08;

/** A mark's footprint is never drawn smaller than this (world units). */
const MARK_MIN = 1;

export function markTargets(placement: Placement | null, extrude: number): Target[] {
    const level = placement?.level;
    if (!placement || !level) return [];
    const kindOf = ({ kind }: { kind: string }): InteractKind => (level.level === 'world' ? 'building' : level.level !== 'inside' ? 'room' : kind === 'room' ? 'partRoom' : 'part');
    const out: Target[] = [];
    for (const child of level.children) {
        const s = child.slot;
        if (s < 0 || s >= placement.scale.length || !(placement.scale[s]! > 0)) continue;
        const x = placement.position[s * 3]!, y = placement.position[s * 3 + 1]!, z = placement.position[s * 3 + 2]!;
        const hw = Math.max(MARK_MIN, child.w / 2), hd = Math.max(MARK_MIN, child.d / 2);
        const top = y + Math.max(child.h, placement.extrude[s] ?? 0) * extrude;
        out.push({ key: child.key, kind: kindOf(child), name: child.name, source: 'mark', ref: child.key, slot: s,
            min: [x - hw, y, z - hd], max: [x + hw, top, z + hd], radius: Math.max(hw, hd) * RING_GROW });
    }
    return out;
}

/**
 * Inside a building: one elevator stop per floor you are not on (kind `elevator`), boxed round that floor's rooms (the room
 * marks `rooms`, matched through `slotOf`); its Enter takes the elevator there. None outside a building.
 */
export function floorTargets(placement: Pick<Placement, 'worldFloors' | 'level'> | null, rooms: readonly Target[], slotOf: (key: string) => number): Target[] {
    const elevator = placement?.worldFloors;
    if (!elevator || !placement?.level || placement.level.level === 'world') return [];
    const out: Target[] = [];
    for (const floor of elevator.floors) {
        if (floor.selected) continue;
        const slots = new Set((floor.files ?? []).map(slotOf));
        const on = rooms.filter((room) => room.slot >= 0 && slots.has(room.slot));
        if (!on.length) continue;
        const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
        for (const room of on) for (let k = 0; k < 3; k += 1) { min[k] = Math.min(min[k]!, room.min[k]!); max[k] = Math.max(max[k]!, room.max[k]!); }
        out.push({ key: `floor:${floor.layerId}`, kind: 'elevator', name: floor.label, source: 'floor', ref: floor.layerId, slot: -1, min, max,
            radius: Math.max(max[0] - min[0], max[2] - min[2]) / 2 * RING_GROW });
    }
    return out;
}

export interface AgentSource {
    agents: readonly LayerAgent[];
    cards: readonly { id: string; agentId: string }[];
}

/**
 * `slotOf` maps an agent's focus (a mark key) to its stage slot, -1 when it has none on show. `figureOf` is where the agent's
 * figure IS (the stage's ONE walker map, `figureMotion`): the badge, rim, ring and bar sit on the walking figure, not on the
 * stop it walks to. A figure not drawn yet stands on its pose.
 */
export function agentTargets(crowd: ActivityLayout | null, activity: AgentSource | null, slotOf: (key: string) => number,
    figureOf: (agentId: string) => { x: number; y: number; z: number } | undefined = () => undefined): Target[] {
    if (!crowd || !activity) return [];
    const byId = new Map(crowd.shown.map((agent) => [agent.id, agent]));
    const half = AGENT_HALF * crowd.unit, tall = AGENT_TALL * crowd.unit;
    const out: Target[] = [];
    for (const goal of crowd.frame.poses) {
        const agent = byId.get(goal.agentId);
        if (!agent) continue;
        const pose = figureOf(agent.id) ?? goal;
        const ask = activity.cards.find((card) => card.agentId === agent.id);
        out.push({ key: agentKey(agent.id), kind: ask ? 'ask' : 'agent', name: agent.name ?? agent.role, source: 'agent', ref: agent.id,
            slot: agent.focus ? slotOf(agent.focus) : -1, ...(ask ? { askId: ask.id } : {}),
            min: [pose.x - half, pose.y, pose.z - half], max: [pose.x + half, pose.y + tall, pose.z + half], radius: half * 2 });
    }
    return out;
}

const box = new Box3(), part = new Box3();

/** The box of each of a group's own children. */
const boxesOf = (group: Object3D): NonNullable<Target['boxes']> => group.children.map((child) => {
    const { min, max } = part.setFromObject(child);
    return { min: [min.x, min.y, min.z], max: [max.x, max.y, max.z] };
});

/** Every tagged group under `root` (a tagged group's own children are its body, not more objects). */
export function tagTargets(root: Object3D, places: readonly AgentWorldRow[]): Target[] {
    const out: Target[] = [];
    const rows = new Map(places.map((row) => [row.id, row]));
    const visit = (o: Object3D): void => {
        if (!o.visible) return;
        const tag = readHandleTag(o.userData);
        if (!tag) { for (const child of o.children) visit(child); return; }
        box.setFromObject(o);
        if (box.isEmpty()) return;
        const row = rows.get(tag.key);
        const kind = row ? kindOfPlace(row) : tag.kind;
        out.push({ key: tag.key, kind, name: tag.name || row?.title || tag.key, source: row ? 'place' : 'tag', ref: tag.key, slot: -1, tag,
            min: [box.min.x, box.min.y, box.min.z], max: [box.max.x, box.max.y, box.max.z],
            ...(tag.apart && { boxes: boxesOf(o) }),
            radius: Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2 * RING_GROW });
    };
    visit(root);
    return out;
}

/** Where a target's badge and action bar anchor: over the middle of its top. */
export function anchorOf(t: Target): [number, number, number] {
    return [(t.min[0] + t.max[0]) / 2, t.max[1], (t.min[2] + t.max[2]) / 2];
}

/**
 * Where a target's handle badge pins: a place's on its name plate's anchor (the mockup's handle stands on the place caption's
 * point, M:2958-2960, so the chip reads above the plate), anything else over the middle of its top ({@link anchorOf}).
 */
export function badgeAnchorOf(t: Target): readonly [number, number, number] {
    return t.pin ?? anchorOf(t);
}

/**
 * The place targets given their plate's anchor: a tagged place (keyed by the first row its object opens) takes the label point
 * of the place anchor that opens that row (`placeAnchors`), so its badge and its plate stand together on the object. Others unchanged.
 */
export function pinToPlates(targets: readonly Target[], anchors: readonly Pick<PlaceAnchor, 'id' | 'rows' | 'label'>[]): Target[] {
    if (!anchors.length) return [...targets];
    const anchorOfRow = new Map<string, Pick<PlaceAnchor, 'id' | 'label'>>();
    for (const anchor of anchors) if (anchor.rows[0]) anchorOfRow.set(anchor.rows[0].id, anchor);
    return targets.map((t) => {
        const anchor = t.source === 'place' ? anchorOfRow.get(t.ref) : undefined;
        return anchor ? { ...t, pin: anchor.label, plate: anchor.id } : t;
    });
}

export function centreOf(t: Target): [number, number] {
    return [(t.min[0] + t.max[0]) / 2, (t.min[2] + t.max[2]) / 2];
}

/** The roster's identity (React re-renders the DOM handles only when it changes). */
export function rosterKey(targets: readonly Target[]): string {
    return targets.map((t) => `${t.key}|${t.kind}|${t.name}|${t.tag?.running ? 1 : 0}|${t.askId ?? ''}|${t.tag?.move ? 1 : 0}`).join('\n');
}
