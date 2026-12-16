// @vitest-environment jsdom
/** WP-F: agent tags, their ask cards and speech bubbles, placed where the figures ARE. */
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { askCards, type WorldAsk } from '@builderforce/agent-world/stage';
import type { Projector } from '@builderforce/stage3d/kit';
import { StageBus } from '../anchor/stageBus';
import { AGENT_WORLD_COPY_EN as copy } from '../../viewSpec/agentWorldCopy';
import type { WorldActivity } from '../../viewSpec/worldActivity';
import { AgentPlate, AgentPlates, plateLines, type ActivityLayout, type PlateAgent } from './AgentLayer';
import { figureWalkers } from './figureMotion';
import { BUBBLE_MS, useSpeechBubbles } from './SpeechBubbles';

const lead: PlateAgent = {
    id: 'chat:1', role: 'Site builder', name: 'Site builder', source: 'chat', lead: true, task: 'shop-site pages',
    tool: 'Edit', focus: 'shop-site/styles/theme.css', state: 'executing',
};

afterEach(() => vi.useRealTimers());

describe('agent tag', () => {
    it('regression: a lead\'s tag shows its name, host, LEAD line and the action in hand', () => {
        render(<AgentPlate agent={lead} copy={copy} onSelect={vi.fn()} />);
        const plate = screen.getByRole('button', { name: 'Site builder' });
        expect(plate.dataset.state).toBe('executing');
        expect(plate.querySelector('.aw-plate__tag')!.textContent).toBe('BuilderForce');
        expect(plate.querySelector('.aw-plate__lead')!.textContent).toBe('LEAD · shop-site pages');
        expect(plate.querySelector('.aw-plate__act')!.textContent).toBe('Edit shop-site/styles/theme.css');
        expect(plate.querySelector('.aw-plate__dotname')!.textContent).toBe('Site');
    });

    it('a sub-agent has no tag; a department agent shows its role; an agent whose ask is on show repeats nothing', () => {
        expect(plateLines({ ...lead, parentId: 'chat:0' }, copy, undefined)).toMatchObject({ chip: undefined, lead: undefined });
        expect(plateLines({ ...lead, department: 'Sales', role: 'Closer', lead: false }, copy, undefined).chip).toBe('Closer');
        const [card] = askCards([{ id: 'q', agentId: 'chat:1', kind: 'question', question: 'Which?', options: [], ts: 1 }], undefined, false);
        expect(plateLines({ ...lead, waiting: true }, copy, card).action).toBeUndefined();
        expect(plateLines({ ...lead, waiting: true }, copy, undefined)).toMatchObject({ action: 'Needs you', state: 'waiting' });
    });
});

describe('plates follow the figures', () => {
    const agent: PlateAgent = { id: 'a', role: 'Builder', name: 'Builder', waiting: true };
    const ask: WorldAsk = { id: 'q', agentId: 'a', kind: 'question', question: 'Which colour?', options: ['red'], ts: 1 };
    const activity: WorldActivity = {
        agents: [agent], cards: askCards([ask], undefined, false), copy, focusedChat: undefined, hiddenChats: new Set(),
        focusAsk: vi.fn(), selectAgent: vi.fn(), onAnswer: undefined, registerStage: () => () => {},
    };
    // The crowd sends the agent to x 0; its figure is wherever its walker is.
    const layout = { shown: [agent], unit: 1, world: true,
        frame: { poses: [{ agentId: 'a', index: 0, x: 0, y: 0, z: 0, yaw: 0 }], dim: [{ id: 'a', opacity: 1, dimmed: false }], matrices: new Float32Array(16), plates: [], tethers: [] },
    } as unknown as ActivityLayout;
    const projector: Projector = { width: 1000, height: 600, pxPerWorld: 1, key: 'k', project(x, y, _z, out) { out[0] = x; out[1] = 300 - y * 10; return true; } };
    const stage = (walkerX: number) => {
        const bus = new StageBus();
        figureWalkers(bus).set('a', { x: walkerX, y: 0, z: 0, yaw: 0, phase: 0, moving: true });
        bus.frame(projector);
        render(<AgentPlates activity={activity} layout={layout} bus={bus} />);
        act(() => bus.frame(projector));
        return document.querySelector<HTMLElement>('[data-agent="a"]')!;
    };

    it('regression: the tag stands over the walking figure, not where the crowd sends it, with its ask card above it', () => {
        const slot = stage(420);
        const plate = slot.querySelector<HTMLElement>('.aw-plate')!;
        expect(plate.hidden).toBe(false);
        expect(plate.style.left).toBe('420px');
        const card = slot.querySelector<HTMLElement>('.aw-askov')!;
        expect(card.hidden).toBe(false);
        expect(card.dataset.dir).toBe('down');
        expect(card.querySelector('.aw-askcard')!.getAttribute('aria-label')).toBe('Builder asks: Which colour?. Answer');
    });

    it('regression: an off-screen agent\'s ask card pins to the nearest stage edge while its tag hides', () => {
        const slot = stage(-200);
        expect(slot.hidden).toBe(false);
        expect(slot.querySelector<HTMLElement>('.aw-plate')!.hidden).toBe(true);
        const card = slot.querySelector<HTMLElement>('.aw-askov')!;
        expect(card.hidden).toBe(false);
        expect(card.dataset.pin).toBe('left');
    });
});

describe('speech bubbles', () => {
    it('regression: what an agent just said shows for five seconds; what was said before the world opened does not', () => {
        vi.useFakeTimers();
        const { result, rerender } = renderHook(({ agents }) => useSpeechBubbles(agents), { initialProps: { agents: [{ id: 'a', said: 'old news' }] } });
        expect(result.current.size).toBe(0);
        rerender({ agents: [{ id: 'a', said: 'Reading the styles' }] });
        expect(result.current.get('a')).toBe('Reading the styles');
        act(() => { vi.advanceTimersByTime(BUBBLE_MS + 1); });
        expect(result.current.has('a')).toBe(false);
    });
});
