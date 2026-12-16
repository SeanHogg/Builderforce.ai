// @vitest-environment jsdom
/** WP-F plate variants: the picked plate's ring, a person's dotted plate, the focused chat's lead line, "You" bubbles. */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askCards } from '@builderforce/agent-world/stage';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../anchor/stageBus';
import { setWorldSelected } from '../interaction/worldSelection';
import { agentKey } from '../interaction/affordances';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import { personAgent, type WorldActivity } from '../../viewSpec/worldActivity';
import { WorldAskCard } from '../../viewSpec/WorldAskCard';
import { AgentPlate, AgentPlates, plateLines, type ActivityLayout, type PlateAgent } from './AgentLayer';
import { figureWalkers } from './figureMotion';
import { BUBBLE_MS, YOU_BUBBLE_MS, useSpeechBubbles } from './SpeechBubbles';

const lead: PlateAgent = { id: 'chat:1', role: 'Site builder', name: 'Site builder', source: 'chat', chatId: 'chat:1', lead: true, task: 'shop-site pages' };

afterEach(() => vi.useRealTimers());

describe('the picked plate', () => {
    it('regression: the selected agent\'s plate is pressed (ringed in its colour); the others are not', () => {
        const { rerender } = render(<AgentPlate agent={lead} copy={copy} selected onSelect={vi.fn()} />);
        expect(screen.getByRole('button', { name: 'Site builder' }).getAttribute('aria-pressed')).toBe('true');
        rerender(<AgentPlate agent={lead} copy={copy} onSelect={vi.fn()} />);
        expect(screen.getByRole('button', { name: 'Site builder' }).getAttribute('aria-pressed')).toBe('false');
    });

    it('regression: the plates follow the world\'s pick', () => {
        const agent: PlateAgent = { id: 'a', role: 'Builder', name: 'Builder' };
        const activity: WorldActivity = { agents: [agent], cards: [], copy, focusedChat: undefined, hiddenChats: new Set(),
            focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined, registerStage: () => () => {} };
        const layout = { shown: [agent], unit: 1, world: true,
            frame: { poses: [{ agentId: 'a', index: 0, x: 0, y: 0, z: 0, yaw: 0 }], dim: [{ id: 'a', opacity: 1, dimmed: false }], matrices: new Float32Array(16), plates: [], tethers: [] },
        } as unknown as ActivityLayout;
        const projector: Projector = { width: 1000, height: 600, pxPerWorld: 1, key: 'k', project(x, y, _z, out) { out[0] = x + 500; out[1] = 300 - y * 10; return true; } };
        const bus = new StageBus();
        figureWalkers(bus).set('a', { x: 0, y: 0, z: 0, yaw: 0, phase: 0, moving: false });
        bus.frame(projector);
        render(<AgentPlates activity={activity} layout={layout} bus={bus} />);
        const plate = () => document.querySelector<HTMLElement>('[data-agent="a"] .aw-plate')!;
        expect(plate().getAttribute('aria-pressed')).toBe('false');
        act(() => setWorldSelected(bus, agentKey('a')));
        expect(plate().getAttribute('aria-pressed')).toBe('true');
    });
});

describe('a person\'s plate', () => {
    it('regression: a person has a dotted plate tagged "you" for the viewer and "here" for the others, with no work lines', () => {
        const you = personAgent({ id: 'person:u1', title: 'Sam', you: true, said: 'Make it blue' });
        expect(you).toEqual({ id: 'person:u1', name: 'Sam', role: 'Sam', person: true, you: true, said: 'Make it blue' });
        render(<AgentPlate agent={you} copy={copy} onSelect={vi.fn()} />);
        const plate = screen.getByRole('button', { name: 'Sam' });
        expect(plate.dataset.person).toBe('');
        expect(plate.querySelector('.aw-plate__tag')!.textContent).toBe(copy.plateYou);
        expect(plateLines(personAgent({ id: 'person:u2', title: 'Ana' }), copy, undefined)).toMatchObject({ chip: copy.plateHere, lead: undefined, action: undefined });
    });
});

describe('the focused chat\'s lead', () => {
    it('regression: the lead of the focused chat reads IN THIS CHAT; other leads read LEAD', () => {
        expect(plateLines(lead, copy, undefined, 'chat:1').lead).toBe('IN THIS CHAT · shop-site pages');
        expect(plateLines(lead, copy, undefined, 'chat:2').lead).toBe('LEAD · shop-site pages');
        expect(plateLines(lead, copy, undefined).lead).toBe('LEAD · shop-site pages');
    });
});

describe('the ask card links to the chat', () => {
    const card = askCards([{ id: 'q', agentId: 'chat:1', kind: 'question', question: 'Which?', options: ['a'], ts: 1 }], undefined, false)[0]!;
    const activityWith = (agents: WorldActivity['agents']): WorldActivity => ({ agents, cards: [card], copy, focusedChat: undefined, hiddenChats: new Set(),
        focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined, registerStage: () => () => {} });

    it('regression: an agent working in a chat can be answered there: the link opens it', () => {
        const activity = activityWith([lead]);
        render(<WorldAskCard card={card} activity={activity} variant="full" />);
        fireEvent.click(screen.getByRole('button', { name: copy.askInChat }));
        expect(activity.selectAgent).toHaveBeenCalledWith('chat:1');
    });

    it('an agent with no chat has no chat link', () => {
        render(<WorldAskCard card={card} activity={activityWith([{ id: 'chat:1', role: 'Worker' }])} variant="full" />);
        expect(screen.queryByRole('button', { name: copy.askInChat })).toBeNull();
    });
});

describe('"You" bubbles', () => {
    it('regression: what you sent shows for four seconds; an agent\'s line still shows for five', () => {
        vi.useFakeTimers();
        const { result, rerender } = renderHook(({ agents }) => useSpeechBubbles(agents), {
            initialProps: { agents: [{ id: 'person:u1', you: true }, { id: 'a' }] as { id: string; said?: string; you?: boolean }[] },
        });
        rerender({ agents: [{ id: 'person:u1', you: true, said: 'Make it blue' }, { id: 'a', said: 'On it' }] });
        expect(result.current.get('person:u1')).toBe('Make it blue');
        act(() => { vi.advanceTimersByTime(YOU_BUBBLE_MS + 1); });
        expect(result.current.has('person:u1')).toBe(false);
        expect(result.current.get('a')).toBe('On it');
        act(() => { vi.advanceTimersByTime(BUBBLE_MS - YOU_BUBBLE_MS); });
        expect(result.current.has('a')).toBe(false);
    });
});
