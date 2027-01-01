// @vitest-environment jsdom
/** Needs-you rows carry the kind glyph and the asking agent's colour; chat rows carry their lead's colour and run state. */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { agentColourIndex, type WorldActivityState, type WorldAgent } from '@builderforce/agent-world/stage';
import { AgentWorldSurface } from './AgentWorldSurface';
import { agentSwatch } from './agentColours';

const agent = (id: string, extra: Partial<WorldAgent> = {}): WorldAgent => ({
    id, role: id, state: 'idle', lead: false, executive: false, runs: 0, tokens: 0, spentMc: 0, actions: 0, ...extra,
});
const state: WorldActivityState = {
    agents: [agent('chat:1', { name: 'One', source: 'chat', state: 'executing' }), agent('chat:2', { name: 'Two', source: 'chat' })],
    asks: [{ id: 'a1', agentId: 'chat:1', kind: 'approval', question: 'Push it?', ts: 1, options: [] },
        { id: 'q1', agentId: 'chat:2', kind: 'question', question: 'Which?', ts: 2, options: ['x'] }],
};
beforeEach(() => sessionStorage.clear());

describe('agent colours in the panel', () => {
    it('regression: the agent swatch is its colour slot, the one the plates and figures use', () => {
        expect(agentSwatch('chat:1')).toEqual({ '--c': `var(--aw-agent-${agentColourIndex('chat:1')})` });
    });

    it('regression: each needs-you row shows ! for an approval and ? for a question, with the asking agent\'s colour', () => {
        render(<AgentWorldSurface worldState={state} initialTab="needsYou" stage={<div />} />);
        const marks = [...document.querySelectorAll<HTMLElement>('.aw-needs-row__mark')];
        const rows = new Map(marks.map(mark => [mark.querySelector('b')!.textContent, mark.querySelector<HTMLElement>('.aw-swatch')!.style.getPropertyValue('--c')]));
        expect(rows).toEqual(new Map([
            ['!', `var(--aw-agent-${agentColourIndex('chat:1')})`],
            ['?', `var(--aw-agent-${agentColourIndex('chat:2')})`],
        ]));
    });

    it('regression: each chat row shows its lead\'s colour and run state', () => {
        render(<AgentWorldSurface worldState={state} initialTab="chats" stage={<div />} />);
        const row = screen.getByRole('button', { name: 'Focus chat One' }).closest('.aw-activity-list > div')!;
        const swatch = row.querySelector<HTMLElement>('.aw-swatch')!;
        expect(swatch.style.getPropertyValue('--c')).toBe(`var(--aw-agent-${agentColourIndex('chat:1')})`);
        // chat:1 is waiting on its approval: the waiting state wins over executing.
        expect(swatch.dataset.state).toBe('waiting');
    });
});
