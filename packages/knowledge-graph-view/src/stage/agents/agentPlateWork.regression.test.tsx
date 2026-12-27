// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { askCards } from '@builderforce/agent-world/stage';
import type { Projector } from '@builderforce/stage3d/kit';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { WorldActivity } from '../../viewSpec/worldActivity';
import { StageBus } from '../anchor/stageBus';
import { AgentPlates, agentLayout, firstAgentCards } from './AgentLayer';
import { emptyLotScene } from './emptyLotScene';

function roster(id: string): WorldActivity {
    return { agents: [{ id, role: 'Builder', name: id }], cards: [], copy, focusedChat: undefined, hiddenChats: new Set(),
        focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined };
}

it('regression: only the first agent-level question is attached to each plate', () => {
    const questions = askCards(['a', 'a', 'a', 'b'].map((agentId, i) => ({
        id: String(i), agentId, kind: 'question' as const, question: 'Which?', options: ['a'], ts: i,
    })), undefined, false);
    const [first, ...rest] = questions;
    const cards = firstAgentCards([{ ...first!, presentation: 'overlay' }, ...rest]);
    expect(cards.size).toBe(2);
    expect(cards.get('a')).toBe(rest[0]);
    expect(cards.get('b')).toBe(rest[2]);
});

it('regression: no focus reads no graph keys and a resolved node alias stops the graph walk', () => {
    const { placement } = emptyLotScene();
    const bus = new StageBus(), activity = roster('a');
    const graph = { ...placement, scale: new Float32Array(2), agentDoors: { 0: [1, 0, 2] as [number, number, number] } };
    const read = vi.fn(() => 'node:file.ts');
    const keys = ['node:file.ts', 'other'];
    Object.defineProperty(keys, 0, { get: read });
    Object.defineProperty(keys, 1, { get() { throw Error('walk continued after the last focus'); } });
    agentLayout(activity, keys, graph, bus);
    agentLayout({ ...activity, hiddenChats: new Set(['hidden']), agents: [
        { id: 'b', role: 'Builder', chatId: 'hidden', focus: 'unresolved.ts' },
    ] }, keys, graph, bus);
    expect(read).not.toHaveBeenCalled();
    agentLayout({ ...activity, agents: [{ id: 'a', role: 'Builder', focus: 'file.ts' }] }, keys, graph, bus);
    expect(read).toHaveBeenCalledTimes(1);
});

it('regression: camera frames reuse the plate DOM and a changed roster targets only its new elements', () => {
    const bus = new StageBus(), { placement } = emptyLotScene();
    const projector: Projector = { width: 960, height: 600, pxPerWorld: 1, key: 'p',
        project(_x, y, _z, out) { out[0] = 480; out[1] = 300 - y; return true; } };
    const layer = (activity: WorldActivity) =>
        <AgentPlates activity={activity} layout={agentLayout(activity, [], placement, bus)} bus={bus} />;
    bus.frame(projector);
    const view = render(layer(roster('a')));
    const old = view.container.querySelector<HTMLElement>('[data-agent="a"]')!;
    const lookup = vi.spyOn(old, 'querySelector');
    bus.frame(projector);
    bus.frame({ ...projector, key: 'moved' });
    expect(lookup).not.toHaveBeenCalled();
    const same = roster('a');
    const cards = askCards([{ id: 'ask', agentId: 'a', kind: 'question', question: 'Which?', options: ['a'], ts: 1 }], undefined, false);
    view.rerender(layer({ ...same, cards }));
    bus.frame(projector);
    expect(old.querySelector<HTMLElement>('.aw-askov')!.hidden).toBe(false);
    view.rerender(layer(same));
    expect(old.querySelector('.aw-askov')).toBeNull();
    view.rerender(layer(roster('b')));
    bus.frame(projector);
    expect(old.isConnected).toBe(false);
    expect(view.container.querySelector<HTMLElement>('[data-agent="b"]')!.hidden).toBe(false);
});

it('regression: a node without a file alias leaves later matching marks reachable', () => {
    const { placement } = emptyLotScene();
    const bus = new StageBus();
    const keys = ['node:unmapped', 'file.ts', 'unused'];
    const match = vi.fn(() => 'file.ts');
    Object.defineProperty(keys, 1, { get: match });
    Object.defineProperty(keys, 2, { get() { throw Error('continued past direct match'); } });
    agentLayout({ ...roster('a'), agents: [{ id: 'a', role: 'Builder', focus: 'file.ts' }] }, keys,
        { ...placement, scale: new Float32Array(3), agentDoors: { 1: [10, 0, 30] } }, bus);
    expect(match).toHaveBeenCalledTimes(1);
});
