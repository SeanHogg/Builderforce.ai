// @vitest-environment jsdom
/**
 * AE-G105: a lot's or kiosk's Run / Publish reaches a host whose open object publishes its handlers a moment after its panel
 * shows (the web Canvas: the app contributes its Play once it mounts), and the room design reaches the stage with its writer.
 */
import { act, render } from '@testing-library/react';
import { useContext } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { WorkspaceSiteContext, type WorkspaceSiteValue } from '../stage/world/hq/siteContext';
import { AgentWorldSurface } from './AgentWorldSurface';
import type { ObjectViewModel } from './objectViewModel';

let world: WorkspaceSiteValue | null = null;
function PlacesProbe() {
    world = useContext(WorkspaceSiteContext);
    return null;
}

const app = { id: 'canvas:app', title: 'App', landmark: 'app' as const };
const view = (over: Partial<ObjectViewModel> = {}): ObjectViewModel => ({ title: 'App', running: false, runnable: true, onClose: () => {}, ...over });

describe('regression: the world\'s Run waits for the host\'s handler', () => {
    it('regression: Run asked of a closed app runs once the open app publishes its Play, not before and not twice', () => {
        const onPlace = vi.fn(), onRun = vi.fn();
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} places={[app]} onPlace={onPlace} />);
        act(() => world!.placeAction!('canvas:app', 'run'));
        expect(onPlace).toHaveBeenCalledWith('canvas:app');
        // The panel shows before the app has contributed its Play: the ask waits.
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={onPlace} objectView={view()} />);
        expect(onRun).not.toHaveBeenCalled();
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={onPlace} objectView={view({ onRun })} />);
        expect(onRun).toHaveBeenCalledTimes(1);
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={onPlace} objectView={view({ onRun: vi.fn() })} />);
        expect(onRun).toHaveBeenCalledTimes(1);
    });

    it('regression: an app that starts itself on open answers the ask, so a later stop does not re-run it', () => {
        const onRun = vi.fn();
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} />);
        act(() => world!.placeAction!('canvas:app', 'run'));
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ starting: true, onStop: vi.fn() })} />);
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ onRun })} />);
        expect(onRun).not.toHaveBeenCalled();
    });

    it('regression: closing the object drops an ask still waiting on it', () => {
        const onRun = vi.fn();
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} />);
        act(() => world!.placeAction!('canvas:app', 'run'));
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view()} />);
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} />);
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ onRun })} />);
        expect(onRun).not.toHaveBeenCalled();
    });
});

describe('regression: the room design reaches the stage with its writer', () => {
    it('regression: the host\'s room is the site\'s room; with no room the stage gets none (the stand-up room, read-only)', () => {
        const room = { design: defaultCanvasRoomDesign(), onChange: vi.fn() };
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} room={room} />);
        expect(world!.room).toBe(room);
        rerender(<AgentWorldSurface stage={stage} />);
        expect(world!.room).toBeUndefined();
    });

    it('regression: Run pressed on the open app before it contributed its Play runs once the Play arrives; Run of a running app does not queue', () => {
        const onRun = vi.fn(), later = vi.fn(), onPublish = vi.fn();
        const stage = <PlacesProbe />;
        const { rerender } = render(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} />);
        // Open the app through the world (its Publish), so it is the open object.
        act(() => world!.placeAction!('canvas:app', 'publish'));
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ onPublish })} />);
        expect(onPublish).toHaveBeenCalledTimes(1);
        expect(world!.openId).toBe('canvas:app');
        // It is open, but its Play is not contributed yet: the Run waits for it instead of being dropped.
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view()} />);
        act(() => world!.placeAction!('canvas:app', 'run'));
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ onRun })} />);
        expect(onRun).toHaveBeenCalledTimes(1);
        // Run of an app already running is answered: a later stop does not re-run it.
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ running: true, onStop: vi.fn() })} />);
        act(() => world!.placeAction!('canvas:app', 'run'));
        rerender(<AgentWorldSurface stage={stage} places={[app]} onPlace={vi.fn()} objectView={view({ onRun: later })} />);
        expect(later).not.toHaveBeenCalled();
    });
});
