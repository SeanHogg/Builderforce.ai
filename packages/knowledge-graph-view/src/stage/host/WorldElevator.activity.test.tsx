// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '../../labels';
import { WorldElevator, elevatorRows, type ElevatorActivity } from './WorldElevator';

const elevator = { buildingId: 'api', floors: [
    { layerId: 'domain', label: 'Domain', number: 2, selected: true, files: ['api/order.ts', 'api/cart.ts'] },
    { layerId: 'entry', label: 'Entry', number: 1, selected: false, files: ['api/index.ts'] },
] };
const activity: ElevatorActivity = {
    changes: new Map([['api/order.ts', { add: 12, del: 3 }], ['api/cart.ts', { add: 1, del: 0 }]]),
    agents: new Map([
        ['api/order.ts', [{ id: 'impl', label: 'Implement', tone: 'line1' as const }]],
        ['api/cart.ts', [{ id: 'impl', label: 'Implement', tone: 'line1' as const }, { id: 'rev', label: 'Review', tone: 'line2' as const }]],
    ]),
};
const props = { elevator, zoom: DEFAULT_KNOWLEDGE_GRAPH_LABELS.surface.zoom, onFloor: vi.fn(), narrow: false };

afterEach(() => { vi.unstubAllGlobals(); });

it('sums each floor\'s changes and lists each agent on it once', () => {
    const rows = elevatorRows(elevator, activity);
    expect(rows.map((row) => row.changes)).toEqual([16, 0]);
    expect(rows[0]!.agents.map((agent) => agent.id)).toEqual(['impl', 'rev']);
    expect(rows[1]!.agents).toEqual([]);
    expect(elevatorRows(elevator).map((row) => [row.changes, row.agents.length])).toEqual([[0, 0], [0, 0]]);
});

it('regression: the elevator shows each floor\'s ±changes and agent dots and keeps the floor\'s name', () => {
    const screen = render(<WorldElevator {...props} activity={activity} />);
    const domain = screen.getByRole('button', { name: 'Floor 2 · Domain' });
    expect(domain.querySelector('[data-floor-changes]')?.textContent).toBe('±16');
    expect([...domain.querySelectorAll('[data-floor-agents] i')].map((dot) => dot.getAttribute('title'))).toEqual(['Implement', 'Review']);
    const entry = screen.getByRole('button', { name: 'Floor 1 · Entry' });
    expect(entry.querySelector('[data-floor-changes]')).toBeNull();
    expect(entry.querySelectorAll('[data-floor-agents] i')).toHaveLength(0);
});

it('regression: the selected floor eases in, and switches at once under reduced motion', () => {
    const eased = render(<WorldElevator {...props} />);
    expect((eased.getByRole('button', { name: 'Floor 2 · Domain' }) as HTMLElement).style.transition).toContain('background-color');
    eased.unmount();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    const still = render(<WorldElevator {...props} />);
    expect((still.getByRole('button', { name: 'Floor 2 · Domain' }) as HTMLElement).style.transition).toBe('');
});
