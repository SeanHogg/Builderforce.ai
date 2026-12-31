// @vitest-environment jsdom
/** regression: the first-visit coach opened UNDER the web shell's slide-out panel, took the focus and could not be clicked. */
import { fireEvent, render, screen } from '@testing-library/react';
import { useContext, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { SHELL_KEYS } from './shellStorage';
import { WorldGraphContext, type RigChrome } from './worldGraph';

const local = new Map<string, string>();
beforeEach(() => {
    sessionStorage.clear();
    local.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v), removeItem: (k: string) => void local.delete(k), clear: () => local.clear() });
});
afterEach(() => { sessionStorage.clear(); vi.unstubAllGlobals(); });

const RIG: RigChrome = { nav: vi.fn(), heading: 0, depth: 1 };
/** A stage that draws: it publishes its rig once, like the real one. */
function DrawnStage() {
    const publishRig = useContext(WorldGraphContext)?.publishRig;
    useEffect(() => { publishRig?.(RIG); }, [publishRig]);
    return <div />;
}
const world = (covered?: boolean) => <AgentWorldSurface stage={<DrawnStage />} {...(covered !== undefined && { covered })} />;
const coach = () => screen.queryByTestId('agent-world-coach');

describe('regression: the first-visit coach waits for an uncovered World', () => {
    it('regression: it stays shut and unseen under a panel, leaves the focus alone, and opens once the panel is gone', () => {
        const { rerender } = render(world(true));
        expect(coach()).toBeNull();
        expect(document.activeElement).toBe(document.body);
        expect(local.has(SHELL_KEYS.coachSeen)).toBe(false);
        rerender(world(false));
        expect(coach()).toBeTruthy();
    });

    it('regression: a panel opened over the open coach puts it away without marking it seen', () => {
        const { rerender } = render(world(false));
        expect(coach()).toBeTruthy();
        rerender(world(true));
        expect(coach()).toBeNull();
        expect(local.has(SHELL_KEYS.coachSeen)).toBe(false);
        rerender(world(false));
        expect(coach()).toBeTruthy();
    });

    it('regression: a coach already seen does not come back when a panel closes, and ? still opens it', () => {
        const { rerender } = render(world(false));
        fireEvent.click(screen.getByText(copy.coachSkip));
        rerender(world(true));
        rerender(world(false));
        expect(coach()).toBeNull();
        fireEvent.click(screen.getByTestId('agent-world-zoomrail').querySelector('[data-nav="help"]')!);
        expect(coach()).toBeTruthy();
    });

    it('regression: a host that never says it is covered (the editor) opens the coach as before', () => {
        render(world());
        expect(coach()).toBeTruthy();
    });
});
