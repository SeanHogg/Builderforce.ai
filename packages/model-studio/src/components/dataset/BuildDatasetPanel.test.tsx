import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { BuildDatasetPanel } from './BuildDatasetPanel';

const SOURCE_LABEL = 'modelStudio.build.sourceLabel';

function optionTexts(): string[] {
  const select = screen.getByRole('combobox', { name: SOURCE_LABEL }) as HTMLSelectElement;
  return [...select.options].map((o) => o.textContent ?? '');
}

describe('BuildDatasetPanel', () => {
  it('lists the API sources (minus the host-only canvas-import) and the host sources', async () => {
    const listDatasetSources = vi.fn().mockResolvedValue([{ id: 'knowledge-pack' }, { id: 'canvas-import' }, { id: 'generate' }]);
    const host = makeTestHost({
      client: { listDatasetSources },
      datasetSources: [{ id: 'teach', label: 'Teach recordings', loadRows: async () => [] }],
    });
    renderWithHost(<BuildDatasetPanel projectId={4} />, host);
    await vi.waitFor(() => expect(optionTexts()).toHaveLength(3));
    expect(optionTexts()).toEqual(['modelStudio.build.source.knowledge-pack', 'modelStudio.build.source.generate', 'Teach recordings']);
  });

  it('builds an API source with its method, held-out ratio and typed options', async () => {
    const listDatasetSources = vi.fn().mockResolvedValue([{ id: 'generate' }]);
    const buildDataset = vi.fn().mockResolvedValue({ id: 'ds-1', name: 'sql', traceId: 'trace-1', manifest: { rows: 10, trainRows: 9, evalRows: 1 } });
    const onBuilt = vi.fn();
    const onOpenJourney = vi.fn();
    renderWithHost(<BuildDatasetPanel projectId={4} onBuilt={onBuilt} onOpenJourney={onOpenJourney} />, makeTestHost({ client: { listDatasetSources, buildDataset } }));
    await vi.waitFor(() => expect(optionTexts()).toEqual(['modelStudio.build.source.generate']));

    fireEvent.change(screen.getByRole('textbox', { name: 'modelStudio.build.field.capabilityPrompt' }), { target: { value: 'Write SQL' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'modelStudio.build.nameLabel' }), { target: { value: ' sql ' } });
    fireEvent.click(screen.getByRole('button', { name: 'modelStudio.build.run' }));

    await vi.waitFor(() => expect(onBuilt).toHaveBeenCalled());
    expect(buildDataset).toHaveBeenCalledWith({ projectId: 4, source: 'generate', name: 'sql', method: 'lora', evalRatio: 0.1, options: { capabilityPrompt: 'Write SQL' } });
    fireEvent.click(screen.getByRole('button', { name: 'modelStudio.build.viewPipeline' }));
    expect(onOpenJourney).toHaveBeenCalledWith('trace-1');
  });

  it('builds a host source by sending its rows through canvas-import', async () => {
    const listDatasetSources = vi.fn().mockResolvedValue([]);
    const buildDataset = vi.fn().mockResolvedValue({ id: 'ds-2', name: 'Teach recordings', traceId: 'trace-2' });
    const loadRows = vi.fn().mockResolvedValue([{ instruction: 'Open the file', output: 'Opened' }]);
    const host = makeTestHost({ client: { listDatasetSources, buildDataset }, datasetSources: [{ id: 'teach', label: 'Teach recordings', loadRows }] });
    renderWithHost(<BuildDatasetPanel projectId="p1" />, host);
    await vi.waitFor(() => expect(optionTexts()).toEqual(['Teach recordings']));

    fireEvent.click(screen.getByRole('button', { name: 'modelStudio.build.run' }));
    await vi.waitFor(() => expect(buildDataset).toHaveBeenCalled());
    expect(loadRows).toHaveBeenCalled();
    expect(buildDataset).toHaveBeenCalledWith({
      projectId: 'p1',
      source: 'canvas-import',
      name: 'Teach recordings',
      method: 'lora',
      evalRatio: 0.1,
      options: { examples: [{ instruction: 'Open the file', input: '', output: 'Opened' }] },
    });
  });

  it('regression: reports a failed build instead of showing a result', async () => {
    const listDatasetSources = vi.fn().mockResolvedValue([{ id: 'run-traces' }]);
    const buildDataset = vi.fn().mockRejectedValue(new Error('No runs matched'));
    renderWithHost(<BuildDatasetPanel projectId={1} />, makeTestHost({ client: { listDatasetSources, buildDataset } }));
    // The loading placeholder is also a single option. Wait for the actual source.
    await vi.waitFor(() => expect(optionTexts()).toEqual(['modelStudio.build.source.run-traces']));
    fireEvent.click(screen.getByRole('button', { name: 'modelStudio.build.run' }));
    await vi.waitFor(() => expect(buildDataset).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('No runs matched'));
    expect(screen.queryByRole('status')).toBeNull();
  });
});

it.each([[3, 0], [0, 3]])('regression: warns about an unsplittable dataset (%i training, %i held out)', async (trainRows, evalRows) => {
  const listDatasetSources = vi.fn().mockResolvedValue([{ id: 'generate' }]);
  const buildDataset = vi.fn().mockResolvedValue({ id: 'single', name: 'one', manifest: { rows: 3, trainRows, evalRows, evalRatio: 0.1 } });
  renderWithHost(<BuildDatasetPanel projectId={4} />, makeTestHost({ client: { listDatasetSources, buildDataset } }));
  await vi.waitFor(() => expect(optionTexts()).toEqual(['modelStudio.build.source.generate']));
  fireEvent.change(screen.getByRole('textbox', { name: 'modelStudio.build.field.capabilityPrompt' }), { target: { value: 'Write SQL' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'modelStudio.build.nameLabel' }), { target: { value: 'one' } });
  fireEvent.click(screen.getByRole('button', { name: 'modelStudio.build.run' }));
  expect(await screen.findByText('modelStudio.build.incompleteSplit')).toBeTruthy();
});
