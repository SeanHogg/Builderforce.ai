import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { AITrainingPanel } from './AITrainingPanel';

describe('AITrainingPanel', () => {
  it('regression: the tab row has a name, and each tab is an icon that draws its text only when open', () => {
    renderWithHost(<AITrainingPanel projectId={7} workspaceEnabled={false} />);
    expect(screen.getByRole('tablist', { name: 'aiTraining.title' })).not.toBeNull();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.every((entry) => entry.querySelector('svg'))).toBe(true);
    expect(tabs.map((entry) => entry.hasAttribute('data-shown'))).toEqual([true, false, false]);
  });

  it('regression: the Python training import is the host slot — rendered when the host lends one', () => {
    const PythonTrainingImport = vi.fn(({ baseModelId }: { baseModelId: string }) => <div data-testid="python-import">{baseModelId}</div>);
    renderWithHost(<AITrainingPanel projectId={7} workspaceEnabled={false} />, makeTestHost({ slots: { PythonTrainingImport } }));
    expect(screen.getByTestId('python-import').textContent).toBe('evermind-browser-500k');
    expect(PythonTrainingImport.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ projectId: 7 }));
  });

  it('regression: a host without the slot renders no Python training import, and the panel still mounts', () => {
    renderWithHost(<AITrainingPanel projectId={7} workspaceEnabled={false} />);
    expect(screen.queryByTestId('python-import')).toBeNull();
    expect(screen.getByRole('heading').textContent).toBe('aiTraining.title');
  });

  it('loads the datasets and jobs through the host client when the workspace is enabled', async () => {
    const listDatasets = vi.fn().mockResolvedValue([]);
    const listTrainingJobs = vi.fn().mockResolvedValue([]);
    renderWithHost(<AITrainingPanel projectId={7} />, makeTestHost({ client: { listDatasets, listTrainingJobs } }));
    await vi.waitFor(() => expect(listTrainingJobs).toHaveBeenCalledWith(7));
    expect(listDatasets).toHaveBeenCalledWith(7);
  });
});
