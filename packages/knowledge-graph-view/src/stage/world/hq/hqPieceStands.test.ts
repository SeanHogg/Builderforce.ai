import { describe, expect, it } from 'vitest';
import { defaultCanvasRoomDesign, type CanvasRoomDesign, type RoomFurniture } from '@builderforce/creation-canvas-contract';
import { roomBindings } from '@builderforce/agent-world/stage';
import { activityAgents } from '../../../viewSpec/worldActivity';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { plateLines } from '../../agents/AgentLayer';
import { HQ_BASE } from './hqLayout';
import { HQ_FLOOR_HEIGHT } from './hqShell';
import { hqPieceStands } from './hqPieceStands';

const piece = (id: string, kind: RoomFurniture['kind'], more: Partial<RoomFurniture> = {}): RoomFurniture => ({ id, kind, position: [0, 0, 0], yaw: 0, scale: [1, 1, 1], ...more });
const roomOf = (furniture: RoomFurniture[], more: Partial<CanvasRoomDesign> = {}): CanvasRoomDesign => ({ ...defaultCanvasRoomDesign(), schemaVersion: 3, furniture, ...more });
const person = { kind: 'person', id: 'u1' } as const;
const floor = HQ_BASE + HQ_FLOOR_HEIGHT / 2;

describe('hqPieceStands', () => {
    it('stands somebody a step off their desk, facing it, on the HQ floor', () => {
        const [stand] = hqPieceStands(roomOf([piece('desk-1', 'desk', { position: [3, 0, 1], binding: person })]), 2);
        expect(stand).toMatchObject({ id: 'piece:desk-1', x: 6 });
        expect(stand!.y).toBeCloseTo(floor * 2);
        expect(stand!.z).toBeGreaterThan((1 + 0.4) * 2);
        expect(stand!.look!.z).toBeLessThan(stand!.z);
    });

    it('turns with its piece, and with the piece it is nested in', () => {
        const [turned] = hqPieceStands(roomOf([piece('desk-1', 'desk', { yaw: Math.PI, binding: person })]), 1);
        expect(turned!.z).toBeLessThan(0);
        const [nested] = hqPieceStands(roomOf([piece('floor-2', 'rug', { position: [10, 4, 0] }), piece('desk-1', 'desk', { parentId: 'floor-2', position: [1, 0, 0], binding: person })]), 1);
        expect(nested!.x).toBeCloseTo(11);
        expect(nested!.y).toBeCloseTo(floor + 4);
    });

    it('a piece nobody is bound to, or one on a hidden layer, has none', () => {
        expect(hqPieceStands(roomOf([piece('desk-1', 'desk')]), 1)).toEqual([]);
        const hidden = { layers: [{ id: 'l', name: 'L', visible: false, locked: false }] };
        expect(hqPieceStands(roomOf([piece('desk-1', 'desk', { layerId: 'l', binding: person })], hidden), 1)).toEqual([]);
    });

    it('names the places the one reading of the bindings names', () => {
        const design = roomOf([piece('desk-1', 'desk', { binding: person }), piece('plant-1', 'plant')]);
        expect(hqPieceStands(design, 1).map((stand) => stand.id)).toEqual(roomBindings(design).map((binding) => binding.pieceId));
    });
});

it('a plate does not read out the id of the piece its agent stands at', () => {
    const agent = { id: 'a', role: 'Ada', state: 'executing' as const, lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, tool: 'read_file' };
    const [atDesk] = activityAgents({ agents: [{ ...agent, focus: 'piece:desk-1' }], asks: [] });
    const [atFile] = activityAgents({ agents: [{ ...agent, focus: 'src/a.ts' }], asks: [] });
    expect(plateLines(atDesk!, AGENT_WORLD_COPY_EN, undefined).action).toBe('read_file');
    expect(plateLines(atFile!, AGENT_WORLD_COPY_EN, undefined).action).toBe('read_file src/a.ts');
});
