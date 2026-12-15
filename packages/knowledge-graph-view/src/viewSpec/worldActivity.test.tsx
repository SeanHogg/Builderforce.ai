// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { crowdPositions, packInstanceMatrices, projectedAgentPlates, PLATE_LIMIT, type WorldAgent, type WorldActivityState, type WorldAsk } from '@builderforce/agent-world/stage';
import { AgentWorldSurface } from './AgentWorldSurface';
import { activityAgents } from './worldActivity';
import { agentLayout } from '../stage/agents/AgentLayer';
import { agentGeometry } from '@builderforce/stage3d/stage';
import { StageBus } from '../stage/anchor/stageBus';
import { buildStageModel } from '../compute/tasks/stageModel';
import { placeWorld } from '../compute/tasks/placement/world';
import { surfaceFixture } from '../testing';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';

const agent = (id: string, extra: Partial<WorldAgent> = {}): WorldAgent => ({
    id, role: id, state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...extra,
});
const people = [agent('chat:1', { name: 'One', source: 'chat' }), agent('child:2', { name: 'Child', parentId: 'chat:1', focus: 'api/routes.ts' }),
    agent('chat:3', { name: 'Three', source: 'chat' }), agent('workforce', { source: 'workforce' })];
const ask = (id: string, kind: WorldAsk['kind'], options: string[] = []): WorldAsk => ({
    id, agentId: 'chat:1', kind, question: id, ts: 1, options,
});
const state: WorldActivityState = { agents: people, asks: [ask('Approve the edit?', 'approval')] };
beforeEach(() => sessionStorage.clear());

it('regression: the drawer and overlay share one actionable ask and replay is read only', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    const view = render(<AgentWorldSurface worldState={state} onAnswer={onAnswer} stage={<div />} />);
    const panel = screen.getByRole('article', { name: 'Approve the edit?' });
    expect(panel.dataset.presentation).toBe('panel');
    fireEvent.click(within(panel).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ askId: 'Approve the edit?', approved: true }));
    fireEvent.click(screen.getByTestId('agent-world-close'));
    expect(screen.getByRole('article').dataset.presentation).toBe('overlay');
    view.rerender(<AgentWorldSurface worldState={state} onAnswer={onAnswer} stage={<div />} replay={{ mode: 'commit', commit: 'abc' }} />);
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    view.rerender(<AgentWorldSurface replay={{ mode: 'commit', commit: 'abc' }} worldState={{ ...state, asks: [] }} onAnswer={onAnswer} stage={<div />} />);
    expect(screen.queryByRole('article')).toBeNull();
});

it('regression: choice and free answers carry their actual response, and a failed answer can be retried', async () => {
    const onAnswer = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue(undefined);
    const basic = { ...state, asks: [ask('Which file?', 'question', ['a.ts', 'b.ts'])] };
    const view = render(<AgentWorldSurface worldState={basic} onAnswer={onAnswer} stage={<div />} />);
    fireEvent.click(screen.getByRole('button', { name: 'b.ts' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'a.ts' }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith({ askId: 'Which file?', approved: true, answer: 'a.ts' }));
    view.rerender(<AgentWorldSurface worldState={{ ...state, asks: [ask('What next?', 'question')] }} onAnswer={onAnswer} stage={<div />} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Answer' }), { target: { value: '  run checks  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onAnswer).toHaveBeenLastCalledWith({ askId: 'What next?', approved: true, answer: 'run checks' }));
});

it('regression: an empty lot still mounts one stage, and chat eyes and focus include child agents', async () => {
    const view = render(<AgentWorldSurface worldState={state} initialTab="chats" site={{ status: 'empty' }} />);
    await waitFor(() => expect(view.container.querySelectorAll('[data-agent]')).toHaveLength(4));
    expect(view.container.querySelectorAll('[data-stage]')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Focus chat One' }));
    expect(view.container.querySelector<HTMLElement>('[data-agent="chat:3"]')!.style.opacity).toBe('0.28');
    expect(view.container.querySelector<HTMLElement>('[data-agent="workforce"]')!.style.opacity).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Hide chat agents One' }));
    expect([...view.container.querySelectorAll<HTMLElement>('[data-agent]')].map(el => el.dataset.agent)).toEqual(['chat:3', 'workforce']);
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show chat agents One' }));
    expect(view.container.querySelectorAll('[data-agent]')).toHaveLength(4);
});

it('regression: file paths and graph refs stand at the active building or room door and tether to it', () => {
    const graph = surfaceFixture(), model = buildStageModel(graph);
    const req = { graph: 1, generation: model.marks.generation, camera: 'world' as const, drill: null, unfolded: null, viewportBand: 2, lod: 0, pins: [], pathId: null };
    const activity = { agents: activityAgents(state), cards: [], copy: AGENT_WORLD_COPY_EN, hiddenChats: new Set<string>(), focusedChat: undefined,
        selectAgent: vi.fn(), focusAsk: vi.fn(), onAnswer: undefined, registerStage: () => () => {} };
    const file = graph.nodes.find(n => n.ref.endsWith('api/routes.ts'))!;
    const station = model.stations.stations.find(s => s.refs.includes(file.ref))!;
    for (const drill of [null, 'package:' + station.id]) {
        const p = placeWorld(graph, model, { ...req, drill }), bus = new StageBus();
        const layout = agentLayout(activity, model.marks.keys, p, bus);
        const slot = model.nodeSlot.get(file.ref)!;
        const target = drill ? p.agentDoors![slot]! : p.position.subarray(slot * 3, slot * 3 + 3);
        expect(layout.frame.tethers[0]?.tether.to).toEqual({ x: target[0], y: target[1], z: target[2] });
        expect(layout.frame.matrices).toHaveLength(4 * 16);
        const pose = layout.frame.poses.find(a => a.agentId === 'child:2')!;
        const distance = Math.hypot(target[0]! - pose.x, target[2]! - pose.z);
        expect(-Math.sin(pose.yaw)).toBeCloseTo((target[0]! - pose.x) / distance);
        expect(-Math.cos(pose.yaw)).toBeCloseTo((target[2]! - pose.z) / distance);
    }
    const geometry = agentGeometry(1);
    expect(geometry.getAttribute('position').count).toBe(8 * 36);
    geometry.dispose();
});

it('regression: a crowded entrance has distinct instances and waiting names win the projected-label budget', () => {
    const people = Array.from({ length: 64 }, (_, index) => ({ id: String(index), role: 'Builder', focus: index % 2 ? 'a' : 'b', waiting: index === 63 }));
    const poses = crowdPositions(people, [{ id: 'a', x: 10, y: 1, z: 20 }, { id: 'b', x: 10, y: 1, z: 20 }]);
    expect(new Set(poses.map(pose => pose.x)).size).toBe(64);
    expect(packInstanceMatrices(poses).length).toBe(64 * 16);
    const projected = new Map(people.map((person, i) => [person.id, { x: i === 63 ? 0 : 100 * i, y: 100 }]));
    const plates = projectedAgentPlates(people, projected);
    expect(plates.get('63')).toMatchObject({ visible: true, dot: false });
    expect(plates.get('0')?.visible).toBe(false);
    expect([...plates.values()].filter(p => p.visible && !p.dot).length).toBe(PLATE_LIMIT);
});
