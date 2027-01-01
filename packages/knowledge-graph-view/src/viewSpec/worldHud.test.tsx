// @vitest-environment jsdom
/** WP-G: the HUD and the control column match the mockup (fidelity inventory §8, §13). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useContext, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations, cssRules } from '../testCss';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { afterStageEscape, escapeStep, type WorldKeySteps } from './useWorldKeys';
import { WorldGraphContext, type RigChrome } from './worldGraph';
import { TRACK_STEPS, WorldNavRail, zoomLevelOf, zoomTrackSteps } from './WorldNavRail';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, 'worldHud.css'), 'utf8');
const shellCss = readFileSync(join(here, 'agentWorldSurface.css'), 'utf8');
const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\n|\\})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
};

beforeEach(() => {
    // jsdom has no PointerEvent: React's onPointerDown still fires on a MouseEvent named pointerdown, with its clientY.
    if (!('PointerEvent' in window)) vi.stubGlobal('PointerEvent', MouseEvent);
});
afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const rigOf = (extra: Partial<RigChrome> = {}): RigChrome => ({ nav: vi.fn(), heading: 0, depth: 1, ...extra });
const navCalls = (rig: RigChrome) => (rig.nav as ReturnType<typeof vi.fn>).mock.calls.map(c => c[0]);
const rail = () => screen.getByTestId('agent-world-zoomrail');
const navButton = (action: string) => rail().querySelector<HTMLButtonElement>(`[data-nav="${action}"]`)!;

describe('zoom track helpers', () => {
    it('steps from the level to the target across the track, in for down and out for up', () => {
        expect(zoomTrackSteps(1, 0)).toBe(TRACK_STEPS);
        expect(zoomTrackSteps(0, 1)).toBe(-TRACK_STEPS);
        expect(zoomTrackSteps(0.5, 0.5)).toBe(0);
        expect(zoomTrackSteps(2, -1)).toBe(TRACK_STEPS);
    });

    it('reads the published zoom first, then the depth, and nothing before the rig', () => {
        expect(zoomLevelOf(null)).toBeUndefined();
        expect(zoomLevelOf(rigOf({ depth: 0.4 }))).toBe(0.4);
        expect(zoomLevelOf(rigOf({ depth: 0.4, zoom: 0.9 }))).toBe(0.9);
        expect(zoomLevelOf(rigOf({ zoom: 3 }))).toBe(1);
    });
});

describe('control column', () => {
    it('regression: renders before the stage publishes, its camera controls disabled and its knob pending', () => {
        render(<AgentWorldSurface stage={<div />} />);
        expect(rail().hasAttribute('data-pending')).toBe(true);
        expect(rail().getAttribute('aria-busy')).toBe('true');
        for (const action of ['north', 'out', 'in', 'reset', 'flat', 'help']) expect(navButton(action).getAttribute('aria-disabled')).toBe('true');
        const track = screen.getByTestId('agent-world-zoomtrack');
        expect(track.getAttribute('aria-disabled')).toBe('true');
        expect(track.getAttribute('aria-valuetext')).toBe(copy.navPending);
    });

    it('regression: drives the empty lot when there is no stage, the lot keeping no Flat control of its own (ONE control column)', async () => {
        render(<AgentWorldSurface />);
        expect(await screen.findByTestId('agent-world-zoomrail')).toBeTruthy();
        // The rail's Flat button exists and the lot's rig wakes it (a bare `.every` over no buttons proved nothing).
        await waitFor(() => expect(navButton('flat')).not.toBeNull());
        await waitFor(() => expect(navButton('flat').hasAttribute('aria-disabled')).toBe(false));
        expect(document.querySelectorAll('[data-nav="flat"]')).toHaveLength(1);
    });

    it('regression: the knob shows the zoom and is a labelled slider', () => {
        render(<WorldNavRail copy={copy} rig={rigOf({ depth: 1, zoom: 0.25 })} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        const track = screen.getByRole('slider', { name: copy.navTrack });
        expect(track.getAttribute('aria-valuenow')).toBe('25');
        expect(track.getAttribute('aria-valuetext')).toBe('Zoom 25%');
        expect((track.firstElementChild as HTMLElement).style.top).toBe('25%');
        expect(rail().hasAttribute('data-pending')).toBe(false);
    });

    it('regression: a press on the track zooms the rig toward that point through its nav steps', () => {
        const rig = rigOf({ zoom: 0.25 });
        render(<WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        const track = screen.getByTestId('agent-world-zoomtrack');
        vi.spyOn(track, 'getBoundingClientRect').mockReturnValue({ top: 100, height: 120, left: 0, right: 6, bottom: 220, width: 6, x: 0, y: 100, toJSON: () => ({}) } as DOMRect);
        fireEvent.pointerDown(track, { clientY: 220 });
        expect(navCalls(rig)).toEqual(Array(6).fill('in'));
        (rig.nav as ReturnType<typeof vi.fn>).mockClear();
        fireEvent.pointerDown(track, { clientY: 100 });
        expect(navCalls(rig)).toEqual(Array(2).fill('out'));
    });

    it('regression: the track answers the arrow keys, Home and End', () => {
        const rig = rigOf({ zoom: 0.5 });
        render(<WorldNavRail copy={copy} rig={rig} flat={false} onFlat={vi.fn()} onHelp={vi.fn()} />);
        const track = screen.getByTestId('agent-world-zoomtrack');
        fireEvent.keyDown(track, { key: 'ArrowDown' });
        fireEvent.keyDown(track, { key: 'ArrowUp' });
        fireEvent.keyDown(track, { key: 'End' });
        expect(navCalls(rig)).toEqual(['in', 'out', 'in', 'in', 'in', 'in']);
    });

    it('regression: a press on the track before the rig publishes does nothing', () => {
        render(<WorldNavRail copy={copy} rig={null} flat={undefined} onFlat={undefined} onHelp={undefined} />);
        expect(() => fireEvent.pointerDown(screen.getByTestId('agent-world-zoomtrack'), { clientY: 10 })).not.toThrow();
    });

    it('regression: is pinned top-right, not vertically centred, and sized from the control token', () => {
        const column = rule('.aw-zoomrail');
        expect(column).toMatch(/top:12px/);
        expect(column).toMatch(/right:12px/);
        expect(column).not.toMatch(/translateY/);
        expect(column).toMatch(/var\(--bf-ctl-size/);
        expect(rule('.aw-zoomrail__track')).toMatch(/height:120px/);
    });
});

describe('what needs you', () => {
    const header = readFileSync(join(here, 'worldHeader.css'), 'utf8');

    it('regression: is a still button whose count wears the one needs-you colour', () => {
        const count = baseDeclarations(header, '.aw-needs__count');
        expect(count).toContain('background:var(--needs-you,var(--bf-danger))');
        expect(count).toContain('color:var(--on-needs-you,var(--bf-surface))');
        expect(baseDeclarations(header, '.aw-header__framed')).toContain('border-color:var(--bf-border)');
        expect(cssRules(header).filter(({ selectors, body }) => selectors.some((s) => s.includes('aw-needs')) && body.includes('animation'))).toEqual([]);
        expect(css).not.toContain('aw-needs');
    });

    it('regression: says its count and its words, and the whole sentence is its name', () => {
        render(<AgentWorldSurface asks={[{ id: 'a', title: 'A' }]} />);
        const button = screen.getByRole('button', { name: '1 need you' });
        expect(button).toBe(screen.getByTestId('agent-world-needs'));
        expect(button.textContent).toBe('1Needs you');
    });

    it('regression: colours come from tokens only', () => {
        expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
        expect(css).not.toMatch(/rgba?\(/);
    });
});

describe('keys', () => {
    it('regression: ] shows Selected', () => {
        render(<AgentWorldSurface initialTab="chats" />);
        fireEvent.keyDown(window, { key: ']' });
        expect(screen.getByTestId('agent-world-tab-selected').getAttribute('aria-selected')).toBe('true');
    });

    it('regression: Esc with focus inside the panel closes it; elsewhere it does not', () => {
        render(<AgentWorldSurface initialTab="chats" />);
        const surface = screen.getByTestId('agent-world-surface');
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(surface.getAttribute('data-open')).toBe('true');
        screen.getByTestId('agent-world-tab-agents').focus();
        fireEvent.keyDown(window, { key: 'Escape' });
        expect(surface.getAttribute('data-open')).toBeNull();
    });

    it('regression: the Esc chain runs full view, coach, panel, Walk (before the stage), then focus (after it), one step per key', () => {
        const drawer = document.createElement('div');
        const inside = document.createElement('button');
        drawer.appendChild(inside);
        const calls: string[] = [];
        const steps = (over: Partial<WorldKeySteps>): WorldKeySteps => ({
            find: selector => (selector.includes('agent-world-drawer') ? drawer : null),
            coachOpen: false, closeCoach: () => calls.push('coach'), fullView: false, closeFull: () => calls.push('full'),
            drawerOpen: false, closeDrawer: () => calls.push('panel'), walking: () => false, stopWalking: () => calls.push('walk'),
            focus: null, toggleDrawer: () => calls.push('toggle'), showSelected: () => calls.push('selected'), ...over,
        });
        expect(escapeStep(steps({ coachOpen: true, fullView: true }), inside)).toBe(true);
        expect(escapeStep(steps({ coachOpen: true, drawerOpen: true }), inside)).toBe(true);
        expect(escapeStep(steps({ drawerOpen: true, walking: () => true }), inside)).toBe(true);
        expect(escapeStep(steps({ drawerOpen: true, walking: () => true }), document.body)).toBe(true);
        expect(afterStageEscape(steps({ focus: { clear: () => calls.push('focus') } }))).toBe(true);
        expect(escapeStep(steps({}), inside)).toBe(false);
        expect(escapeStep(steps({ coachOpen: true, find: () => drawer }), inside)).toBe(false);
        expect(calls).toEqual(['full', 'coach', 'panel', 'walk', 'focus']);
    });
});

describe('site sign mount (WP-F)', () => {
    function AnchorStage({ show }: { show: boolean }) {
        const shell = useContext(WorldGraphContext);
        const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
        useEffect(() => { shell?.publishSiteSign(show ? anchor : null); }, [shell, anchor, show]);
        return <div ref={setAnchor} className="aw-sign-anchor" data-testid="sign-anchor" />;
    }

    it('regression: the one site sign moves into the anchor the stage publishes, and back when it is withdrawn', () => {
        const view = render(<AgentWorldSurface site={{ status: 'idle' }} stage={<AnchorStage show />} />);
        expect(screen.getAllByTestId('agent-world-site-sign')).toHaveLength(1);
        expect(screen.getByTestId('sign-anchor').contains(screen.getByTestId('agent-world-site-sign'))).toBe(true);
        view.rerender(<AgentWorldSurface site={{ status: 'idle' }} stage={<AnchorStage show={false} />} />);
        expect(screen.getAllByTestId('agent-world-site-sign')).toHaveLength(1);
        expect(screen.getByTestId('sign-anchor').contains(screen.getByTestId('agent-world-site-sign'))).toBe(false);
    });

    it('regression: the anchored sign flows inside its anchor', () => {
        expect(rule('.aw-sign-anchor > .aw-sign')).toMatch(/position:static/);
    });
});

describe('agent colours', () => {
    it('regression: each shell agent slot reads its world palette token, with no hex of its own', () => {
        const slots = /\.aw-shell \{ (--aw-agent-0[^}]*)\}/.exec(shellCss)?.[1] ?? '';
        for (let n = 0; n < 7; n += 1) expect(slots).toContain(`--aw-agent-${n}:var(--stage-agent-${n + 1});`);
        expect(slots).not.toMatch(/#[0-9a-f]{3,8}/i);
    });
});
