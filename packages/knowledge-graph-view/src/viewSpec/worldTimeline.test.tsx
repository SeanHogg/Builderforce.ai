// @vitest-environment jsdom
/** WP-L: the timeline matches the mockup: lanes in the agent's world colour, live-session play and pause, the live indicator and the budget. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { agentToken } from './timelineLanes';
import { WorldTimeline } from './WorldTimeline';
import { fillTemplate } from '../template';

const commits = [{ sha: 'abc1234', title: 'One', at: '2026-01-01', refs: [] }, { sha: 'def5678', title: 'Two', at: '2026-01-02', refs: [] }];
const files = (last: number) => [{ agentId: 'a', path: 'a.ts', seq: 1, ts: 0 }, { agentId: 'b', path: 'b.ts', seq: 2, ts: last }];
const LIVE = { mode: 'live' } as const;

// Animation frames run only when the test says so, with the timestamp it gives.
let frames: FrameRequestCallback[] = [];
const runFrame = (now: number) => act(() => { const due = frames; frames = []; for (const cb of due) cb(now); });
beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const play = () => screen.getByTestId('agent-world-play');
const source = () => screen.getByTestId('agent-world-replay-source');
const meter = () => screen.getByTestId('agent-world-budget').querySelector('[role="meter"]')!;

describe('live-session play', () => {
    it('regression: with only live activity the play button works and the session starts following live', () => {
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(100_000)} onScrub={vi.fn()} />);
        expect(play().getAttribute('aria-disabled')).toBeNull();
        expect(play().getAttribute('aria-label')).toBe(copy.stop);
        expect(source().textContent).toBe(copy.live);
        expect(source().querySelector('.aw-rdot')?.classList.contains('hollow')).toBe(false);
    });

    it('regression: pause holds the world at its moment while new activity arrives, and the source shows how far behind live it is', () => {
        const onScrub = vi.fn();
        const view = render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(100_000)} onScrub={onScrub} />);
        fireEvent.click(play());
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(100_000);
        expect(play().getAttribute('aria-label')).toBe(copy.run);
        view.rerender(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(160_000)} onScrub={onScrub} />);
        expect(screen.getByTestId('agent-world-clock').textContent).toBe('01:40 / 02:40');
        expect(source().textContent).toContain(fillTemplate(copy.liveBehind, { behind: '1:00' }));
        expect(source().querySelector('.aw-rdot')?.classList.contains('hollow')).toBe(true);
        expect(source().getAttribute('aria-label')).toBe(fillTemplate(copy.liveJumpBack, { label: fillTemplate(copy.liveBehind, { behind: '1:00' }) }));
    });

    it('regression: play from a paused moment runs forward at the speed and follows live again at the head', () => {
        const onScrub = vi.fn();
        const view = render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(100_000)} onScrub={onScrub} />);
        fireEvent.click(play());
        runFrame(0);
        view.rerender(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(160_000)} onScrub={onScrub} />);
        fireEvent.click(screen.getByRole('button', { name: '1×', description: /^Replay speed/ }));
        fireEvent.click(play());
        expect(play().getAttribute('aria-label')).toBe(copy.stop);
        runFrame(1_000);
        runFrame(11_000); // 10 s at 2× = 20 s of the session
        expect(screen.getByTestId('agent-world-clock').textContent).toBe('02:00 / 02:40');
        runFrame(31_000); // reaches the head
        runFrame(31_016);
        expect(onScrub).toHaveBeenLastCalledWith(undefined);
        expect(source().textContent).toBe(copy.live);
        expect(play().getAttribute('aria-label')).toBe(copy.stop);
    });

    it('regression: scrubbing the live session pauses it there', () => {
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(100_000)} onScrub={vi.fn()} />);
        fireEvent.pointerDown(screen.getByTestId('agent-world-lanes'), { clientX: 5, pointerId: 1 });
        expect(play().getAttribute('aria-label')).toBe(copy.run);
        expect(source().textContent).toContain(fillTemplate(copy.liveBehind, { behind: '1:40' }));
    });

    it('regression: the source button jumps back to the live head', () => {
        const onChange = vi.fn();
        render(<WorldTimeline copy={copy} value={LIVE} onChange={onChange} activity={files(100_000)} onScrub={vi.fn()} />);
        fireEvent.click(play());
        fireEvent.click(source());
        expect(onChange).toHaveBeenLastCalledWith({ mode: 'live' });
        expect(source().textContent).toBe(copy.live);
    });

    it('regression: with nothing in the live session, play replays the branch commits', () => {
        const onChange = vi.fn();
        render(<WorldTimeline copy={copy} value={LIVE} onChange={onChange} commits={commits} />);
        expect(play().getAttribute('aria-label')).toBe(copy.run);
        fireEvent.click(play());
        expect(onChange).toHaveBeenCalledWith({ mode: 'commit', commit: 'abc1234' });
    });

    it('regression: with nothing to play the play and speed buttons are disabled', () => {
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} />);
        expect(play().getAttribute('aria-disabled')).toBe('true');
        expect(screen.getByRole('button', { name: '1×', description: /^Replay speed/ }).getAttribute('aria-disabled')).toBe('true');
    });
});

describe('source label', () => {
    it('regression: a commit replay names the commit, with no live dot', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'commit', commit: 'abc1234' }} onChange={vi.fn()} commits={commits} />);
        expect(source().querySelector('[data-detail]')?.getAttribute('data-detail')).toBe('abc1234 · One');
        expect(source().getAttribute('aria-label')).toBe(copy.commit + ' · abc1234 · One');
        expect(source().getAttribute('data-short')).toBe('abc1234');
        expect(source().classList.contains('live-on')).toBe(false);
        expect(source().querySelector('.aw-rdot')?.hasAttribute('hidden')).toBe(true);
    });

    it('regression: a range names both ends', () => {
        render(<WorldTimeline copy={copy} value={{ mode: 'range', from: 'abc1234', to: 'def5678' }} onChange={vi.fn()} commits={commits} />);
        expect(source().querySelector('[data-detail]')?.getAttribute('data-detail')).toBe('abc1234..def5678');
        expect(source().getAttribute('data-short')).toBe('def5678');
    });
});

describe('lanes', () => {
    it("regression: each lane is drawn in the agent's world colour (the stage token) when the theme sets it", () => {
        const styles: string[] = [];
        const context = { clearRect: vi.fn(), setTransform: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), fill: vi.fn(),
            fillRect: () => { styles.push(String(context.fillStyle)); }, fillStyle: '', globalAlpha: 1 };
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
        const slot = agentToken('a');
        vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: (name: string) => (name === slot ? 'rgb(1, 2, 3)' : ''), color: 'rgb(9, 9, 9)' } as unknown as CSSStyleDeclaration);
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} activity={files(100)} />);
        expect(styles).toContain('rgb(1, 2, 3)');
        // Tokens only: with none set the strip falls back to the element's own text colour, never a literal.
        expect(styles).toContain('rgb(9, 9, 9)');
    });
});

describe('budget', () => {
    it('regression: the meter reports its share and turns to the danger state when the budget is used up', () => {
        const view = render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} budget={{ spent: 1.5, cap: 5, period: 'day' }} />);
        expect(meter().getAttribute('aria-valuenow')).toBe('30');
        expect(screen.getByTestId('agent-world-budget').getAttribute('data-over')).toBe('false');
        view.rerender(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} budget={{ spent: 6, cap: 5, period: 'month' }} />);
        expect(meter().getAttribute('aria-valuenow')).toBe('100');
        expect(screen.getByTestId('agent-world-budget').getAttribute('data-over')).toBe('true');
        expect(screen.getByTestId('agent-world-budget').textContent).toContain('$6.00 / $5.00 this month');
    });

    it('regression: no budget prop, no meter', () => {
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} />);
        expect(screen.queryByTestId('agent-world-budget')).toBeNull();
    });
});
