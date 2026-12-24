import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const loadTrainingServiceArtifact = vi.fn();
const report = vi.fn();

const host = { client: { fetchProjectBlueprint: async () => ({ projectId: '7' }) } };
vi.mock('@builderforce/model-studio', () => ({ useStudioHost: () => host }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => (error: unknown) => { report(what, error); return fallback; } }));
vi.mock('@/components/Select', () => ({ Select: (props: Record<string, unknown>) => <select {...props} /> }));
vi.mock('@/lib/training/trainingServiceAdapter', () => ({
  baseFromCheckpoint: vi.fn(),
  loadTrainingServiceArtifact: (...args: unknown[]) => loadTrainingServiceArtifact(...args),
  TrainingAdapterError: class extends Error { issue = 'x'; },
  trainingServiceIds: () => ['svc'],
}));

import { PythonTrainingImport } from './PythonTrainingImport';

describe('PythonTrainingImport load', () => {
  it('regression: an unexpected load failure is REPORTED and still shows the failure message', async () => {
    const failure = new Error('boom');
    loadTrainingServiceArtifact.mockRejectedValueOnce(failure);
    render(<PythonTrainingImport projectId={7} baseModelId="m" onArtifact={() => undefined} />);
    fireEvent.click(await screen.findByRole('button'));
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![1]).toBe(failure);
  });
});
