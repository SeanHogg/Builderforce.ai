// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AgentPlate } from '../stage/agents/AgentLayer';
import { StageBus } from '../stage/anchor/stageBus';
import { SignsOverlay } from '../stage/world/signs/WorldSigns';
import { emptyLotScene } from '../stage/agents/emptyLotScene';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { SiteSign } from './SiteSign';
import { drawTimeline } from './timelineCanvas';
import { timelineModel } from './timelineLanes';
import { personAgent } from './worldActivity';
import { MODE_BUTTONS } from './worldMode';
import { WorldTimeline } from './WorldTimeline';

it('regression: a named site retains the real guidance behind a reversible disclosure', () => {
    const guidance = { title: 'Link a project', body: 'Review a folder.' };
    render(<SiteSign siteName="Session A" site={{ status: 'idle', guidance }} copy={copy} />);
    expect(screen.getByText('Session A').closest('[data-named]')).toBeTruthy();
    const button = screen.getByRole('button', { name: guidance.title });
    expect(button.getAttribute('aria-controls')).toBe(screen.getByText(guidance.body).id);
    for (const value of ['true', 'false']) {
        fireEvent.click(button);
        expect(button.getAttribute('aria-expanded')).toBe(value);
    }
});

it('regression: the Live selector pairs its dot with the source symbol even without playback', () => {
    render(<WorldTimeline copy={copy} value={{ mode: 'live' }} onChange={vi.fn()} />);
    expect(screen.getByTestId('agent-world-replay-source').querySelector('.aw-rdot + svg circle')).toBeTruthy();
    expect(screen.getByTestId('agent-world-play').hasAttribute('disabled')).toBe(true);
});

it('regression: empty history draws full-width guides without adding events', () => {
    const canvas = document.createElement('canvas');
    const fillRect = vi.fn();
    Object.defineProperty(canvas, 'getContext', { value: () => ({ setTransform: vi.fn(), clearRect: vi.fn(), fillRect }) });
    drawTimeline(canvas, timelineModel([], undefined), 1, () => false);
    expect(fillRect.mock.calls.filter(([x, , w, h]) => x === 0 && w === 300 && h === 1)).toHaveLength(5);
    expect(fillRect).toHaveBeenCalledTimes(7);
});

it('regression: the empty lot has four district approaches and a gate road without invented stations', () => {
    const { placement, model } = emptyLotScene();
    expect(model.stations.stations).toHaveLength(0);
    expect(placement.links.find(link => link.family === 'hall')?.width).toHaveLength(5);
});

it('regression: people use distinct self and peer plate colours independent of agent hashes', () => {
    const plate = (you: boolean) => <AgentPlate agent={personAgent({ id: 'person:1', title: 'Sam', you })} copy={copy} onSelect={vi.fn()} />;
    const view = render(plate(true));
    expect(view.container.querySelector('[data-person][data-you]')).toBeTruthy();
    view.rerender(plate(false));
    expect(view.container.querySelector('[data-person]:not([data-you])')).toBeTruthy();
});

it('regression: the walk figure and desk occupy a separate obstacle for place labels', () => {
    expect(MODE_BUTTONS.find(b => b.id === 'walk')?.circle).toEqual([13, 4, 2]);
    expect(MODE_BUTTONS.find(b => b.id === 'design')?.path).toContain('M9 9V6h6v3');
    const bus = new StageBus();
    const { container } = render(<div className="aw-stage">
        <div className="aw-modes" />
        <SignsOverlay bus={bus} places={[{ id: 'canvas:app', title: 'App', landmark: 'app' }]} copy={copy} agents={[]} />
    </div>);
    container.querySelector('.aw-modes')!.getBoundingClientRect = () => new DOMRect(40, 100, 108, 46);
    bus.frame({ width: 360, height: 432, key: 'phone', pxPerWorld: 1,
        project(_x, _y, _z, out) { out[0] = 85; out[1] = 120; return true; } });
    const app = container.querySelector<HTMLElement>('[data-place="kiosk:canvas:app"]')!;
    expect(app.hidden).toBe(false);
    expect(parseInt(app.style.top, 10)).toBeGreaterThan(146);
});

it('regression: loading progress rounds half percentages up while guidance retains its disclosure state', () => {
    const idle = <SiteSign siteName="Session" site={{ status: 'idle', guidance: { title: 'Link', body: 'Choose a folder' } }} copy={copy} />;
    const view = render(idle);
    fireEvent.click(view.getByRole('button', { name: 'Link' }));
    view.rerender(<SiteSign site={{ status: 'loading', filesDone: 29, filesTotal: 200 }} copy={copy} />);
    expect(view.container.querySelector<HTMLElement>('.aw-sign__bar i')?.style.width).toBe('15%');
    view.rerender(idle);
    expect(view.getByRole('button', { name: 'Link' }).getAttribute('aria-expanded')).toBe('true');
});

it('regression: a replayed commit keeps its short phone label and full accessible detail', () => {
    const commit = { sha: '1234567890', title: 'First change', at: '2026-01-01', refs: [] };
    const view = render(<WorldTimeline copy={copy} value={{ mode: 'commit', commit: commit.sha }} commits={[commit]} onChange={vi.fn()} />);
    const source = view.container.querySelector('[data-testid="agent-world-replay-source"]')!;
    expect(source.getAttribute('data-short')).toBe('1234567');
    expect(source.getAttribute('aria-label')).toContain('1234567 · First change');
});
