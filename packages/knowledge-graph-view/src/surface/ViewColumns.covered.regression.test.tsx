// @vitest-environment jsdom
/** regression: what was typed in Simulate was gone once Selected, Reviews or Changes had been in front of it. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useContext } from 'react';
import { afterEach, expect, it } from 'vitest';
import { WorldGraphContext, type WorldGraph } from '../viewSpec/worldGraph';
import type { PaneModel } from './usePane';
import { ViewColumns } from './ViewColumns';

afterEach(cleanup);

/** Stands for the drawer: it draws what the World asks it for. */
function Answer() {
    const world = useContext(WorldGraphContext)!;
    return world.placeTab ? <input aria-label={world.placeTab} data-open={world.open} /> : <p>{world.tab}</p>;
}

const pane = { columns: 'single', pane: 'stage', stage: true, answer: null } as unknown as PaneModel;
const slot = () => document.body.appendChild(document.createElement('div'));

it.each(['selected', 'reviews', 'changes'] as const)('regression: Simulate is the same panel, with what was typed in it, while %s is in front and after', (tab) => {
    const placePanel = slot(), panel = slot();
    const view = (world: Partial<WorldGraph>) => {
        const value = { covered: null, placeTab: null, open: true, ...world } as WorldGraph;
        return <WorldGraphContext.Provider value={value}>
            <ViewColumns pane={pane} world={value} showAnswer={value.tab !== 'selected'} stage={null} answer={() => <Answer />} />
        </WorldGraphContext.Provider>;
    };
    const open = { tab: 'object', placeTab: 'simulate', panel: placePanel } as const;
    const { rerender } = render(view(open));
    const field = screen.getByLabelText<HTMLInputElement>('simulate');
    fireEvent.change(field, { target: { value: '200 a second' } });

    rerender(view({ tab, panel, covered: { tab: 'simulate', panel: placePanel } }));
    expect(screen.getByLabelText('simulate')).toBe(field);
    expect(field.dataset.open).toBe('false');
    // Selected has its own writer (the card); the other two are the answer's.
    expect(within(panel).queryByText(tab) !== null).toBe(tab !== 'selected');

    rerender(view(open));
    expect(screen.getByLabelText('simulate')).toBe(field);
    expect(field.value).toBe('200 a second');
    expect(panel.childElementCount).toBe(0);

    rerender(view({ tab, panel }));
    expect(screen.queryByLabelText('simulate')).toBeNull();
});
