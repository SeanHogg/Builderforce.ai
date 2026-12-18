// @vitest-environment jsdom
/**
 * A click on a place's object in the World OPENS it, straight into the ONE object panel: clicking the App shows the App itself
 * (its page frame, the host's kept-alive app laid over it), never a Selected pane that only names "App" beside an Open button.
 */
import { act, cleanup, render, screen } from '@testing-library/react';
import { useContext, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { ObjectViewModel } from './objectViewModel';

afterEach(cleanup);

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}

const app = { id: 'object:app-1', title: 'App', landmark: 'app' as const };

/** A host like the web Canvas: opening the App shows its object view, whose page frame the host fills (`bodySlot`). */
function Host({ onPlace }: { onPlace: (id: string) => void }) {
    const [view, setView] = useState<ObjectViewModel>();
    const open = (id: string) => {
        onPlace(id);
        setView({ title: 'App', running: false, runnable: true, onRun: () => {}, onPublish: () => {}, bodySlot: () => {}, onClose: () => setView(undefined) });
    };
    return <AgentWorldSurface stage={<PlacesProbe />} places={[app]} onPlace={open} {...(view && { objectView: view })} />;
}

describe('regression: a click on a world object opens it, with no intermediate Open step', () => {
    it('regression: clicking the App opens the App surface in the panel, with Run and Publish, and no "App [Open]" pane', () => {
        const onPlace = vi.fn();
        render(<Host onPlace={onPlace} />);
        act(() => world!.pickPlace(app.id));
        expect(onPlace).toHaveBeenCalledWith(app.id);
        // The App itself: the panel's page frame the host lays its running app over.
        expect(screen.getByTestId('agent-world-object-slot')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object-run')).toBeTruthy();
        expect(screen.getByTestId('agent-world-object-publish')).toBeTruthy();
        // No Selected pane naming it beside an Open chip.
        expect(screen.queryByTestId('agent-world-sub-object')).toBeNull();
        expect(document.querySelector('.aw-actbar__name [data-act="open"]')).toBeNull();
        expect(world!.openId).toBe(app.id);
    });

    it('regression: a second click on the open App brings its panel forward instead of opening it again', () => {
        const onPlace = vi.fn();
        render(<Host onPlace={onPlace} />);
        act(() => world!.pickPlace(app.id));
        act(() => world!.pickPlace(app.id));
        act(() => world!.openPlace(app.id));
        expect(onPlace).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('agent-world-object-slot')).toBeTruthy();
    });

    it('regression: after a place tab replaced the panel\'s object, a click on the world place opens it again', () => {
        const onPlace = vi.fn();
        render(<Host onPlace={onPlace} />);
        act(() => world!.pickPlace(app.id));
        act(() => world!.openPlace('tab:files'));
        act(() => world!.pickPlace(app.id));
        expect(onPlace.mock.calls.map(([id]) => id)).toEqual([app.id, 'tab:files', app.id]);
    });

    it('regression: a host that opens no places keeps the click as a selection (nothing to open it with)', () => {
        render(<AgentWorldSurface stage={<PlacesProbe />} places={[app]} />);
        act(() => world!.pickPlace(app.id));
        expect(screen.getByTestId('agent-world-sub-object')).toBeTruthy();
        expect(screen.queryByTestId('agent-world-object-slot')).toBeNull();
    });
});
