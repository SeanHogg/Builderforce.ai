// @vitest-environment jsdom
/** The Run panel says WHY an interrupted review never finished when the extension host died while it ran (AE-G077). */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../../labels';
import { finishedRun, summaryOf } from './runFixture';
import { createKit, r } from './runPanelKit';

const { machine, portOf, Harness, tab } = createKit({ fn: vi.fn as never, act, screen });

afterEach(cleanup);

const interrupted = (cause?: 'host-stopped') => finishedRun({ id: 'run-cut', outcome: 'interrupted', ...(cause ? { interruptedCause: cause } : {}) });

async function openDetail(run: ReturnType<typeof interrupted>) {
    const { port } = portOf({ list: vi.fn(async () => [summaryOf(run)]), get: vi.fn(async () => run) });
    render(<Harness port={port} review={machine({ status: 'idle' })} />);
    fireEvent.click(tab(r.tabRuns));
    fireEvent.click(within(await screen.findByTestId('kg-run-history')).getByRole('button'));
    return screen.findByTestId('kg-run-detail');
}

describe('an interrupted run in the Run panel', () => {
    it('regression: names the cause host-stopped on the run\'s detail', async () => {
        const detail = await openDetail(interrupted('host-stopped'));
        expect(within(detail).getByTestId('kg-run-host-stopped').textContent).toBe(L.surface.run.interruptedHostStopped);
        expect(detail.textContent).toContain(L.surface.run.outcomes.interrupted);
    });

    it('says nothing extra for an interrupted run whose cause the host does not know', async () => {
        const detail = await openDetail(interrupted());
        expect(within(detail).queryByTestId('kg-run-host-stopped')).toBeNull();
    });
});
