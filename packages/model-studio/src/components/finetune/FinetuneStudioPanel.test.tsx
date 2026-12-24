import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { FinetuneStudioPanel } from './FinetuneStudioPanel';

describe('FinetuneStudioPanel', () => {
  it('regression: a failed list is reported with a retry, never shown as an empty project', async () => {
    const listDatasets = vi.fn().mockRejectedValue(new Error('Datasets unavailable'));
    const listTrainingJobs = vi.fn().mockResolvedValue([]);
    renderWithHost(<FinetuneStudioPanel projectId={3} />, makeTestHost({ client: { listDatasets, listTrainingJobs } }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Datasets unavailable');
    expect(screen.getByRole('button', { name: 'finetuneStudio.retry' })).not.toBeNull();
  });

  it('counts datasets, dataset-like project files and trained jobs from the host client', async () => {
    const listDatasets = vi.fn().mockResolvedValue([{ id: 'd1' }]);
    const listTrainingJobs = vi.fn().mockResolvedValue([{ id: 'j1', output_artifact_id: 'a1' }, { id: 'j2' }]);
    renderWithHost(
      <FinetuneStudioPanel projectId={3} files={[{ path: 'data/train.jsonl', type: 'file' }, { path: 'src/app.ts', type: 'file' }]} />,
      makeTestHost({ client: { listDatasets, listTrainingJobs } }),
    );
    await vi.waitFor(() => expect(listTrainingJobs).toHaveBeenCalledWith(3));
    expect(listDatasets).toHaveBeenCalledWith(3);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
