/**
 * Every Developer-only server action the Studio offers reads the ONE role gate
 * (`useStudioRoleGate('developer')`): a viewer sees it disabled with the role sentence, never
 * hidden, and nothing reaches the server; an unknown role leaves it enabled.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, within } from '@testing-library/react';
import type { ModelArtifactView } from '../client';
import type { TrainingJob } from '../types';
import { makeTestHost, renderWithHost } from '../testing/testHost.test-util';
import { MyModelsList } from './models/MyModelsList';
import { BuildDatasetPanel } from './dataset/BuildDatasetPanel';
import { JobsTab } from './training/TrainingListsTabs';
import { PublishModelSection } from './training/PublishModelSection';
import { TrainingRunControls } from './training/TrainingRunControls';

const ROLE_HINT = 'common.requiresDeveloperRole';

function artifact(): ModelArtifactView {
  return {
    id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: 'Qwen/Qwen2.5-0.5B', adapterOf: null,
    license: 'apache-2.0', sourceJobId: 'job-1', sourceDatasetId: 'ds-1', traceId: 'trace-1', createdAt: '2026-12-01T10:00:00Z',
    manifest: { id: 'art-1', tenantId: 1, format: 'gguf', architecture: 'qwen2', license: 'apache-2.0', provenance: {}, files: [] } as unknown as ModelArtifactView['manifest'],
  };
}

const row = () => document.querySelector('[data-artifact="art-1"]') as HTMLElement;

describe('My Models Register role gate', () => {
  it('regression: a viewer sees Register and its slug input disabled with the role hint, and nothing is registered', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    const registerArtifact = vi.fn();
    renderWithHost(<MyModelsList />, makeTestHost({ role: 'viewer', client: { listArtifacts, registerArtifact } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    const input = within(row()).getByRole('textbox', { name: 'modelStudio.models.slugLabel' }) as HTMLInputElement;
    const register = within(row()).getByRole('button', { name: 'modelStudio.models.action.register' }) as HTMLButtonElement;
    expect(input.disabled).toBe(true);
    expect(input.title).toBe(ROLE_HINT);
    expect(register.disabled).toBe(true);
    expect(register.title).toBe(ROLE_HINT);
    fireEvent.submit(register.closest('form')!);
    expect(registerArtifact).not.toHaveBeenCalled();
  });

  it('regression: a viewer sees the job notebook disabled with the role hint', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    renderWithHost(<MyModelsList />, makeTestHost({ role: 'viewer', client: { listArtifacts } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    const notebook = within(row()).getByRole('button', { name: 'modelStudio.models.action.notebook' }) as HTMLButtonElement;
    expect(notebook.disabled).toBe(true);
    expect(notebook.title).toBe(ROLE_HINT);
  });

  it('regression: an unknown role leaves Register enabled once a slug is typed', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([artifact()]);
    renderWithHost(<MyModelsList />, makeTestHost({ client: { listArtifacts } }));
    await vi.waitFor(() => expect(row()).not.toBeNull());
    fireEvent.change(within(row()).getByRole('textbox', { name: 'modelStudio.models.slugLabel' }), { target: { value: 'bot' } });
    expect((within(row()).getByRole('button', { name: 'modelStudio.models.action.register' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('the other Studio screens', () => {
  it('regression: a viewer sees a completed job\'s Evaluate disabled with the role hint', () => {
    const job = { id: 'job-1', status: 'completed', base_model: 'm', current_epoch: 1, epochs: 1, lora_rank: 8, learning_rate: 0.001, batch_size: 4 } as unknown as TrainingJob;
    const onEvaluate = vi.fn();
    renderWithHost(<JobsTab jobs={[job]} onEvaluate={onEvaluate} />, makeTestHost({ role: 'viewer' }));
    const evaluate = screen.getByRole('button', { name: 'aiTraining.evaluate' }) as HTMLButtonElement;
    expect(evaluate.disabled).toBe(true);
    expect(evaluate.title).toBe(ROLE_HINT);
    fireEvent.click(evaluate);
    expect(onEvaluate).not.toHaveBeenCalled();
  });

  it('regression: a viewer sees Build dataset disabled with the role hint', async () => {
    const listDatasetSources = vi.fn().mockResolvedValue([{ id: 'generate' }]);
    renderWithHost(<BuildDatasetPanel projectId={4} />, makeTestHost({ role: 'viewer', client: { listDatasetSources } }));
    await vi.waitFor(() => expect(listDatasetSources).toHaveBeenCalled());
    const build = screen.getByRole('button', { name: 'modelStudio.build.run' }) as HTMLButtonElement;
    expect(build.disabled).toBe(true);
    expect(build.title).toBe(ROLE_HINT);
  });

  it('regression: a viewer sees Publish disabled with the role hint', () => {
    const trained = { rung: 'lora', evermindPackage: new ArrayBuffer(8), trainableParams: 10, tokenizer: { vocab: {}, merges: [] } } as never;
    renderWithHost(
      <PublishModelSection artifact={trained} defaultName="bot" datasetId="ds-1" baseModel="m" appendLog={vi.fn()} />,
      makeTestHost({ role: 'viewer' }),
    );
    const publish = screen.getByRole('button', { name: 'aiTraining.publishCallableModel' }) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    expect(publish.title).toBe(ROLE_HINT);
  });

  const controls = (over: { createsJob: boolean; notebook?: boolean }) => (
    <TrainingRunControls
      mode="behavior" isTraining={false} blocked={false} notebook={over.notebook ?? false} notebookNeedsWorkspace={false}
      createsJob={over.createsJob} status={null} onRun={vi.fn()} onStop={vi.fn()} onExportNotebook={vi.fn(async () => undefined)}
    />
  );

  it('regression: a viewer cannot start a run that creates a workspace job, but may run on local data', () => {
    const { unmount } = renderWithHost(controls({ createsJob: true }), makeTestHost({ role: 'viewer' }));
    const run = screen.getByRole('button', { name: 'aiTraining.startTraining' }) as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect(run.title).toBe(ROLE_HINT);
    unmount();
    renderWithHost(controls({ createsJob: false }), makeTestHost({ role: 'viewer' }));
    expect((screen.getByRole('button', { name: 'aiTraining.startTraining' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('regression: a viewer sees the notebook export disabled with the role hint; a developer does not', () => {
    const { unmount } = renderWithHost(controls({ createsJob: true, notebook: true }), makeTestHost({ role: 'viewer' }));
    const download = screen.getByRole('button', { name: 'aiTraining.notebookDownload' }) as HTMLButtonElement;
    expect(download.disabled).toBe(true);
    expect(download.title).toBe(ROLE_HINT);
    unmount();
    renderWithHost(controls({ createsJob: true, notebook: true }), makeTestHost({ role: 'developer' }));
    expect((screen.getByRole('button', { name: 'aiTraining.notebookDownload' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
