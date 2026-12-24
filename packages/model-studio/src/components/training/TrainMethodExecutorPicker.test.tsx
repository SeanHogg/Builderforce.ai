import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';

const api = vi.hoisted(() => ({
  createTrainingJob: vi.fn(),
  trainingNotebook: vi.fn(),
}));
const saveBlob = vi.fn();

import { TrainMethodExecutorPicker } from './TrainMethodExecutorPicker';
import { NotebookExportAction } from './NotebookExportAction';
import { useTrainingJobSetup, type TrainingJobBasics } from './useTrainingJobSetup';

const BASICS: TrainingJobBasics = { projectId: 7, baseModel: 'evermind-browser-500k', loraRank: 8, epochs: 1, batchSize: 4, learningRate: 2e-4 };

/** The picker and the notebook action wired to the REAL setup hook, as the panel wires them. */
function Harness({ browserFits = true, onExported, onFailure }: { browserFits?: boolean; onExported?: () => void; onFailure?: (message: string) => void }) {
  const setup = useTrainingJobSetup({ browserFits });
  return (
    <div>
      <TrainMethodExecutorPicker setup={setup} />
      <span data-testid="executor">{setup.executor}</span>
      <span data-testid="format">{setup.format}</span>
      {onFailure && <button type="button" onClick={() => onFailure(setup.describeFailure({ status: 422, code: 'base_not_found' }))}>describe</button>}
      {setup.executor === 'notebook' && (
        <NotebookExportAction disabled={!setup.ready} onExport={async (outputs) => { await setup.exportNotebook(BASICS, outputs); onExported?.(); }} />
      )}
    </div>
  );
}

const renderHarness = (props: Parameters<typeof Harness>[0] = {}) =>
  renderWithHost(<Harness {...props} />, makeTestHost({
    client: api,
    files: { saveBlob, filenameFromResponse: (res, fallback) => /filename="?([^";]+)"?/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? fallback },
  }));

beforeEach(() => {
  api.createTrainingJob.mockReset().mockResolvedValue({ id: 'job-nb' });
  api.trainingNotebook.mockReset().mockResolvedValue(new Response('{"cells":[]}', { status: 200, headers: { 'content-disposition': 'attachment; filename="train-job-nb.ipynb"' } }));
  saveBlob.mockReset();
});

describe('TrainMethodExecutorPicker', () => {
  it('lists the methods from TRAIN_METHODS minus rag-index', () => {
    renderHarness();
    const group = screen.getByRole('group', { name: 'aiTraining.trainMethod' });
    const labels = Array.from(group.querySelectorAll('button')).map((button) => button.textContent);
    expect(labels).toEqual(['aiTraining.methodLora', 'aiTraining.methodCpt', 'aiTraining.methodFull']);
  });

  it('shows bfi-local disabled, with its reason', () => {
    renderHarness();
    const bfi = screen.getByRole('radio', { name: /aiTraining\.executorBfiLocal/ });
    expect((bfi as HTMLInputElement).disabled).toBe(true);
    expect(bfi.closest('label')?.textContent).toMatch(/aiTraining\.executorDisabledReason/);
  });

  it('filters the executors for the method: bfi-local cannot run cpt at all', () => {
    renderHarness();
    fireEvent.click(screen.getByRole('button', { name: 'aiTraining.methodCpt' }));
    const bfi = screen.getByRole('radio', { name: /aiTraining\.executorBfiLocal/ });
    expect(bfi.closest('label')?.textContent).toMatch(/aiTraining\.executorUnsupportedReason/);
    expect((screen.getByRole('radio', { name: /aiTraining\.executorBrowser/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('format').textContent).toBe('evermind');
  });

  it('choosing the notebook defaults the format to the first it lists, offers the others, and asks for the HF base', () => {
    renderHarness();
    fireEvent.click(screen.getByRole('button', { name: 'aiTraining.methodFull' }));
    fireEvent.click(screen.getByRole('radio', { name: /aiTraining\.executorNotebook/ }));
    expect(screen.getByTestId('executor').textContent).toBe('notebook');
    expect(screen.getByTestId('format').textContent).toBe('safetensors');
    expect(screen.queryByRole('textbox', { name: 'aiTraining.hfBaseRepo' })).not.toBeNull();
  });

  it('regression: a base over the browser limit offers the notebook instead of failing', () => {
    renderHarness({ browserFits: false });
    const browser = screen.getByRole('radio', { name: /aiTraining\.executorBrowser/ });
    expect((browser as HTMLInputElement).disabled).toBe(true);
    expect(browser.closest('label')?.textContent).toMatch(/aiTraining\.executorExceedsBrowserReason/);
    expect((screen.getByRole('radio', { name: /aiTraining\.executorNotebook/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.queryByRole('button', { name: 'aiTraining.notebookDownload' })).not.toBeNull();
  });

  it('regression: a 422 refusal is recognised structurally (status + code), whatever error class the host transport throws', () => {
    const onFailure = vi.fn();
    renderHarness({ onFailure });
    fireEvent.click(screen.getByRole('button', { name: 'describe' }));
    expect(onFailure).toHaveBeenCalledWith('aiTraining.refusalBaseNotFound');
  });
});

describe('NotebookExportAction', () => {
  it('creates the notebook job, then downloads its notebook with the chosen outputs', async () => {
    const onExported = vi.fn();
    renderHarness({ browserFits: false, onExported });
    const download = screen.getByRole('button', { name: 'aiTraining.notebookDownload' });
    expect((download as HTMLButtonElement).disabled).toBe(true); // no Hugging Face base yet
    fireEvent.change(screen.getByRole('textbox', { name: 'aiTraining.hfBaseRepo' }), { target: { value: 'Qwen/Qwen2.5-0.5B-Instruct' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'aiTraining.notebookOutputOnnx' }));
    fireEvent.click(screen.getByRole('button', { name: 'aiTraining.notebookDownload' }));

    await waitFor(() => expect(onExported).toHaveBeenCalled());
    expect(api.createTrainingJob).toHaveBeenCalledWith(expect.objectContaining({
      projectId: 7, method: 'lora', executor: 'notebook', format: 'lora-adapter', baseModel: 'Qwen/Qwen2.5-0.5B-Instruct',
    }));
    expect(api.trainingNotebook).toHaveBeenCalledWith('job-nb', ['gguf', 'onnx']);
    expect(api.createTrainingJob.mock.invocationCallOrder[0]!).toBeLessThan(api.trainingNotebook.mock.invocationCallOrder[0]!);
  });

  it('regression: the notebook is saved through the host files port under the server-given name', async () => {
    const onExported = vi.fn();
    renderHarness({ browserFits: false, onExported });
    fireEvent.change(screen.getByRole('textbox', { name: 'aiTraining.hfBaseRepo' }), { target: { value: 'Qwen/Qwen2.5-0.5B-Instruct' } });
    fireEvent.click(screen.getByRole('button', { name: 'aiTraining.notebookDownload' }));

    await waitFor(() => expect(onExported).toHaveBeenCalled());
    expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), 'train-job-nb.ipynb');
  });
});
