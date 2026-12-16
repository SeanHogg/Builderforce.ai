// @vitest-environment jsdom
/** The shell provides the world's site ports round the stage: the folded site state (construction) and the place actions. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSiteState } from '../stage/world/construction/constructionSite';
import { scanFraction, sceneryFor } from '../stage/world/construction/constructionModel';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { ObjectViewModel } from './agentWorldTypes';

function SiteProbe() {
    const site = useSiteState();
    return <output data-testid="probe">{`${scanFraction(site)}|${sceneryFor(site).courier}`}</output>;
}

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}

const shop = { id: 'object:shop', title: 'shop-site', landmark: 'site' as const };
const view = (over: Partial<ObjectViewModel> = {}): ObjectViewModel => ({ title: 'shop-site', running: false, body: null, onClose: () => {}, ...over });

describe('the world site wiring', () => {
    it('regression: the construction layer reads the shell\'s site state with its progress: the read front advances and the courier drives', () => {
        const stage = <SiteProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} site={{ status: 'loading', filesDone: 1, filesTotal: 4 }} />);
        expect(screen.getByTestId('probe').textContent).toBe('0.25|false');
        rerender(<AgentWorldSurface stage={stage} site={{ status: 'loading', filesDone: 3, filesTotal: 4 }} />);
        expect(screen.getByTestId('probe').textContent).toBe('0.75|false');
        rerender(<AgentWorldSurface stage={stage} site={{ status: 'loading', filesDone: 4, filesTotal: 4 }} />);
        expect(screen.getByTestId('probe').textContent).toBe('1|true');
    });

    it('regression: Run on a place that is not open opens it, then runs the object panel\'s own Play once the host shows it', () => {
        const onPlace = vi.fn(), onRun = vi.fn(), onPublish = vi.fn();
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} places={[shop]} onPlace={onPlace} />);
        expect(world!.openId).toBeUndefined();
        act(() => world!.placeAction!('object:shop', 'run'));
        expect(onPlace).toHaveBeenCalledWith('object:shop');
        expect(onRun).not.toHaveBeenCalled();
        rerender(<AgentWorldSurface stage={stage} places={[shop]} onPlace={onPlace} objectView={view({ onRun, onPublish })} />);
        expect(onRun).toHaveBeenCalledTimes(1);
        expect(world!.openId).toBe('object:shop');
        // On the open object an action runs at once.
        act(() => world!.placeAction!('object:shop', 'publish'));
        expect(onPublish).toHaveBeenCalledTimes(1);
        expect(onPlace).toHaveBeenCalledTimes(1);
        // The open object's run state is the place's.
        rerender(<AgentWorldSurface stage={stage} places={[shop]} onPlace={onPlace} objectView={view({ running: true })} />);
        expect(world!.run).toEqual({ 'object:shop': 'running' });
        // Closed: nothing is open.
        rerender(<AgentWorldSurface stage={stage} places={[shop]} onPlace={onPlace} />);
        expect(world!.openId).toBeUndefined();
    });

    it('regression: a host that opens no places gives the world no Run or Publish of its own', () => {
        render(<AgentWorldSurface stage={<PlacesProbe />} places={[shop]} />);
        expect(world!.placeAction).toBeUndefined();
    });

    it('regression: "Open in the panel" brings the open object\'s panel forward', () => {
        render(<AgentWorldSurface stage={<PlacesProbe />} places={[shop]} onPlace={vi.fn()} objectView={view()} initiallyOpen={false} />);
        // The object view opens the drawer on its own; close it, then bring it back.
        fireEvent.keyDown(window, { key: '[' });
        act(() => world!.focusPanel!());
        expect(screen.getByTestId('agent-world-surface').hasAttribute('data-open')).toBe(true);
    });
});
