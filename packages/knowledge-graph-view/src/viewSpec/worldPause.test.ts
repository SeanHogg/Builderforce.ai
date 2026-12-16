import { describe, expect, it, vi } from 'vitest';
import type { LayerAgent } from '@builderforce/agent-world/stage';
import { AGENT_WORLD_COPY_EN } from './agentWorldCopy';
import { agentPausePort } from './worldActivity';
import { pausesAt, timelineEnd, timelineModel } from './timelineLanes';
import { actionIcon, actionLabel, barActions, routeOf, type ActionPorts } from '../stage/interaction/affordances';
import { target } from '../stage/interaction/targetFixture';

const agents: LayerAgent[] = [
    { id: 'chat:1', name: 'Coder', role: 'chat', state: 'executing' } as LayerAgent,
    { id: 'chat:2', name: 'Held', role: 'chat', state: 'executing', paused: true } as LayerAgent,
    { id: 'chat:3', name: 'Done', role: 'chat', state: 'idle' } as LayerAgent,
    { id: 'person:me', name: 'Me', role: 'Me', person: true } as LayerAgent,
];

describe('the Agent World Pause / Resume chip (AE-G103)', () => {
    it('regression: the action bar shows Pause on a running agent and Resume on a paused one, and the chip toggles the run', () => {
        const onPause = vi.fn();
        const ports: ActionPorts = { selectAgent: vi.fn(), pause: agentPausePort(agents, onPause) };
        const running = target('agent', { source: 'agent', ref: 'chat:1', slot: 1 });
        const held = target('agent', { source: 'agent', ref: 'chat:2', slot: 2 });

        expect(barActions(running, ports)).toContain('pause');
        expect(actionLabel('pause', running, ports, AGENT_WORLD_COPY_EN)).toBe(AGENT_WORLD_COPY_EN.actPause);
        expect(actionIcon('pause', running, ports)).toBe('pause');
        routeOf('pause', running, ports)!();
        expect(onPause).toHaveBeenLastCalledWith('chat:1', true);

        expect(barActions(held, ports)).toContain('pause');
        expect(actionLabel('pause', held, ports, AGENT_WORLD_COPY_EN)).toBe(AGENT_WORLD_COPY_EN.actResume);
        expect(actionIcon('pause', held, ports)).toBe('play');
        routeOf('pause', held, ports)!();
        expect(onPause).toHaveBeenLastCalledWith('chat:2', false);
    });

    it('no chip on an idle agent, a person, or where the host passes no pause port', () => {
        const ports: ActionPorts = { selectAgent: vi.fn(), pause: agentPausePort(agents, vi.fn()) };
        expect(barActions(target('agent', { source: 'agent', ref: 'chat:3', slot: 3 }), ports)).not.toContain('pause');
        expect(barActions(target('agent', { source: 'agent', ref: 'person:me', slot: 4 }), ports)).not.toContain('pause');
        expect(barActions(target('agent', { source: 'agent', ref: 'chat:1', slot: 1 }), { selectAgent: vi.fn() })).not.toContain('pause');
        // an agent with no run of the host behind it (a launcher-workforce agent): no chip that does nothing
        const hostless: ActionPorts = { selectAgent: vi.fn(), pause: agentPausePort(agents, vi.fn(), (id) => id !== 'chat:1') };
        expect(barActions(target('agent', { source: 'agent', ref: 'chat:1', slot: 1 }), hostless)).not.toContain('pause');
        expect(barActions(target('agent', { source: 'agent', ref: 'chat:2', slot: 2 }), hostless)).toContain('pause');
    });

    it('every pause label is in the copy', () => {
        expect(AGENT_WORLD_COPY_EN.actPause).toBe('Pause');
        expect(AGENT_WORLD_COPY_EN.actResume).toBe('Resume');
        expect(AGENT_WORLD_COPY_EN.platePaused).toBe('Paused');
    });
});

describe('the timeline lane of a paused agent (AE-G103)', () => {
    it('regression: a paused span is kept on the model and stretches its agent\'s lane over it', () => {
        const model = timelineModel([{ agentId: 'a', ts: 10 }], undefined, [], [], [{ agentId: 'a', from: 20, to: 60 }, { agentId: 'b', from: 80 }]);
        expect(model.pauses).toHaveLength(2);
        expect(model.lanes).toEqual([{ agentId: 'a', from: 10, to: 60 }, { agentId: 'b', from: 80, to: 80 }]);
        expect(timelineEnd(model)).toBe(80);
    });

    it('regression: an open span reaches now while the agent is held, a closed one keeps its end', () => {
        const spans = [{ agentId: 'a', from: 20, to: 60 }, { agentId: 'b', from: 80 }];
        expect(pausesAt(spans, 200)).toEqual([{ agentId: 'a', from: 20, to: 60 }, { agentId: 'b', from: 80, to: 200 }]);
        expect(pausesAt([spans[0]!], 200)).toEqual([spans[0]]);
        expect(timelineEnd(timelineModel([], undefined, [], [], pausesAt(spans, 200)))).toBe(200);
    });

    it('without pauses the model carries an empty list', () => {
        expect(timelineModel([{ agentId: 'a', ts: 10 }], undefined).pauses).toEqual([]);
    });
});
