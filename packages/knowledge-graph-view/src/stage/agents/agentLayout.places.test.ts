import { describe, expect, it, vi } from 'vitest';
import { roomDesignSeats, roomLayoutDesign } from '@builderforce/creation-canvas-contract';
import type { WorldAgent } from '@builderforce/agent-world/stage';
import type { AgentWorldRow } from '../../viewSpec/agentWorldTypes';
import { activityAgents } from '../../viewSpec/worldActivity';
import { AGENT_WORLD_COPY_EN } from '../../viewSpec/agentWorldCopy';
import { EMPTY_GRAPH } from '../../emptyGraph';
import { buildStageModel } from '../../compute/tasks/stageModel';
import { placeWorld } from '../../compute/tasks/placement/world';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { StageBus } from '../anchor/stageBus';
import { placeAnchors } from '../world/placeAnchors';
import { hqSeats } from '../world/hq/hqSeats';
import { cardSlots } from '../world/board/boardLayout';
import { townStands } from '../world/towns/townStands';
import { townRows } from '../../viewSpec/worldTowns';
import { agentLayout } from './AgentLayer';
import type { AgentPlaces } from './agentPlaces';
import { PLACE_DOOR_REACH, placeDoor, placeSpots } from './placeSlots';
import { townLeadSlots } from './townLeads';

const agent = (id: string, extra: Partial<WorldAgent> = {}): WorldAgent => ({
    id, role: id, state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...extra,
});
const places: AgentWorldRow[] = [
    { id: 'canvas:chat', title: 'Chat', landmark: 'hq' },
    { id: 'object:app-1', title: 'Angular 19', landmark: 'app' },
    { id: 'canvas:terminal', title: 'Terminal', landmark: 'terminal' },
];
const room = roomLayoutDesign('boardroom');
const worldPlaces: AgentPlaces = { spots: placeSpots(placeAnchors(places, U), places, U), seats: hqSeats(room, U) };

/** The empty lot's World placement (`EmptyAgentLot`): the city with no code districts, where the places still stand. */
function lotLayout(agents: WorldAgent[], withPlaces: boolean | typeof worldPlaces = true) {
    const model = buildStageModel(EMPTY_GRAPH);
    const placement = placeWorld(EMPTY_GRAPH, model, { graph: 0, generation: model.marks.generation, camera: 'world', drill: null,
        viewportBand: 0, pins: [], pathId: null, unfolded: null, lod: 0 });
    const activity = { agents: activityAgents({ agents, asks: [] }), cards: [], copy: AGENT_WORLD_COPY_EN, hiddenChats: new Set<string>(), focusedChat: undefined,
        selectAgent: vi.fn(), focusAsk: vi.fn(), onAnswer: undefined };
    const given = typeof withPlaces === 'object' ? withPlaces : withPlaces ? worldPlaces : null;
    return agentLayout(activity, model.marks.keys, placement, new StageBus(), given);
}

describe('agentLayout on the city (mockup targetFor, M:1860-1890)', () => {
    it('regression: an agent working on a build stands at its kiosk door, not at the plaza origin', () => {
        const layout = lotLayout([agent('chat:1', { state: 'executing', focus: 'object:app-1', tool: 'canvas_write_build_file' })]);
        expect(layout.worldLevel).toBe(true);
        const kiosk = worldPlaces.spots.find((spot) => spot.rows.includes('object:app-1'))!;
        const door = placeDoor(kiosk, PLACE_DOOR_REACH.kiosk * U);
        const pose = layout.frame.poses[0]!;
        expect(pose.x).toBeCloseTo(door.x);
        expect(pose.z).toBeCloseTo(door.z);
        expect(Math.hypot(pose.x, pose.z)).toBeGreaterThan(5 * U);
    });

    it('regression: an agent working on a board card stands at that card, not at the origin or the board centre (M:1174)', () => {
        const board: AgentWorldRow[] = [{ id: 'canvas:board', title: 'Board', landmark: 'board' },
            { id: 'card:brief', title: 'Brief', landmark: 'card' }, { id: 'card:prd', title: 'PRD', landmark: 'card' },
            { id: 'card:plan', title: 'Plan', landmark: 'card' }];
        const boardPlaces = { spots: placeSpots(placeAnchors(board, U), board, U), seats: [] };
        const layout = lotLayout([agent('chat:1', { state: 'executing', focus: 'card:plan' })], boardPlaces);
        const card = cardSlots(3)[2]!;
        const pose = layout.frame.poses[0]!;
        // At the card's front edge, toward the plaza: within a card's reach of the card itself.
        expect(Math.hypot(pose.x - card.x * U, pose.z - card.z * U)).toBeLessThan(2 * U);
        const pad = placeAnchors(board, U).find((anchor) => anchor.id === 'board')!;
        expect(Math.hypot(pose.x - pad.position[0], pose.z - pad.position[2])).toBeGreaterThan(2 * U);
    });

    it('regression: an agent with nowhere to work sits in an HQ seat', () => {
        expect(roomDesignSeats(room).length).toBeGreaterThan(0);
        const layout = lotLayout([agent('chat:1')]);
        const pose = layout.frame.poses[0]!, seat = worldPlaces.seats[0]!;
        expect(pose).toMatchObject({ x: seat.x, z: seat.z, yaw: seat.yaw, seated: true });
    });

    it('regression: a lead that works on nothing stands beside its town, and its plate says nothing of it', () => {
        const rows = townRows([{ id: 'make', name: 'Make', hue: 'areaMake', places: [] }]);
        const leads = townLeadSlots(townStands(rows), U);
        const layout = lotLayout([agent('cto-t12', { source: 'roster' }), agent('chat:1')], { ...worldPlaces, leads });
        const pose = layout.frame.poses.find(({ agentId }) => agentId === 'cto-t12')!;
        expect(pose.x).toBeCloseTo(leads[0]!.x);
        expect(pose.z).toBeCloseTo(leads[0]!.z);
        expect(pose.seated).toBeUndefined();
        expect(layout.shown.find(({ id }) => id === 'cto-t12')!.focus).toBeUndefined();
        expect(layout.frame.poses.find(({ agentId }) => agentId === 'chat:1')).toMatchObject({ seated: true });
    });

    it('regression: after the HQ is moved the crowd gathers where it stands, and doors face it', () => {
        const hq = { x: 80 * U, z: 30 * U };
        const agents = [agent('chat:1'), agent('chat:2'), agent('chat:3', { state: 'executing', focus: 'object:app-1' })];
        const layout = lotLayout(agents, { ...worldPlaces, seats: [], hq });
        const [first, second, working] = layout.frame.poses;
        expect((first!.x + second!.x) / 2).toBeCloseTo(hq.x);
        expect([first!.z, second!.z]).toEqual([hq.z, hq.z]);
        const kiosk = worldPlaces.spots.find((spot) => spot.rows.includes('object:app-1'))!;
        const door = placeDoor(kiosk, PLACE_DOOR_REACH.kiosk * U, hq);
        expect(working!.x).toBeCloseTo(door.x);
        expect(working!.z).toBeCloseTo(door.z);
    });

    it('without the host\'s places an agent on a place stays in the crowd (as before)', () => {
        const layout = lotLayout([agent('chat:1', { focus: 'object:app-1' })], false);
        expect(layout.frame.poses[0]?.seated).toBeUndefined();
        expect(Math.hypot(layout.frame.poses[0]!.x, layout.frame.poses[0]!.z)).toBeLessThan(5 * U);
    });
});
