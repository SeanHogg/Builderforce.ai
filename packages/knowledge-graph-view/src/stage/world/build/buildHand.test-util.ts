/** What Build has in hand, for tests: the design's own island with the two sessions of `managedSessions`, and a host that records what it is asked. */
import { vi } from 'vitest';
import { DESIGN_LAYOUT, groundSettled, type WorldLayout } from '@builderforce/creation-canvas-contract';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import type { BuildMode, BuildTool } from '../../../viewSpec/build/worldBuild';
import { areaOf, managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { middleOf } from '../../../viewSpec/sessions/sessionMoves';
import type { WorldEditing, WorldObjectEdge } from '../../../viewSpec/worldEditing';
import { fieldObjects } from '../field/fieldObjects';
import type { BuildHand } from './buildGrabs';
import { worldThings, type CityGroundList } from './worldThings';

export const COPY = AGENT_WORLD_COPY_EN;

/** Dry, open ground with nothing on it but the session that stands there: the middles of sessions 1 (entered) and 2. */
export const GROUND = { one: middleOf(areaOf(managedSessions(), '1')), two: middleOf(areaOf(managedSessions(), '2')) };

/** The same with every number as the layout stores it, so a sum compares with the spot it stands for. */
export const settled = (value: unknown): unknown => JSON.parse(JSON.stringify(value, (_, part: unknown) => (typeof part === 'number' ? groundSettled(part) : part)));

export const object = (id: string, title: string, x: number, z: number, more: Partial<NonNullable<AgentWorldRow['object']>> = {}, row: Partial<AgentWorldRow> = {}): AgentWorldRow =>
    ({ id, title, object: { x, z, width: 2, depth: 2, ...more }, ...row });

export const buildTool = (mode: BuildMode = 'object') => ({
    mode, paint: null, picked: null, carry: null,
    change: vi.fn<BuildTool['change']>(), add: vi.fn<BuildTool['add']>(), pick: vi.fn<BuildTool['pick']>(), offers: vi.fn<BuildTool['offers']>(),
    carried: vi.fn<BuildTool['carried']>(), movedObjects: vi.fn<BuildTool['movedObjects']>(), drop: vi.fn<BuildTool['drop']>(() => false),
    leave: vi.fn<BuildTool['leave']>(), say: vi.fn<BuildTool['say']>(),
});

export const editingOf = (edges: readonly WorldObjectEdge[] = [], more: Partial<WorldEditing> = {}) => ({
    editable: true, selected: [], edges, gesture: 'pan' as const, placing: null, pen: null,
    select: vi.fn<WorldEditing['select']>(), move: vi.fn<WorldEditing['move']>(), carried: vi.fn<WorldEditing['carried']>(() => []),
    resize: vi.fn<WorldEditing['resize']>(), canConnect: () => false, connect: vi.fn<WorldEditing['connect']>(), actions: () => ({}), onCamera: vi.fn<WorldEditing['onCamera']>(),
    ...more,
});

interface Given extends Partial<Omit<BuildHand, 'layout' | 'objects' | 'things'>> { layout?: Partial<WorldLayout>; city?: CityGroundList }

/** The objects and the fixed things are read from the places, as the layer reads them. Who may change the layout moves the decorations of a session, as in a host. */
export function handOf({ places = [], city, layout, ...given }: Given = {}): BuildHand {
    const hand: BuildHand = {
        tool: buildTool(), canLayout: true, editing: editingOf(), sessions: managedSessions(), copy: COPY, clear: [], ...given,
        places, layout: { ...DESIGN_LAYOUT, ...layout }, objects: fieldObjects(places), things: worldThings(places, city),
    };
    const desk = hand.sessions?.manage?.desk;
    if (desk) desk.decorations = hand.canLayout ? { now: () => hand.layout, change: hand.tool.change } : null;
    return hand;
}
