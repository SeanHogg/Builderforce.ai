import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const fetchProjectBlueprint = vi.fn();
const report = vi.fn();
const recordedFailure = vi.fn((what: string, fallback: unknown) => (error: unknown) => { report(what, error); return fallback; });

// The blueprint is read over the host's client (M5), so the fake sits on `useStudioHost().client`.
// One stable host object, as a real provider gives: the slot's effect depends on the client's identity.
const host = { client: { fetchProjectBlueprint: (...args: unknown[]) => fetchProjectBlueprint(...args) } };
vi.mock('@builderforce/model-studio', () => ({ useStudioHost: () => host }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => recordedFailure(what, fallback) }));
vi.mock('@/lib/training/trainingServiceAdapter', () => ({
  baseFromCheckpoint: vi.fn(),
  loadTrainingServiceArtifact: vi.fn(),
  TrainingAdapterError: class extends Error {},
  trainingServiceIds: () => [],
}));

import { PythonTrainingImport } from './PythonTrainingImport';

describe('PythonTrainingImport', () => {
  it('regression: a failed blueprint read is REPORTED and still shows the failure message', async () => {
    const failure = new Error('blueprint 500');
    fetchProjectBlueprint.mockRejectedValueOnce(failure);
    render(<PythonTrainingImport projectId={7} baseModelId="m" onArtifact={() => undefined} />);
    expect(await screen.findByRole('status')).toBeTruthy();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0]![1]).toBe(failure);
  });

  it('regression: the blueprint is read through the HOST client, so the slot works in the VS Code webview too', async () => {
    fetchProjectBlueprint.mockResolvedValueOnce(null);
    render(<PythonTrainingImport projectId={42} baseModelId="m" onArtifact={() => undefined} />);
    await vi.waitFor(() => expect(fetchProjectBlueprint).toHaveBeenCalledWith(42));
  });

  it('regression: a local-only canvas (no server project id) reads no blueprint', () => {
    fetchProjectBlueprint.mockClear();
    render(<PythonTrainingImport projectId="local-1" baseModelId="m" onArtifact={() => undefined} />);
    expect(fetchProjectBlueprint).not.toHaveBeenCalled();
  });
});
