// @vitest-environment jsdom
import { useContext, useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AgentWorldSurface } from './AgentWorldSurface';
import { AGENT_WORLD_COPY_EN as copy } from './agentWorldCopy';
import { WorldGraphContext } from './worldGraph';

/*
 * regression: a World with nothing reviewed yet (every new board) draws the empty lot, which publishes a rig and no graph. On a
 * device without WebGL the surface asked only the graph, so the person saw an empty stage and no word on why.
 */

/** Publishes the rig alone, as a World with nothing reviewed does. */
function RigOnly({ noWebgl }: { noWebgl: boolean }) {
    const shell = useContext(WorldGraphContext);
    useEffect(() => { shell?.publishRig({ nav: vi.fn(), heading: 0, depth: 1, ...(noWebgl ? { noWebgl } : {}) }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

beforeEach(() => {
    const local = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, String(v)), removeItem: (k: string) => void local.delete(k), clear: () => local.clear() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('a World that cannot draw in 3D says so', () => {
    it('regression: before anything is reviewed', () => {
        render(<AgentWorldSurface stage={<RigOnly noWebgl />} />);
        const notice = screen.getByTestId('agent-world-nogl');
        expect(notice.textContent).toBe(copy.noWebgl);
        expect(notice.getAttribute('role')).toBe('status');
    });

    it('says nothing where the World draws', () => {
        render(<AgentWorldSurface stage={<RigOnly noWebgl={false} />} />);
        expect(screen.queryByTestId('agent-world-nogl')).toBeNull();
    });
});
