import { describe, expect, it, vi } from 'vitest';

const listTrainingJobs = vi.fn();
const report = vi.fn();

vi.mock('@/lib/modelStudio/webModelStudioClient', () => ({
  webModelStudioClient: { listTrainingJobs: (...args: unknown[]) => listTrainingJobs(...args), fetchTrainingJob: vi.fn(), fetchTrainingLogs: vi.fn() },
}));
vi.mock('@/lib/reportError', () => ({
  recordedFailure: (what: string, fallback: unknown) => (error: unknown) => { report(what, error); return fallback; },
}));

import { canvasDataScienceActions } from './dataScience';
import type { CanvasActionContext } from './context';

function readTrainingRun() {
  const ctx = { canEdit: true, fmt: {}, stage: { nodes: () => [] } } as unknown as CanvasActionContext;
  const action = canvasDataScienceActions(ctx).find((a) => a.name === 'canvas_read_training_run');
  if (!action) throw new Error('canvas_read_training_run is not registered');
  return action;
}

describe('canvas_read_training_run', () => {
  it('regression: a failed training-run list is REPORTED and still answers with the error result', async () => {
    const failure = new Error('training offline');
    listTrainingJobs.mockRejectedValueOnce(failure);
    const result = await readTrainingRun().run({ projectId: '7' });
    expect(result).toEqual({ error: 'Could not read the training runs for this project.' });
    expect(listTrainingJobs).toHaveBeenCalledWith('7');
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![1]).toBe(failure);
  });
});
