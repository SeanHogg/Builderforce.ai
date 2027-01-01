// @vitest-environment jsdom
/** Replaying a recorded time from the timeline: the choice of time, play, speed, the next event, where detail ends, and its states. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import type { ReplaySelection } from './agentWorldTypes';
import type { RecordedRange, RecordedReplay } from './recordedReplay';
import { AgentWorldSurface } from './AgentWorldSurface';
import { WorldTimeline } from './WorldTimeline';
import { fillTemplate } from '../template';

const NOW = new Date(2026, 11, 31, 15, 30).getTime();
const MIDNIGHT = new Date(2026, 11, 31).getTime();
const HOUR = 3_600_000;
const LIVE: ReplaySelection = { mode: 'live' };

let frames: FrameRequestCallback[] = [];
const runFrame = (now: number) => act(() => { const due = frames; frames = []; for (const cb of due) cb(now); });
beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const read = (more: Partial<RecordedRange> = {}): RecordedRange => ({ moments: [], totals: [], partial: false, loading: false, failed: false, ...more });
const worked = read({ moments: [{ agentId: 'a', ts: MIDNIGHT + 9 * HOUR }, { agentId: 'b', ts: MIDNIGHT + 10 * HOUR }] });
const sourceOf = (answer: RecordedRange): RecordedReplay & { retry: ReturnType<typeof vi.fn> } => ({ read: () => answer, retry: vi.fn(), formatMoment: at => 'at ' + at, formatDay: at => 'day ' + new Date(at).getUTCDate() });

const mount = (answer: RecordedRange, value = LIVE, more: Partial<Parameters<typeof WorldTimeline>[0]> = {}) => {
    const source = sourceOf(answer), onScrub = vi.fn(), onChange = vi.fn();
    const props = { copy, value, onChange, onScrub, recorded: source, ...more };
    const view = render(<WorldTimeline {...props} />);
    return { source, onScrub, onChange, show: (next: Partial<typeof props>) => view.rerender(<WorldTimeline {...props} {...next} />) };
};
const openSource = () => fireEvent.click(screen.getByRole('button', { name: copy.replaySource }));
const choose = (label: string) => { openSource(); fireEvent.click(screen.getByRole('button', { name: label })); };
const shown = () => screen.getByTestId('agent-world-recorded-at').textContent;
const next = () => screen.getByRole('button', { name: copy.replayNext });

describe('choosing a time', () => {
    it('D4: today opens held at its start, beside Live and the commits', () => {
        const { onScrub } = mount(worked);
        expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
        choose(copy.replayToday);
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(MIDNIGHT);
        expect(shown()).toBe('at ' + MIDNIGHT);
        expect(screen.getByTestId('agent-world-replay-source').textContent).toBe(copy.replayToday);
        expect(screen.getByTestId('agent-world-play').getAttribute('aria-label')).toBe(copy.run);
    });

    it('a picked day asks for its date first, and takes none that has not begun', () => {
        const { onScrub } = mount(worked);
        choose(copy.replayDay);
        const field = screen.getByTestId('agent-world-replay-date');
        expect(field.getAttribute('max')).toBe('2026-12-31');
        expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
        fireEvent.change(field, { target: { value: '2026-12-05' } });
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(new Date(2026, 11, 5).getTime());
    });

    it('from a commit replay the source is live again first, then the time opens', () => {
        const { onChange, onScrub, show } = mount(worked, { mode: 'commit', commit: 'abc1234' }, { commits: [{ sha: 'abc1234', title: 'One', at: '2026-01-01', refs: [] }] });
        choose(copy.replayYesterday);
        expect(onChange).toHaveBeenCalledWith({ mode: 'live' });
        show({ value: { mode: 'live' } });
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(new Date(2026, 11, 30).getTime());
        expect(screen.getByTestId('agent-world-recorded')).toBeTruthy();
    });

    it('Live, or a new source, closes it', () => {
        const { onScrub, show } = mount(worked);
        choose(copy.replayToday);
        openSource();
        fireEvent.click(screen.getByTestId('agent-world-replay-live'));
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(undefined);
        expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
        choose(copy.replayToday);
        show({ value: { mode: 'live' } });
        expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
    });

    it('regression: a host with no records (VS Code) offers no dates', () => {
        render(<WorldTimeline copy={copy} value={LIVE} onChange={vi.fn()} onScrub={vi.fn()} />);
        openSource();
        expect(screen.queryByRole('button', { name: copy.replayToday })).toBeNull();
    });
});

describe('moving through it', () => {
    it('the next event is a stop, and there is none after the last', () => {
        const { onScrub } = mount(worked);
        choose(copy.replayToday);
        for (const hour of [9, 10]) {
            fireEvent.click(next());
            runFrame(0);
            expect(onScrub).toHaveBeenLastCalledWith(MIDNIGHT + hour * HOUR);
        }
        expect(next().getAttribute('aria-disabled')).toBe('true');
    });

    it('plays faster than it happened, and stops at the end instead of going on to live', () => {
        const { onScrub } = mount(worked);
        choose(copy.replayToday);
        runFrame(0);
        fireEvent.click(screen.getByRole('button', { name: '60×' }));
        fireEvent.click(screen.getByTestId('agent-world-play'));
        runFrame(1_000);
        runFrame(2_000);
        expect(shown()).toBe('at ' + (MIDNIGHT + 300_000));
        runFrame(10_000_000);
        runFrame(10_000_016);
        expect(onScrub).toHaveBeenLastCalledWith(NOW);
        expect(screen.getByTestId('agent-world-play').getAttribute('aria-label')).toBe(copy.run);
        fireEvent.click(screen.getByTestId('agent-world-play'));
        expect(shown()).toBe('at ' + MIDNIGHT);
    });

    it('the keyboard moves the moment with a slider that says it', () => {
        const { onScrub } = mount(worked);
        choose(copy.replayToday);
        const slider = screen.getByRole('slider', { name: copy.replayTime });
        fireEvent.change(slider, { target: { value: String(MIDNIGHT + HOUR) } });
        runFrame(0);
        expect(onScrub.mock.lastCall![0]).toBeGreaterThan(MIDNIGHT);
        expect(slider.getAttribute('aria-valuetext')).toBe(shown());
    });
});

describe('what is known of it', () => {
    const status = () => within(screen.getByTestId('agent-world-recorded')).getByRole('status').textContent;

    it('says it is reading, that there is nothing, or that some is missing', () => {
        const { show } = mount(read({ loading: true }));
        choose(copy.replayToday);
        expect(status()).toBe(copy.replayLoading);
        show({ recorded: sourceOf(read()) });
        expect(status()).toBe(copy.replayEmpty);
        show({ recorded: sourceOf({ ...worked, partial: true }) });
        expect(status()).toBe(copy.replayPartial);
        show({ recorded: sourceOf(worked) });
        expect(status()).toBe('');
    });

    it('a read that failed says so and is tried again', () => {
        const { source } = mount(read({ failed: true }));
        choose(copy.replayToday);
        expect(status()).toBe(copy.replayFailed);
        fireEvent.click(screen.getByRole('button', { name: copy.replayRetry }));
        expect(source.retry).toHaveBeenCalledTimes(1);
    });

    it('marks where full detail ends with a sentence, and lists the daily totals before it', () => {
        const detailFrom = MIDNIGHT + HOUR;
        const totals = [{ day: '2026-12-31', agentId: 'a', name: 'Ada', tool: 'read_file', calls: 12 }];
        const { show } = mount({ ...worked, detailFrom, totals });
        choose(copy.replayToday);
        expect(screen.getByTestId('agent-world-recorded-limit').textContent).toBe(fillTemplate(copy.replayDetailFrom, { date: 'at ' + detailFrom }));
        expect(screen.getByText(fillTemplate(copy.replayTotalRow, { day: 'day 31', name: 'Ada', tool: 'read_file', count: 12 }))).toBeTruthy();
        show({ recorded: sourceOf(read({ detailFrom: NOW, totals })) });
        expect(screen.getByTestId('agent-world-recorded-limit').textContent).toBe(copy.replayNoDetail);
        expect(status()).toBe('');
    });

    it('records that went away (another project) give the live World back', () => {
        const { onScrub, show } = mount(worked);
        choose(copy.replayToday);
        runFrame(0);
        show({ recorded: undefined as never });
        runFrame(0);
        expect(onScrub).toHaveBeenLastCalledWith(undefined);
        expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
    });
});

it('D4: the shell rebuilds the World at the moment replayed, and back at the live head drops it', () => {
    const empty = { agents: [], asks: [] };
    const rewind = vi.fn(() => empty);
    render(<AgentWorldSurface worldState={empty} rewind={rewind} recorded={sourceOf(worked)} />);
    choose(copy.replayToday);
    runFrame(0);
    expect(rewind).toHaveBeenLastCalledWith(MIDNIGHT);
    fireEvent.click(next());
    runFrame(0);
    expect(rewind).toHaveBeenLastCalledWith(MIDNIGHT + 9 * HOUR);
    openSource();
    fireEvent.click(screen.getByTestId('agent-world-replay-live'));
    runFrame(0);
    expect(screen.queryByTestId('agent-world-recorded')).toBeNull();
});

it('regression: a host that cannot rewind is offered no dates, whatever it recorded', () => {
    render(<AgentWorldSurface recorded={sourceOf(worked)} />);
    openSource();
    expect(screen.queryByRole('button', { name: copy.replayToday })).toBeNull();
});
