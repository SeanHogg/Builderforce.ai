/**
 * Generating a dataset is a Developer write (`POST /api/ide/datasets/generate`, requireRole):
 * the Generate button reads the ONE Studio role gate — disabled with the role sentence for a
 * viewer, enabled for a developer — and a refusal that still reaches the panel is logged as
 * the role sentence, never the raw "datasetGenerationFailed (403)".
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import type { StudioTranslationValues } from '../../host/ModelStudioHost';
import { StudioError } from '../../studioError';
import { TrainingDataFields } from './TrainingDataFields';
import { AITrainingPanel } from './AITrainingPanel';

const ROLE_HINT = 'common.requiresDeveloperRole';

function fields(onGenerate = vi.fn()) {
  return (
    <TrainingDataFields
      dataMode="workspace" onDataMode={vi.fn()} workspaceEnabled localText="" onLocalText={vi.fn()}
      datasets={[]} datasetId="" onDatasetId={vi.fn()} corpusGate={null} genModel="" onGenModel={vi.fn()}
      canGenerate isGenerating={false} onGenerate={onGenerate}
    />
  );
}

const generateButton = () => screen.getByRole('button', { name: 'aiTraining.generate' }) as HTMLButtonElement;

describe('Generate dataset role gate', () => {
  it('regression: a viewer sees Generate disabled with the role hint, and nothing is generated', () => {
    const onGenerate = vi.fn();
    renderWithHost(fields(onGenerate), makeTestHost({ role: 'viewer' }));
    expect(generateButton().disabled).toBe(true);
    expect(generateButton().title).toBe(ROLE_HINT);
    fireEvent.click(generateButton());
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it('regression: a developer sees Generate enabled with no role hint', () => {
    renderWithHost(fields(), makeTestHost({ role: 'developer' }));
    expect(generateButton().disabled).toBe(false);
    expect(generateButton().title).toBe('');
  });

  it('regression: a role refusal of generate is logged as the role sentence, not the raw code', async () => {
    const onLog = vi.fn();
    const generateDataset = vi.fn().mockRejectedValue(new StudioError('roleRequired'));
    const t = (key: string, values?: StudioTranslationValues) => (values?.error !== undefined ? `${key}:${String(values.error)}` : key);
    renderWithHost(
      <AITrainingPanel projectId={7} onLog={onLog} />,
      makeTestHost({ t, client: { listDatasets: vi.fn().mockResolvedValue([]), listTrainingJobs: vi.fn().mockResolvedValue([]), generateDataset } }),
    );
    fireEvent.change(screen.getByPlaceholderText('aiTraining.capabilityPlaceholder'), { target: { value: 'answer support tickets' } });
    fireEvent.click(generateButton());
    await vi.waitFor(() => expect(onLog).toHaveBeenCalledWith(`aiTraining.logDatasetFailed:${ROLE_HINT}`));
    expect(onLog.mock.calls.flat().join('\n')).not.toContain('datasetGenerationFailed');
  });
});
