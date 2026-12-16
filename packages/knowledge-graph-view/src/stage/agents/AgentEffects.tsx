/**
 * Work effects on the stage (WP-E; M:1951-1966, M:3634-3640): sparks rise where an agent writes a file, and an envelope
 * flies in an arc to each agent it messages. Triggered by the agents' `edits` / `sent` counters growing (the pure
 * `effectTriggers`), stepped by the pure `effects.ts`, drawn as two instanced meshes. Reduced motion draws none.
 */
import { useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import {
    agentColourIndex, effectTriggers, envelopePoint, sparkBurst, stepFlights, stepSparks, ENVELOPE_SECONDS,
    type Flight, type Point3, type Spark,
} from '@builderforce/agent-world/stage';
import type { WorldColors } from '../../scene/themeColors';
import { agentColour } from '../../scene/themeTokens';
import { worldMaterial } from '../world/worldMaterial';
import type { WorldLayerProps } from '../world/worldLayers';
import type { ActivityLayout } from './AgentLayer';
import { figureAt, figureWalkers, type FigureWalkers } from './figureMotion';
import { StageBusContext } from '../anchor/stageBus';

/** Live effects at once; the oldest give way. */
const SPARK_CAP = 64;
const FLIGHT_CAP = 16;
/** Sizes (M:1958, M:1964): a spark cube, and the envelope's width, height and depth. */
const SPARK_SIZE = 0.15;
const ENVELOPE_SIZE = [0.6, 0.38, 0.05] as const;
/** Sparks start this far above where the work is. */
const SPARK_LIFT = 0.3;
const MAX_STEP_S = 0.1;

const UP = new Vector3(0, 1, 0);
const scratch = { m: new Matrix4(), q: new Quaternion(), v: new Vector3(), s: new Vector3(), c: new Color() };

/** A registry entry for `worldLayers.ts`. */
export function AgentEffects({ crowd, world, reducedMotion }: WorldLayerProps) {
    return crowd && world && !reducedMotion ? <Effects layout={crowd} world={world} /> : null;
}

function useEffectMeshes() {
    const meshes = useMemo(() => {
        const sparks = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), SPARK_CAP);
        sparks.name = 'world-agent-sparks';
        const envelopes = new InstancedMesh(new BoxGeometry(1, 1, 1), worldMaterial(), FLIGHT_CAP);
        envelopes.name = 'world-agent-envelopes';
        for (const mesh of [sparks, envelopes]) { mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(DynamicDrawUsage); }
        return { sparks, envelopes };
    }, []);
    useEffect(() => () => {
        for (const mesh of [meshes.sparks, meshes.envelopes]) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose(); }
    }, [meshes]);
    return meshes;
}

/** Where an agent's work is: the slot its focus tether ends on, else where its figure stands. */
function workPoint(layout: ActivityLayout, walkers: FigureWalkers, agentId: string): Point3 | undefined {
    const tether = layout.frame.tethers.find((view) => view.tether.agentId === agentId)?.tether.to;
    return tether ?? figureAt(walkers, agentId, layout.frame.poses.find((pose) => pose.agentId === agentId));
}

function Effects({ layout, world }: { layout: ActivityLayout; world: WorldColors }) {
    const invalidate = useThree((state) => state.invalidate);
    const { sparks, envelopes } = useEffectMeshes();
    const live = useRef<{ sparks: Spark[]; flights: Flight[]; seed: number }>({ sparks: [], flights: [], seed: 1 });
    const seen = useRef(new Map<string, { edits: number; sent: number }>());
    // Envelopes fly between where the figures ARE (the walkers `AgentFigures` steps), not where the crowd sends them.
    const stage = useContext(StageBusContext);
    const walkers = useMemo(() => figureWalkers(stage), [stage]);

    useEffect(() => {
        const state = live.current, unit = layout.unit;
        const { wrote, sent } = effectTriggers(layout.shown, seen.current);
        for (const id of wrote) {
            const at = workPoint(layout, walkers, id);
            if (at) state.sparks.push(...sparkBurst({ x: at.x, y: at.y + SPARK_LIFT * unit, z: at.z }, agentColourIndex(id), state.seed++));
        }
        const shown = new Set(layout.shown.map((agent) => agent.id));
        for (const message of sent) {
            for (const to of message.to) if (shown.has(to) && to !== message.from) state.flights.push({ from: message.from, to, t: 0, colorIndex: agentColourIndex(message.from) });
        }
        state.sparks = state.sparks.slice(-SPARK_CAP);
        state.flights = state.flights.slice(-FLIGHT_CAP);
        if (wrote.length || sent.length) invalidate();
    }, [layout, walkers, invalidate]);

    // Each agent's pose, once per layout, not rebuilt every frame.
    const posesById = useMemo(() => new Map(layout.frame.poses.map((pose) => [pose.agentId, pose])), [layout.frame.poses]);
    useFrame((_, delta) => {
        const state = live.current;
        if (!state.sparks.length && !state.flights.length && !sparks.count && !envelopes.count) return;
        const dt = Math.min(delta, MAX_STEP_S), unit = layout.unit;
        const { m, q, v, s, c } = scratch;
        state.sparks = stepSparks(state.sparks, dt, unit);
        state.flights = stepFlights(state.flights, dt);
        state.sparks.forEach((spark, i) => {
            // A spark fades by shrinking: one opaque draw for every burst.
            m.compose(v.set(spark.x, spark.y, spark.z), q.setFromAxisAngle(UP, spark.spin), s.setScalar(SPARK_SIZE * unit * spark.life));
            sparks.setMatrixAt(i, m);
            sparks.setColorAt(i, c.set(agentColour(spark.colorIndex, world)));
        });
        const at = posesById;
        let shown = 0;
        for (const flight of state.flights) {
            const from = figureAt(walkers, flight.from, at.get(flight.from)), to = figureAt(walkers, flight.to, at.get(flight.to));
            if (!from || !to) continue;
            const p = envelopePoint(from, to, flight.t, unit);
            m.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(UP, flight.t * ENVELOPE_SECONDS * 4), s.set(ENVELOPE_SIZE[0] * unit, ENVELOPE_SIZE[1] * unit, ENVELOPE_SIZE[2] * unit));
            envelopes.setMatrixAt(shown, m);
            envelopes.setColorAt(shown, c.set(agentColour(flight.colorIndex, world)));
            shown += 1;
        }
        sparks.count = state.sparks.length;
        envelopes.count = shown;
        for (const mesh of [sparks, envelopes]) {
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        invalidate();
    });

    return <><primitive object={sparks} /><primitive object={envelopes} /></>;
}
