// @vitest-environment jsdom
/** The World's other action rows are icons too: Selected's Open, the timeline's play and speed, and an object's inside. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { AgentWorldSurface } from './AgentWorldSurface';
import { campaignSource } from './interior/interiorFixture';
import { WorldTimeline } from './WorldTimeline';

afterEach(cleanup);

let world: WorkspaceSiteValue | null = null;
function Probe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}
const mail = { id: 'object:mail', title: 'Spring mail', landmark: 'card' as const };
const row = (name: string) => within(screen.getByRole('toolbar', { name }));
const expectIconOnly = (button: HTMLElement) => {
    expect(button.querySelector('svg')).toBeTruthy();
    expect(button.title).toBeTruthy();
    expect(button.hasAttribute('data-shown')).toBe(false);
};

it('regression: Open beside the selected object is an icon with its name', () => {
    render(<AgentWorldSurface stage={<Probe />} places={[mail]} />);
    act(() => world!.pickPlace(mail.id));
    const open = row(copy.actionBar).getByRole('button', { name: copy.actOpen });
    expect(open.getAttribute('data-act')).toBe('open');
    expectIconOnly(open);
});

it('regression: play and speed are one row; the speed is its own words, and nothing to play stops both', () => {
    const onChange = vi.fn();
    const commits = [{ sha: 'abc1234', title: 'One', at: '2026-01-01', refs: [] }, { sha: 'def5678', title: 'Two', at: '2026-01-02', refs: [] }];
    const { rerender } = render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={onChange} />);
    const play = () => row(copy.playbackControls).getByRole('button', { name: copy.run });
    fireEvent.click(play());
    expect(onChange).not.toHaveBeenCalled();
    rerender(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={onChange} commits={commits} />);
    expectIconOnly(play());
    fireEvent.click(row(copy.playbackControls).getByRole('button', { name: '1×' }));
    const faster = row(copy.playbackControls).getByRole('button', { name: '2×' });
    expect(faster.hasAttribute('data-shown')).toBe(true);
    expect(faster.querySelector('svg')).toBeNull();
    fireEvent.click(play());
    expect(onChange).toHaveBeenCalledWith({ mode: 'commit', commit: 'abc1234' });
});

it('regression: while a recorded time replays, its own row and the play and speed row have different names', () => {
    const reading = { moments: [], totals: [], partial: false, loading: false, failed: false };
    render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} onScrub={vi.fn()} recorded={{ read: () => reading, retry: vi.fn() }} />);
    fireEvent.click(screen.getByRole('button', { name: copy.replaySource }));
    fireEvent.click(screen.getByRole('button', { name: copy.replayToday }));
    const names = within(screen.getByTestId('agent-world-timeline')).getAllByRole('toolbar').map((bar) => bar.getAttribute('aria-label'));
    expect(names).toEqual([copy.replayActions, copy.playbackControls]);
    expect(copy.replayActions).not.toBe(copy.playbackControls);
});

describe('regression: inside an object', () => {
    const enter = (tab?: string) => {
        render(<AgentWorldSurface stage={<Probe />} places={[mail]} interior={campaignSource()} onPlace={vi.fn()} />);
        act(() => world!.interior!.enter(mail.id));
        if (tab) fireEvent.click(within(screen.getByTestId('agent-world-inside')).getByRole('tab', { name: tab }));
    };

    it('regression: a part\'s Enter is an icon in the row of that part', () => {
        enter();
        expectIconOnly(row('Audience').getByRole('button', { name: 'Enter Audience' }));
    });

    it('regression: Play the flow is an icon, pressed while it plays', () => {
        enter(copy.insideFlow);
        const play = row(copy.insideFlow).getByRole('button', { name: copy.play });
        expectIconOnly(play);
        fireEvent.click(play);
        expect(row(copy.insideFlow).getByRole('button', { name: copy.stop }).getAttribute('aria-pressed')).toBe('true');
    });

    it('regression: a failed check\'s Fix and its part are icons that say which part they are about', () => {
        enter(copy.insideChecks);
        expectIconOnly(row(copy.insideChecks).getByRole('button', { name: copy.insideCheckAgain }));
        const actions = row('It has a subject').getAllByRole('button');
        expect(actions).toHaveLength(2);
        for (const button of actions) {
            expectIconOnly(button);
            expect(button.getAttribute('aria-label')).toContain('Subject');
        }
    });
});
