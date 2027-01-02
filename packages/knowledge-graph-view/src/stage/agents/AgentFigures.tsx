/**
 * The agents as jointed, lit, coloured figures that WALK (WP-E; the mockup's `makeAvatar` + per-frame step, M:1725-1745,
 * M:3661-3689). One instanced draw holds every part of every figure (a unit box per part, turned about its joint by
 * `composeAvatarParts`), so limbs swing and the crowd still costs one draw call (plus its shadow pass). A ground ring
 * under each figure (agent colour; pulsing in the danger tone while it waits) and a tether from each sub-agent to its
 * parent are one draw each. Motion is the pure `motion.ts`: a walker per agent steps toward where the crowd puts it.
 * The stage renders on demand, so this asks for the next frame only while someone walks or works.
 */
import { useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
    BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, InstancedMesh, LineBasicMaterial,
    LineSegments, MeshBasicMaterial, Quaternion, RingGeometry,
} from 'three';
import {
    FIGURE_SCALE, SUB_AGENT_SPEED, SUB_FIGURE_SCALE, WALK_SPEED, liveStateOf, limbsFor, parentTethers, poseAnimates, poseFor,
    ringLook, spawnWalker, stepWalker, type LayerAgent, type Point3, type WalkTarget,
} from '@builderforce/agent-world/stage';
import { AVATAR_PART_COUNT, composeAvatarParts } from '@builderforce/stage3d/stage';
import type { ThemeColors, WorldColors } from '../../scene/themeColors';
import { useIdleFrames } from '../framePace';
import { worldMaterial } from '../world/worldMaterial';
import type { WorldLayerProps } from '../world/worldLayers';
import type { ActivityLayout } from './AgentLayer';
import { figureColour, figurePartColours } from './figureColours';
import { WalkerFigure } from './WalkerFigure';
import { agentKey } from '../interaction/affordances';
import { arrivalFrom, departedFigures, figureWalkers, retireAbsent, stepsFigures } from './figureMotion';
import { StageBusContext } from '../anchor/stageBus';
import { gateAnchor } from '../world/landmarks';
import { usePlaceAnchors } from '../world/placeAnchors';
import { composeInstance, finishInstances, writeInstance } from '../world/instanceMatrix';

/** The ring's inner and outer radius and its height above the ground (M:1735-1736), body units. */
const RING = { inner: 0.62, outer: 0.8, segments: 40, lift: 0.16, opacity: 0.6 } as const;
/** Where a tether meets a figure, above its feet (M:3689), and its opacity. */
const TETHER = { lift: 0.4, opacity: 0.85 } as const;
/** Longest frame step: a tab back from the background does not teleport anyone. */
const MAX_STEP_S = 0.1;

/** The ring lies flat (its geometry is already turned to the ground): no turn of its own. */
const scratch = { flat: new Quaternion(), c: new Color() };

/** A registry entry for `worldLayers.ts`: the agents' figures and, while walking, yours; nothing until the world tones are known. */
export function AgentFigures({ crowd, colors, world, reducedMotion, shadows, selected }: WorldLayerProps) {
    if (!world) return null;
    return <>
        {crowd && <Figures layout={crowd} colors={colors} world={world} reducedMotion={reducedMotion} shadows={shadows} selected={selected ?? null} />}
        <WalkerFigure world={world} reducedMotion={reducedMotion} shadows={shadows} />
    </>;
}

interface FiguresProps { layout: ActivityLayout; colors: ThemeColors; world: WorldColors; reducedMotion: boolean; shadows: boolean; selected: string | null }

function useFigureMeshes(capacity: number) {
    const meshes = useMemo(() => {
        const body = new InstancedMesh(new BoxGeometry(1, 1, 1), worldMaterial(), capacity * AVATAR_PART_COUNT);
        body.name = 'world-agent-figures';
        const ringGeometry = new RingGeometry(RING.inner, RING.outer, RING.segments).rotateX(-Math.PI / 2);
        const rings = new InstancedMesh(ringGeometry, new MeshBasicMaterial({ transparent: true, opacity: RING.opacity, side: DoubleSide, depthWrite: false }), capacity);
        rings.name = 'world-agent-rings';
        const lineGeometry = new BufferGeometry();
        lineGeometry.setAttribute('position', new BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(DynamicDrawUsage));
        lineGeometry.setAttribute('color', new BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(DynamicDrawUsage));
        const tethers = new LineSegments(lineGeometry, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: TETHER.opacity }));
        tethers.name = 'world-agent-parent-tethers';
        for (const mesh of [body, rings, tethers]) mesh.frustumCulled = false;
        for (const mesh of [body, rings]) mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        return { body, rings, tethers };
    }, [capacity]);
    useEffect(() => () => {
        for (const mesh of [meshes.body, meshes.rings, meshes.tethers]) {
            mesh.geometry.dispose();
            mesh.material.dispose();
        }
        meshes.body.dispose();
        meshes.rings.dispose();
    }, [meshes]);
    return meshes;
}

/**
 * Where a new figure first stands: one of a review's crew at the city gate, at the world level, so it walks in (M:2558,
 * M:3658) — even a crew member a run delegated, which has an owner; a sub-agent at its parent (M:3658), so it walks out;
 * anyone else on its target. `gate` is null off the world level (no gate there).
 */
export function spawnPoint(agent: Pick<LayerAgent, 'parentId' | 'crew'>, walkers: ReadonlyMap<string, Point3>, gate: Point3 | null = null): Point3 | undefined {
    if (agent.crew && gate) return gate;
    return agent.parentId ? walkers.get(agent.parentId) : undefined;
}

/** The city gate a crew walks in through, at the world level only; null elsewhere. */
export function crewGate(world: boolean, anchors: Parameters<typeof gateAnchor>[0]): Point3 | null {
    if (!world) return null;
    const [x, y, z] = gateAnchor(anchors).position;
    return { x, y, z };
}

/** The target a crowd pose gives a walker. */
const targetOf = (pose: { x: number; y: number; z: number; yaw: number; seated?: boolean }): WalkTarget =>
    ({ x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, ...(pose.seated ? { seated: true } : {}) });

function Figures({ layout, colors, world, reducedMotion, shadows, selected }: FiguresProps) {
    const invalidate = useThree((state) => state.invalidate);
    const askNext = useIdleFrames();
    const capacity = 2 ** Math.ceil(Math.log2(Math.max(1, layout.shown.length)));
    const { body, rings, tethers } = useFigureMeshes(capacity);
    // The stage's ONE walker map: the plates and the effects read where each figure is from it (`figureMotion.ts`).
    const stage = useContext(StageBusContext);
    const walkers = useMemo(() => figureWalkers(stage), [stage]);
    // Where each figure that left stood: one that comes back (a chat's next run) walks on from there.
    const departed = useMemo(() => departedFigures(stage), [stage]);
    /** Each shown agent's base colour and ring colour, in `layout.shown` order. */
    const tones = useRef<{ base: Color; ring: Color }[]>([]);
    // The city gate a review's crew walks in through (world level only).
    const anchors = usePlaceAnchors();
    const gate = useMemo(() => crewGate(layout.worldLevel, anchors), [anchors, layout.worldLevel]);

    useEffect(() => { body.castShadow = shadows; body.receiveShadow = shadows; invalidate(); }, [body, shadows, invalidate]);
    // A new pick re-rings at once (the stage draws on demand).
    useEffect(() => { invalidate(); }, [selected, invalidate]);

    // Colours change with the layout (who is shown, dimmed, waiting) and the theme, not every frame.
    useLayoutEffect(() => {
        tones.current = layout.shown.map((agent: LayerAgent, i) => {
            const base = figureColour(agent, world);
            const fade = 1 - (layout.frame.dim[i]?.opacity ?? 1);
            figurePartColours(base, { sub: !!agent.parentId, fade, bg: colors.bg })
                .forEach((colour, part) => body.setColorAt(i * AVATAR_PART_COUNT + part, colour));
            const ring = new Color(agent.waiting ? colors.errorText : base).lerp(new Color(colors.bg), fade);
            return { base: new Color(base).lerp(new Color(colors.bg), fade), ring };
        });
        if (body.instanceColor) body.instanceColor.needsUpdate = true;
        // Agents that left stop walking; their figures go with them, and where each stood is kept for its return. Only the stage
        // that steps the shared walkers retires them (a lot beside the city never retires the city's agents).
        if (stepsFigures(stage)) retireAbsent(walkers, departed, new Set(layout.shown.map((agent) => agent.id)));
        invalidate();
    }, [layout, colors, world, body, invalidate, walkers, departed, stage]);

    const figuresAt = useMemo(() => new Map<string, Point3>(), []);
    // Each shown agent's draw index, once per layout (the tethers colour by it).
    const indexOf = useMemo(() => new Map(layout.shown.map((agent, i) => [agent.id, i])), [layout.shown]);
    useFrame((state, delta) => {
        const dt = Math.min(delta, MAX_STEP_S), now = state.clock.elapsedTime, unit = layout.unit;
        const { flat, c } = scratch;
        // Where each figure is this frame: one map for the stage, cleared and refilled, not a new one per frame.
        const at = figuresAt;
        at.clear();
        let walking = false, animating = false;
        // A stage that does not hold the shell's walkers (the lot beside the city) draws them where they are, never steps them.
        const steps = stepsFigures(stage);
        layout.shown.forEach((agent, i) => {
            const pose = layout.frame.poses[i];
            if (!pose) return;
            const target = targetOf(pose);
            // A returning top-level figure walks on from where it left; a new sub-agent appears at its parent and walks out; a review's
            // crew walks in from the gate (M:3658).
            const previous = walkers.get(agent.id) ?? spawnWalker(target, steps ? arrivalFrom(agent, departed, () => spawnPoint(agent, walkers, gate)) : undefined);
            const walker = steps ? stepWalker(previous, target, dt, { speed: (agent.parentId ? SUB_AGENT_SPEED : WALK_SPEED) * unit, reducedMotion }) : previous;
            if (steps) walkers.set(agent.id, walker);
            at.set(agent.id, walker);
            const live = liveStateOf(agent);
            const figurePose = poseFor(live, walker, target);
            const limbs = limbsFor(figurePose, walker.phase, now, reducedMotion);
            const scale = agent.parentId ? SUB_FIGURE_SCALE : FIGURE_SCALE;
            // The shared scratch matrix: composeAvatarParts reads it before the ring's write below reuses it.
            const root = composeInstance(walker.x, walker.y, walker.z, walker.yaw, unit);
            composeAvatarParts(root, { limbs, drop: limbs.drop, scale }, (part, matrix) => body.setMatrixAt(i * AVATAR_PART_COUNT + part, matrix));
            const look = ringLook(live, selected === agentKey(agent.id), now, reducedMotion);
            writeInstance(rings, i, walker.x, walker.y + RING.lift * unit, walker.z, flat, unit * scale * look.scale);
            const tone = tones.current[i];
            if (tone) rings.setColorAt(i, c.copy(tone.ring).multiplyScalar(look.strength / RING.opacity));
            walking ||= walker.moving;
            animating ||= poseAnimates(figurePose, reducedMotion);
        });
        finishInstances(body, layout.shown.length * AVATAR_PART_COUNT);
        finishInstances(rings, layout.shown.length);
        if (rings.instanceColor) rings.instanceColor.needsUpdate = true;
        writeTethers(tethers, parentTethers(layout.shown, at), indexOf, tones.current, TETHER.lift * layout.unit);
        // Somebody on the way is followed at the full rate; one at work on the spot moves at the decorative pace.
        if (walking) invalidate();
        else if (animating) askNext();
    });

    return <><primitive object={body} /><primitive object={rings} /><primitive object={tethers} /></>;
}

/** Each sub-agent's line to its parent, in the sub-agent's colour (M:1744). */
function writeTethers(lines: LineSegments, list: ReturnType<typeof parentTethers>, indexOf: ReadonlyMap<string, number>, tones: readonly { base: Color }[], lift: number): void {
    const positions = lines.geometry.getAttribute('position') as BufferAttribute;
    const colours = lines.geometry.getAttribute('color') as BufferAttribute;
    const count = Math.min(list.length, positions.count / 2);
    for (let i = 0; i < count; i += 1) {
        const { agentId, from, to } = list[i]!;
        positions.setXYZ(i * 2, from.x, from.y + lift, from.z);
        positions.setXYZ(i * 2 + 1, to.x, to.y + lift, to.z);
        const tone = tones[indexOf.get(agentId) ?? -1]?.base;
        if (tone) { colours.setXYZ(i * 2, tone.r, tone.g, tone.b); colours.setXYZ(i * 2 + 1, tone.r, tone.g, tone.b); }
    }
    positions.needsUpdate = true;
    colours.needsUpdate = true;
    lines.geometry.setDrawRange(0, count * 2);
}
