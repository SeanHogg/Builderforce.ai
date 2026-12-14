// @vitest-environment jsdom
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '../../labels';
import { buildStations } from '../../surface/stations';
import { useDrill } from '../../surface/transit/useDrill';
import { USE_CASE, withSymbols } from '../../surface/transit/testFixtures';
import { parseWorldLayerRef, worldLayerRef } from '../../surface/transit/worldFloor';
import { WorldElevator } from './WorldElevator';

it('regression: a floor is scoped to its building and rooms remain accessible when opening code and climbing out', () => {
    const graph = withSymbols();
    const world = buildStations(graph);
    const building = world.stations.find((station) => station.refs.includes(USE_CASE))!;
    const { result } = renderHook(() => useDrill(graph, world));
    act(() => result.current.enter(building.id));
    act(() => result.current.selectFloor!(building.id, 'application', 'Application'));
    expect(result.current.stack.at(-1)?.level).toBe('layer');
    const ref = result.current.stack.at(-1)!.ref;
    expect(parseWorldLayerRef(ref)).toEqual({ buildingId: building.id, layerId: 'application' });
    expect(worldLayerRef('api:server', 'a,b')).not.toBe(worldLayerRef('api', 'server:a,b'));
    const floor = result.current.view!;
    const rooms = floor.stations.stations.filter((s) => !floor.leaves.has(s.id));
    expect(rooms.some((room) => room.refs.includes(USE_CASE))).toBe(true);
    expect(rooms.every((room) => room.layer === 'application')).toBe(true);
    act(() => result.current.openFile!(USE_CASE));
    expect(result.current.stack.at(-1)?.ref).toBe(USE_CASE);
    act(() => result.current.out());
    expect(result.current.stack.at(-1)?.ref).toBe(ref);
    act(() => result.current.out());
    expect(result.current.stack.at(-1)?.ref).toBe(building.id);
});

it('regression: elevator buttons and the compact selector send the same floor decision', () => {
    const onFloor = vi.fn();
    const elevator = { buildingId: 'api', floors: [
        { layerId: 'application', label: 'Application', number: 1, selected: false },
        { layerId: 'domain', label: 'Domain', number: 2, selected: true },
    ] };
    const props = { elevator, zoom: DEFAULT_KNOWLEDGE_GRAPH_LABELS.surface.zoom, onFloor };
    const screen = render(<WorldElevator {...props} narrow={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Floor 1 · Application' }));
    expect(onFloor).toHaveBeenLastCalledWith('api', 'application', 'Application');
    screen.rerender(<WorldElevator {...props} narrow />);
    const select = screen.getByRole('combobox', { name: 'Elevator' });
    expect((select as HTMLSelectElement).value).toBe('domain');
    fireEvent.change(select, { target: { value: 'application' } });
    expect(onFloor).toHaveBeenLastCalledWith('api', 'application', 'Application');
});
