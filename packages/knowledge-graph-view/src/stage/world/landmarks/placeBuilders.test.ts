import { describe, expect, it } from 'vitest';
import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import { KG_TOKENS, WORLD_TOKENS, type ThemeColors, type WorldColors } from '../../../scene/themeColors';
import { DRONE_IDLE, droneHeight } from './ModelPlinth';
import { KNOWLEDGE_IDLE, orbAt } from './Knowledge';
import { sourcesLit } from './SourcesMast';
import { LANDMARK_KINDS, LANDMARK_SITES } from './landmarkSites';
import { landmarkTones } from './landmarkTones';
import { YARD_OUTLINE, YARD_SEGMENTS } from './OpsYard';
import { rectSegments } from '../construction/dashed';
import { placeInstances } from './parts';
import { shapeGeometry } from '../worldShapes';
import { PLACE_BUILDERS } from './placeBuilders';

/** Every tone resolves to its own name, so a tone can be traced back to the token it came from. */
const colors = Object.fromEntries(Object.keys(KG_TOKENS).map((tone) => [tone, `kg:${tone}`])) as ThemeColors;
const world = Object.fromEntries(Object.keys(WORLD_TOKENS).map((tone) => [tone, `world:${tone}`])) as WorldColors;

describe('the landmark builder registry', () => {
    it('has exactly one builder and one site per landmark kind', () => {
        expect(Object.keys(PLACE_BUILDERS).sort()).toEqual([...LANDMARK_KINDS].sort());
        for (const kind of LANDMARK_KINDS) {
            expect(typeof PLACE_BUILDERS[kind]).toBe('function');
            expect(LANDMARK_SITES[kind]).toBeDefined();
        }
    });

    it('regression: the rocket, gate, office, depot, test lab, gateway, workshop, ops yard, knowledge, tank, mast, plinths, portal and the six connector docks are all registered', () => {
        expect([...LANDMARK_KINDS].sort()).toEqual([
            'ads', 'data', 'depot', 'environments', 'files', 'game', 'gate', 'gateway', 'knowledge', 'launch', 'miro', 'model', 'office', 'ops',
            'outline', 'scene', 'social', 'sources', 'testlab', 'workshop', 'world3d',
        ]);
        expect(new Set(Object.values(PLACE_BUILDERS)).size).toBe(LANDMARK_KINDS.length);
    });
});

describe('the landmark palette', () => {
    it('paints only token colours: every tone is a theme or world token, never a literal', () => {
        for (const [name, value] of Object.entries(landmarkTones(colors, world))) {
            expect(value, name).toMatch(/^(kg|world):/);
        }
    });

    it('takes its hues from the ordered agent and site sets', () => {
        const tones = landmarkTones(colors, world);
        expect([tones.blue, tones.teal, tones.yellow, tones.violet, tones.green]).toEqual(['world:agent1', 'world:agent2', 'world:agent3', 'world:agent4', 'world:agent5']);
        expect(tones.orange).toBe('world:site1');
    });
});

describe('the idle loops', () => {
    const IDLE = { ...DRONE_IDLE, ...KNOWLEDGE_IDLE };

    it('bobs the drone round its rest height', () => {
        expect(droneHeight(0)).toBe(IDLE.droneY);
        expect(droneHeight(Math.PI / (2 * IDLE.droneBobRate))).toBeCloseTo(IDLE.droneY + IDLE.droneBob);
    });

    it('keeps every orb on its orbit round the brain', () => {
        for (let i = 0; i < IDLE.orbCount; i++) {
            const [x, y, z] = orbAt(1.3, i);
            expect(Math.hypot(x, z)).toBeCloseTo(IDLE.orbRadius);
            expect(Math.abs(y - IDLE.brainY)).toBeLessThanOrEqual(IDLE.orbRise + 1e-9);
        }
        expect(orbAt(0, 0)).not.toEqual(orbAt(0, 1));
    });

    it('blinks the sources light only while read; without motion it stays lit while read', () => {
        expect(sourcesLit(0.05, false, true)).toBe(false);
        expect(sourcesLit(0.05, true, true)).toBe(true);
        expect(sourcesLit(0.4, true, true)).toBe(false);
        expect(sourcesLit(0.4, true, false)).toBe(true);
    });
});

describe('the landmark parts', () => {
    it('builds each shape from its table entry', () => {
        expect(shapeGeometry(['box', 1, 2, 3])).toBeInstanceOf(BoxGeometry);
        const dome = shapeGeometry(['dome', 1.7, 24, 12]) as SphereGeometry;
        expect(dome.parameters.thetaLength).toBeCloseTo(Math.PI / 2);
    });

    it('places each instance at its point with its turn', () => {
        const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial(), 2);
        placeInstances(mesh, [[1, 2, 3], [-1, 0, 4]], [0, Math.PI / 2]);
        const matrix = new Matrix4(), point = new Vector3();
        mesh.getMatrixAt(1, matrix);
        expect(point.setFromMatrixPosition(matrix).toArray()).toEqual([-1, 0, 4]);
        expect(new Vector3(1, 0, 0).applyMatrix4(matrix).sub(point).x).toBeCloseTo(0);
        mesh.dispose();
    });

    it('outlines the ops yard as four closed sides', () => {
        // Eight end points (xyz each): the last side ends where the first began, every point at the outline's height.
        const points = Array.from({ length: YARD_SEGMENTS.length / 3 }, (_, i) => YARD_SEGMENTS.slice(i * 3, i * 3 + 3));
        expect(points).toHaveLength(8);
        expect(points[7]).toEqual(points[0]);
        expect(points.every((p) => p[1] === YARD_OUTLINE.y)).toBe(true);
    });

    it('regression: the ops yard outline is the construction scenery\'s shared rectSegments, not a private builder', () => {
        expect([...YARD_SEGMENTS]).toEqual(rectSegments(0, 0, YARD_OUTLINE.width, YARD_OUTLINE.depth, YARD_OUTLINE.y));
    });
});
