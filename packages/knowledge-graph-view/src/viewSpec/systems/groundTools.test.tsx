// @vitest-environment jsdom
/** Systems and the World map in the left panel, and the flight both ask for. */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN as copy } from '../agentWorldCopy';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldSessions } from '../sessions/worldSessions';
import type { WorldEditing } from '../worldEditing';
import type { RigChrome } from '../worldGraph';
import { townGround, townRows } from '../worldTowns';
import { SystemsPanel } from './SystemsPanel';
import { useFlight, type FlightPorts } from './useFlight';
import { useGroundTools, type GroundToolsInputs } from './useGroundTools';
import { WorldMapPanel } from './WorldMapPanel';

afterEach(cleanup);

const object = (id: string, title: string, x: number) => ({ id, title, object: { x, z: 0, width: 2, depth: 2 } }) as AgentWorldRow;
const PLACES = [object('a', 'Brief', 0), object('b', 'Draft', 10), object('c', 'Budget', 40)];
const editing = (over: Partial<WorldEditing> = {}) => ({ editable: true, selected: [], select: vi.fn(), edges: [{ id: 'e', from: 'a', to: 'b', label: '' }], ...over }) as unknown as WorldEditing;

describe('the Systems panel', () => {
    it('regression: lists each System with its objects, flies to all of it, and selects all of it', () => {
        const port = editing(), fly = vi.fn();
        render(<SystemsPanel copy={copy} places={PLACES} editing={port} fly={fly} />);
        const system = within(screen.getByRole('region', { name: 'Brief system' }));
        expect([...document.querySelectorAll('[data-system] [data-object-row]')].map((row) => row.textContent)).toEqual(['Brief', 'Draft']);
        expect(within(screen.getByRole('region', { name: copy.systemsIndependent })).getByRole('button', { name: 'Budget' })).toBeTruthy();
        fireEvent.click(system.getByTitle('Fly to Brief system'));
        expect(fly).toHaveBeenLastCalledWith({ x: 5, z: 0, width: 12, depth: 2 });
        fireEvent.click(system.getByRole('button', { name: 'Select all of Brief system' }));
        expect(port.select).toHaveBeenLastCalledWith(['a', 'b'], 'only');
    });

    it('an object\'s row selects it and flies to it, and says which are selected', () => {
        const port = editing({ selected: ['c'] }), fly = vi.fn();
        render(<SystemsPanel copy={copy} places={PLACES} editing={port} fly={fly} />);
        expect(screen.getByRole('button', { name: 'Budget' }).getAttribute('aria-pressed')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: 'Draft' }));
        expect(port.select).toHaveBeenLastCalledWith(['b'], 'only');
        expect(fly).toHaveBeenLastCalledWith({ x: 10, z: 0, width: 2, depth: 2 });
    });

    it('finds an object under the System it is in, and a System by its name with all of it', () => {
        render(<SystemsPanel copy={copy} places={PLACES} editing={editing()} fly={undefined} />);
        const rows = () => [...document.querySelectorAll('[data-object-row]')].map((row) => row.textContent);
        const find = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: copy.systemsFind }), { target: { value } });
        find('DRA');
        expect(rows()).toEqual(['Draft']);
        expect(screen.getByRole('region', { name: 'Brief system' })).toBeTruthy();
        find('brief sys');
        expect(rows()).toEqual(['Brief', 'Draft']);
        find('nothing like it');
        expect(screen.getByRole('status').textContent).toBe(copy.systemsNone);
    });

    it('regression: a System is renamed in the list, and the keyboard is back at the button afterwards', () => {
        const nameSystem = vi.fn();
        render(<SystemsPanel copy={copy} places={PLACES} editing={editing({ nameSystem })} fly={undefined} />);
        const rename = screen.getByRole('button', { name: 'Rename Brief system' });
        fireEvent.click(rename);
        const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: copy.systemNameField });
        expect(document.activeElement).toBe(field());
        expect(field().value).toBe('Brief system');
        fireEvent.change(field(), { target: { value: '  Orders ' } });
        fireEvent.submit(field());
        expect(nameSystem).toHaveBeenCalledExactlyOnceWith('a', 'Orders');
        expect(document.activeElement).toBe(rename);
        // Escape, and no name at all, change nothing.
        fireEvent.click(rename);
        expect(fireEvent.keyDown(field(), { key: 'Escape' })).toBe(false);
        fireEvent.click(rename);
        fireEvent.change(field(), { target: { value: ' ' } });
        fireEvent.submit(field());
        expect(screen.queryByRole('textbox')).toBeNull();
        expect(nameSystem).toHaveBeenCalledTimes(1);
    });

    it('regression: a name that is refused leaves the field open with what was typed, and can be saved again', () => {
        const nameSystem = vi.fn(() => true).mockReturnValueOnce(false);
        render(<SystemsPanel copy={copy} places={PLACES} editing={editing({ nameSystem })} fly={undefined} />);
        fireEvent.click(screen.getByRole('button', { name: 'Rename Brief system' }));
        const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: copy.systemNameField });
        fireEvent.change(field(), { target: { value: 'Orders' } });
        fireEvent.submit(field());
        expect(field().value).toBe('Orders');
        fireEvent.submit(field());
        expect(nameSystem.mock.calls).toEqual([['a', 'Orders'], ['a', 'Orders']]);
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('regression: a given name is shown and found, and without the right to edit there is no Rename', () => {
        const places = PLACES.map((row) => (row.id === 'b' ? { ...row, object: { ...row.object!, systemName: 'Orders' } } : row));
        render(<SystemsPanel copy={copy} places={places} editing={editing()} fly={undefined} />);
        fireEvent.change(screen.getByRole('searchbox', { name: copy.systemsFind }), { target: { value: 'orders' } });
        expect(within(screen.getByRole('region', { name: 'Orders' })).getByRole('button', { name: 'Draft' })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^Rename/ })).toBeNull();
    });

    it('says so while the ground is empty', () => {
        render(<SystemsPanel copy={copy} places={[]} editing={editing()} fly={undefined} />);
        expect(screen.getByText(copy.emptySystems)).toBeTruthy();
    });
});

describe('the World map', () => {
    const TOWN = townRows([{ id: 'run', name: 'Run', hue: 'areaRun', places: [] }] as unknown as Parameters<typeof townRows>[0]);
    const sessions = { entered: 's1', taken: [], list: [{ id: 's1', title: 'Shop', stand: { on: 'ground', auto: false, area: { x: 40, y: 20, w: 14, h: 10, hue: 200 } } }] } as unknown as WorldSessions;
    const places = [...TOWN, ...PLACES];
    const map = (over: Partial<Parameters<typeof WorldMapPanel>[0]> = {}) => <WorldMapPanel copy={copy} places={places} sessions={sessions} rest={{ x: 0, z: 0, width: 30 }} fly={undefined} {...over} />;

    it('regression: a press on a session, a town or an object flies there', () => {
        const fly = vi.fn();
        render(map({ fly }));
        const session = screen.getByRole('button', { name: 'Shop' });
        expect(session.getAttribute('aria-current')).toBe('true');
        fireEvent.click(session);
        expect(fly).toHaveBeenLastCalledWith({ x: 47, z: 25, width: 14, depth: 10 });
        fireEvent.click(screen.getByRole('button', { name: 'Run' }));
        expect(fly).toHaveBeenLastCalledWith(townGround('run', places));
        fireEvent.click(document.querySelector('[data-map-object="b"]')!);
        expect(fly).toHaveBeenLastCalledWith({ x: 10, z: 0, width: 2, depth: 2 });
    });

    it('regression: marks where the camera is, and keeps the last place it rested at while it moves', () => {
        const { rerender } = render(map());
        const here = () => screen.getByTestId('agent-world-map-here').style.left;
        const first = here();
        rerender(map({ rest: undefined }));
        expect(here()).toBe(first);
        rerender(map({ rest: { x: 20, z: 0, width: 30 } }));
        expect(parseFloat(here())).toBeGreaterThan(parseFloat(first));
    });

    it('only shows where no camera can fly, and says so while nothing stands', () => {
        render(map());
        expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Shop' }).disabled).toBe(true);
        cleanup();
        render(map({ places: [], sessions: undefined }));
        expect(screen.getByText(copy.emptyMap)).toBeTruthy();
    });
});

describe('useFlight', () => {
    const GROUND = { x: 1, z: 2, width: 3, depth: 4 };
    const mount = (over: Partial<FlightPorts> = {}) => {
        const focus = vi.fn(), ports: FlightPorts = { rig: { focus } as unknown as RigChrome, away: false, comeOut: vi.fn(), onFlight: vi.fn(), ...over };
        return { focus, ports, ...renderHook((next: FlightPorts) => useFlight(next), { initialProps: ports }) };
    };

    it('flies at once over the city', () => {
        const { focus, ports, result } = mount();
        act(() => result.current!(GROUND));
        expect(focus).toHaveBeenCalledExactlyOnceWith(GROUND);
        expect(ports.comeOut).not.toHaveBeenCalled();
        expect(ports.onFlight).toHaveBeenCalledTimes(1);
    });

    it('regression: from inside something it comes out first, and flies once when the city is back', () => {
        const { focus, ports, result, rerender } = mount({ away: true });
        act(() => result.current!(GROUND));
        expect(ports.comeOut).toHaveBeenCalledTimes(1);
        expect(focus).not.toHaveBeenCalled();
        rerender({ ...ports, away: false });
        rerender({ ...ports, away: true });
        rerender({ ...ports, away: false });
        expect(focus).toHaveBeenCalledExactlyOnceWith(GROUND);
    });

    it('offers no flight without a camera that can make one', () => {
        expect(mount({ rig: null }).result.current).toBeUndefined();
        expect(mount({ rig: { focus: vi.fn(), noWebgl: true } as unknown as RigChrome }).result.current).toBeUndefined();
        expect(mount({ rig: {} as RigChrome }).result.current).toBeUndefined();
    });
});

describe('useGroundTools', () => {
    const tools = (over: Partial<GroundToolsInputs>) => renderHook(() => useGroundTools({
        tab: 'systems', copy, places: PLACES, sessions: undefined, editing: editing(), rig: null, away: false, comeOut: vi.fn(), closePanel: vi.fn(), ...over,
    })).result.current;

    it('fills the tab that is on show and no other, and none where the ground cannot be worked on', () => {
        expect(Object.keys(tools({}))).toEqual(['systems']);
        expect(Object.keys(tools({ tab: 'map' }))).toEqual(['map']);
        expect(tools({ tab: 'agents' })).toEqual({});
        expect(tools({ editing: undefined })).toEqual({});
    });

    it('regression: over the whole World the map is there, and Systems says that it needs a session', () => {
        const sessions = { entered: null, list: [], taken: [] } as unknown as WorldSessions;
        const { map } = tools({ tab: 'map', editing: undefined, sessions });
        const { systems } = tools({ editing: undefined, sessions });
        expect(map).toBeTruthy();
        render(<>{systems}</>);
        expect(screen.getByText(copy.absentNoSession)).toBeTruthy();
    });

    it('regression: the search and a half-typed System name are still there after another tab was shown', () => {
        const nameSystem = vi.fn(), port = editing({ nameSystem });
        const Panel = ({ tab }: Pick<GroundToolsInputs, 'tab'>) => {
            const { systems, map } = useGroundTools({ tab, copy, places: PLACES, sessions: undefined, editing: port, rig: null, away: false, comeOut: vi.fn(), closePanel: vi.fn() });
            return <>{systems}{map}</>;
        };
        const { rerender } = render(<Panel tab="systems" />);
        const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: copy.systemsFind });
        const field = () => screen.getByRole<HTMLInputElement>('textbox', { name: copy.systemNameField });
        fireEvent.change(search(), { target: { value: 'brief' } });
        fireEvent.click(screen.getByRole('button', { name: 'Rename Brief system' }));
        fireEvent.change(field(), { target: { value: 'Ord' } });
        for (const tab of ['map', 'agents'] as const) {
            rerender(<Panel tab={tab} />);
            expect(screen.queryByRole('searchbox')).toBeNull();
            rerender(<Panel tab="systems" />);
            expect([search().value, field().value]).toEqual(['brief', 'Ord']);
        }
        fireEvent.submit(field());
        expect(nameSystem).toHaveBeenCalledExactlyOnceWith('a', 'Ord');
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename Brief system' }));
        // What was finished is not back either.
        rerender(<Panel tab="map" />);
        rerender(<Panel tab="systems" />);
        expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('regression: what was typed for one session is not there in another, whether Systems was on show meanwhile or not', () => {
        const port = editing();
        const Panel = ({ tab, entered }: Pick<GroundToolsInputs, 'tab'> & { entered: string }) => {
            const sessions = { entered, list: [], taken: [] } as unknown as WorldSessions;
            const { systems, map } = useGroundTools({ tab, copy, places: PLACES, sessions, editing: port, rig: null, away: false, comeOut: vi.fn(), closePanel: vi.fn() });
            return <>{systems}{map}</>;
        };
        const { rerender } = render(<Panel tab="systems" entered="s1" />);
        const search = () => screen.getByRole<HTMLInputElement>('searchbox', { name: copy.systemsFind });
        fireEvent.change(search(), { target: { value: 'brief' } });
        rerender(<Panel tab="systems" entered="s2" />);
        expect(search().value).toBe('');
        fireEvent.change(search(), { target: { value: 'budget' } });
        rerender(<Panel tab="map" entered="s2" />);
        rerender(<Panel tab="map" entered="s3" />);
        rerender(<Panel tab="systems" entered="s3" />);
        expect(search().value).toBe('');
    });
});
