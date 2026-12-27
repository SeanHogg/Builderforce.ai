import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { ModelStudio } from '../../ModelStudio';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { baseRepo, dataset, job, report, revision } from '../../testing/optimization.test-util';

const key = (name: string) => 'modelStudio.optimize.' + name;
const button = (name: string) => screen.getByRole('button', { name: key(name) }) as HTMLButtonElement;
const field = (name: string) => screen.getByLabelText(key(name));
const change = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const ready = async () => waitFor(() => expect(button('refresh').disabled).toBe(false));

async function plan() {
  await ready();
  change('repo', baseRepo);
  change('revision', 'main');
  expect(button('next').disabled).toBe(true);
  change('revision', revision);
  fireEvent.click(button('next'));
  change('dataset', dataset.id);
  fireEvent.click(button('next'));
}

describe('optimization project', () => {
  it('regression: a failed notebook download keeps the created job for retry', async () => {
    const createTrainingJob = vi.fn().mockResolvedValue({ ...job, status: 'pending' });
    const trainingNotebook = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Response.json({
      cells: ['bf-check-splits', 'bf-compare', 'bf-optimization-report'].map(id => ({ id, cell_type: 'code' })),
    }));
    const host = makeTestHost({ client: {
      listDatasets: async () => [dataset], listTrainingJobs: async () => [], createTrainingJob, trainingNotebook,
    } });
    const save = vi.spyOn(host.files, 'saveBlob');
    renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
    await plan();
    fireEvent.click(button('start'));
    await screen.findByText('offline');
    expect(createTrainingJob).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 7, datasetId: dataset.id, baseModel: baseRepo, baseRevision: revision,
      method: 'lora', format: 'lora-adapter', executor: 'notebook',
    }));
    fireEvent.click(button('again'));
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    expect(trainingNotebook).toHaveBeenCalledWith(job.id, [], { optimization: true });
    expect(createTrainingJob).toHaveBeenCalledOnce();
  });

  it('resumes a matching project run with measured results and no automatic promotion', async () => {
    const registerArtifact = vi.fn();
    const host = makeTestHost({ client: {
      listDatasets: async () => [dataset], listTrainingJobs: async () => [job, { ...job, id: 'wrong', project_id: 8 }],
      journeySpans: async () => [{ traceId: 'trace', kind: 'own_model.train', ts: '', durationMs: 5,
        error: null, attributes: { optimizationV1: JSON.stringify(report) } }],
      registerArtifact,
    } });
    renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
    await ready();
    expect(screen.queryByText(/wrong/)).toBeNull();
    change('resume', job.id);
    await screen.findByRole('table');
    expect(screen.getByText(key('review'))).toBeTruthy();
    expect(screen.getByText(key('trace'), { exact: false })).toBeTruthy();
    expect(registerArtifact).not.toHaveBeenCalled();
    fireEvent.click(button('repeat'));
    expect((field('revision') as HTMLInputElement).value).toBe(revision);
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('keeps Viewer access read-only', async () => {
    const host = makeTestHost({ role: 'viewer', client: {
      listDatasets: async () => [dataset], listTrainingJobs: async () => [],
    } });
    renderWithHost(<ModelStudio initialTab="optimize" projectId={7} />, host);
    await plan();
    expect(button('start').disabled).toBe(true);
  });
});
