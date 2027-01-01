import type { LayerAgent } from '@builderforce/agent-world/stage';
import { expect, it } from 'vitest';
import { chatTitles } from './worldActivity';

const titlesOf = (agents: readonly LayerAgent[], rows: readonly { id: string; title: string }[] = []) =>
    [...chatTitles(new Map(agents.map((agent) => [agent.id, agent])), rows)];

it('lists the host\'s chats first, each under the id its agents carry', () => {
    const agents: LayerAgent[] = [{ id: 'chat:1', role: 'One', chatId: 'chat:1' }, { id: '2', role: 'Two', chatId: '2' }];
    expect(titlesOf(agents, [{ id: '2', title: 'Second' }, { id: '1', title: 'First' }, { id: '3', title: 'Nobody in it' }]))
        .toEqual([['2', 'Second'], ['chat:1', 'First'], ['3', 'Nobody in it']]);
});

it('adds each chat that no row names once, by its lead: the name, else the role, else the id', () => {
    const agents: LayerAgent[] = [
        { id: 'child', role: 'helper', chatId: 'chat:1' }, { id: 'chat:1', role: 'One', name: 'Ann', chatId: 'chat:1' },
        { id: 'chat:2', role: 'Two', chatId: 'chat:2' }, { id: 'orphan', role: 'helper', chatId: 'chat:3' }, { id: 'alone', role: 'free' },
    ];
    expect(titlesOf(agents)).toEqual([['chat:1', 'Ann'], ['chat:2', 'Two'], ['chat:3', 'chat:3']]);
});
