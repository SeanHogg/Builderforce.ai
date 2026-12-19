import { describe, expect, it, vi } from 'vitest';
import { Box3, Box3Helper, BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { AGENT_WORLD_COPY_EN } from '../../viewSpec/agentWorldCopy';
import type { Placement } from '../types';
import type { ActivityLayout } from '../agents/AgentLayer';
import {
    ACTIONS, ACTION_IDS, AFFORD, INTERACT_KINDS, actionLabel, agentKey, barActions, handleTag, readHandleTag, routeOf, verbLabel,
    type ActionPorts,
} from './affordances';
import { kindOfPlace } from '../world/placeRegistry';
import { clampBar, fitHandles, modesFor, FAR_PX, NEAR_PX } from './handleLayout';
import { fitRim, rimTarget } from './HoverRim';
import { placeRing, pulseOpacity, ringTarget } from './SelectionRing';
import { haloTargets } from './StageHalos';
import { designKeyAction, gripTargets } from './DesignGrips';
import { agentTargets, anchorOf, markTargets, rosterKey, tagTargets } from './targets';
import { target } from './targetFixture';

describe('the affordance tables', () => {
    it('regression: every interactive kind has a badge icon, a primary verb from ACTIONS and a bar of known actions', () => {
        for (const kind of INTERACT_KINDS) {
            const a = AFFORD[kind];
            expect(a.icon, kind).toBeTruthy();
            expect(ACTION_IDS, kind).toContain(a.verb);
            expect(a.bar.length, kind).toBeGreaterThan(0);
            for (const id of a.bar) expect(ACTION_IDS).toContain(id);
            expect(verbLabel(target(kind), {}, AGENT_WORLD_COPY_EN), kind).toBeTruthy();
        }
        // The user's list: building, site, kiosk, board card, agent, ask, door, elevator, furniture.
        expect(INTERACT_KINDS).toEqual(expect.arrayContaining(['building', 'site', 'kiosk', 'card', 'agent', 'ask', 'door', 'elevator', 'furniture']));
        for (const id of ACTION_IDS) expect(AGENT_WORLD_COPY_EN[ACTIONS[id].label], id).toBeTruthy();
    });

    it('regression: a chip shows only where it routes; the object\'s own handler wins over the shell\'s path', () => {
        const choose = vi.fn(), enterMark = vi.fn();
        const ports: ActionPorts = { choose, enterMark };
        const building = target('building', { source: 'mark', ref: 'node:api' });
        expect(barActions(building, ports)).toEqual(['enter', 'code', 'who', 'review']);
        expect(barActions(building, {})).toEqual([]);
        routeOf('code', building, ports)!();
        expect(choose).toHaveBeenCalledWith('editor');
        routeOf('enter', building, ports)!();
        expect(enterMark).toHaveBeenCalledWith('node:api');
        const run = vi.fn();
        const site = target('site', { source: 'place', ref: 'object:shop', tag: { key: 'object:shop', kind: 'site', name: 'Shop', running: true, actions: { run } } });
        expect(barActions(site, { openPlace: vi.fn(), choose })).toEqual(['run', 'open', 'code']);
        expect(actionLabel('run', site, {}, AGENT_WORLD_COPY_EN)).toBe(AGENT_WORLD_COPY_EN.actStop);
        routeOf('run', site, {})!();
        expect(run).toHaveBeenCalled();
    });

    it('regression: an agent\'s Follow toggles through the nav and reads Following while on; Pause waits for a host port', () => {
        const toggle = vi.fn();
        const agent = target('agent', { source: 'agent', ref: 'a1', slot: 4 });
        const ports: ActionPorts = { selectAgent: vi.fn(), follow: { following: 'a1', toggle } };
        expect(barActions(agent, ports)).toEqual(['chat', 'follow']);
        expect(actionLabel('follow', agent, ports, AGENT_WORLD_COPY_EN)).toBe(AGENT_WORLD_COPY_EN.actFollowing);
        routeOf('follow', agent, ports)!();
        expect(toggle).toHaveBeenCalledWith('a1');
        expect(barActions({ ...agent, slot: -1 }, ports)).toEqual(['chat', 'follow']);
    });

    it('maps shell place rows to kinds and reads back a tag', () => {
        expect(kindOfPlace({ id: 'object:shop', title: 'Shop', landmark: 'site' })).toBe('site');
        expect(kindOfPlace({ id: 'object:m', title: 'Model', landmark: 'model' })).toBe('creation');
        expect(kindOfPlace({ id: 'object:c', title: 'Card', landmark: 'card' })).toBe('card');
        expect(kindOfPlace({ id: 'object:t', title: 'Terminal' })).toBe('kiosk');
        expect(kindOfPlace({ id: 'HQ', title: 'HQ' })).toBe('door');
        expect(kindOfPlace({ id: 'dock:files', title: 'Files', landmark: 'files' })).toBe('door');
        expect(readHandleTag(handleTag({ key: 'k', kind: 'elevator', name: 'Lift' }))?.kind).toBe('elevator');
        expect(readHandleTag({ awHandle: { key: 'k', kind: 'nope', name: '' } })).toBeNull();
        expect(agentKey('a1')).toBe('agent:a1');
    });
});

describe('the targets', () => {
    it('reads buildings from the placement level, agents from the crowd, and tagged groups from the scene', () => {
        const placement = {
            position: new Float32Array([10, 0, 5]), scale: new Float32Array([1]), extrude: new Float32Array([2]),
            level: { level: 'world', ref: null, name: 'City', total: 1, notOnMap: { stations: 0, files: 0, examples: [] },
                children: [{ slot: 0, key: 'node:api', name: 'api', kind: 'component', form: 'box', w: 4, d: 6, h: 3, files: 1, minis: 0 }] },
        } as unknown as Placement;
        const [b] = markTargets(placement, 1);
        expect(b).toMatchObject({ key: 'node:api', kind: 'building', source: 'mark', slot: 0, min: [8, 0, 2], max: [12, 3, 8] });
        expect(anchorOf(b!)).toEqual([10, 3, 5]);

        const crowd = { unit: 1, shown: [{ id: 'a1', role: 'Coder', focus: 'node:api' }, { id: 'a2', role: 'Tester' }],
            frame: { poses: [{ agentId: 'a1', index: 0, x: 1, y: 0, z: 1, yaw: 0 }, { agentId: 'a2', index: 1, x: 3, y: 0, z: 1, yaw: 0 }] } } as unknown as ActivityLayout;
        const agents = agentTargets(crowd, { agents: [], cards: [{ id: 'ask1', agentId: 'a2' }] }, (k) => (k === 'node:api' ? 0 : -1));
        expect(agents.map((t) => [t.key, t.kind, t.slot, t.askId])).toEqual([['agent:a1', 'agent', 0, undefined], ['agent:a2', 'ask', -1, 'ask1']]);

        const root = new Group(), lot = new Group();
        lot.userData = handleTag({ key: 'object:shop', kind: 'kiosk', name: '' });
        lot.add(new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial()));
        root.add(lot);
        root.updateMatrixWorld(true);
        const [shop] = tagTargets(root, [{ id: 'object:shop', title: 'Shop', landmark: 'site' }]);
        expect(shop).toMatchObject({ key: 'object:shop', kind: 'site', name: 'Shop', source: 'place' });
        expect(rosterKey([shop!])).toContain('object:shop|site|Shop');
    });
});

describe('the declutter', () => {
    it('regression: far is a dot, mid an icon, near the verb (always for an asked badge); overlaps move up, then shrink', () => {
        expect(modesFor({ width: 800, height: 600, pxPerWorld: FAR_PX / 2 }, false, 0)).toEqual(['dot']);
        expect(modesFor({ width: 800, height: 600, pxPerWorld: FAR_PX }, false, 0)).toEqual(['icon', 'dot']);
        expect(modesFor({ width: 800, height: 600, pxPerWorld: NEAR_PX }, false, 0)[0]).toBe('verb');
        expect(modesFor({ width: 800, height: 600, pxPerWorld: FAR_PX / 2 }, true, 9)[0]).toBe('verb');
        const view = { width: 800, height: 600, pxPerWorld: NEAR_PX };
        const placed = fitHandles([
            { key: 'a', x: 400, y: 300, verbWidth: 60, asked: false },
            { key: 'b', x: 402, y: 300, verbWidth: 60, asked: false },
            { key: 'off', x: 900, y: 300, verbWidth: 60, asked: false },
        ], view);
        expect(placed.map((p) => p.key)).toEqual(['a', 'b']);
        expect(placed[1]!.top).toBeLessThan(placed[0]!.top);
        expect(clampBar(5, 50, 800)).toBe(58);
    });
});

describe('the 3D cues', () => {
    it('regression: the rim outlines the hovered badge, then the focused one, then the stage\'s hovered mark', () => {
        const ts = [target('kiosk'), target('building', { key: 'node:api', source: 'mark' })];
        expect(rimTarget(ts, null, null, 'node:api')?.key).toBe('node:api');
        expect(rimTarget(ts, 'kiosk-1', null, 'node:api')?.key).toBe('kiosk-1');
        expect(rimTarget(ts, null, null, null)).toBeNull();
        const rim = new Box3Helper(new Box3());
        fitRim(rim, ts[0]!);
        expect(rim.visible).toBe(true);
        expect(rim.box.max.toArray()).toEqual([2, 3, 2]);
        fitRim(rim, null);
        expect(rim.visible).toBe(false);
    });

    it('regression: the pulsing ring goes round a picked landmark; a mark keeps its torus and an agent its figure ring', () => {
        expect(ringTarget(target('site', { source: 'place' }))).not.toBeNull();
        expect(ringTarget(target('building', { source: 'mark' }))).toBeNull();
        expect(ringTarget(target('agent', { source: 'agent' }))).toBeNull();
        const mesh = new Mesh();
        placeRing(mesh, target('kiosk'));
        expect(mesh.visible).toBe(true);
        expect(mesh.position.x).toBe(1);
        expect(pulseOpacity(1, true)).toBe(pulseOpacity(2, true));
        expect(pulseOpacity(0.1, false)).not.toBe(pulseOpacity(0.6, false));
        expect(haloTargets([target('ask'), target('kiosk', { tag: { key: 'k', kind: 'kiosk', name: 'K', highlight: true } }), target('door')])
            .map((h) => h.tone)).toEqual(['warn', 'accent']);
    });

    it('regression: grips only in Design, only on what its layer can move; R turns and Delete removes', () => {
        const piece = target('furniture', { tag: { key: 'p', kind: 'furniture', name: 'Desk', move: vi.fn() } });
        expect(gripTargets([piece, target('kiosk')], false)).toEqual([]);
        expect(gripTargets([piece, target('kiosk')], true)).toEqual([piece]);
        expect(designKeyAction('r', false)).toBe('turnRight');
        expect(designKeyAction('R', true)).toBe('turnLeft');
        expect(designKeyAction('Delete', false)).toBe('remove');
        expect(designKeyAction('x', false)).toBeNull();
    });
});
