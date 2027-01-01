import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import type { ModelArtifactView } from './client';
import { makeTestHost, renderWithHost } from './testing/testHost.test-util';
import { ModelStudio, MODEL_STUDIO_TABS, isModelStudioTab } from './ModelStudio';

function tab(id: string): HTMLElement {
  return screen.getByRole('tab', { name: `modelStudio.tab.${id}` });
}

const ARTIFACT = {
  id: 'art-1', format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: 'Qwen/Qwen2.5-0.5B', adapterOf: null,
  license: 'apache-2.0', sourceJobId: null, sourceDatasetId: null, traceId: 'trace-1', createdAt: '2026-12-01T10:00:00Z',
  manifest: { files: [] },
} as unknown as ModelArtifactView;

describe('isModelStudioTab', () => {
  it('accepts exactly the registered tabs', () => {
    for (const id of MODEL_STUDIO_TABS) expect(isModelStudioTab(id)).toBe(true);
    expect(isModelStudioTab('publish')).toBe(false);
    expect(isModelStudioTab(3)).toBe(false);
  });
});

describe('ModelStudio without an account', () => {
  const engines = { ...makeTestHost().engines, runContainerTraining: vi.fn() };

  it('regression: trains, optimizes and evaluates on this computer, and calls no API', () => {
    const client = { listDatasets: vi.fn(), listTrainingJobs: vi.fn(), listEvermindModels: vi.fn() };
    renderWithHost(<ModelStudio projectId="local" local initialTab="optimize" />, makeTestHost({ client, engines }));
    expect(screen.getAllByRole('tab').filter((entry) => entry.id.startsWith('ms-tab-')).map((entry) => entry.id)).toEqual(['ms-tab-train', 'ms-tab-optimize', 'ms-tab-evaluate']);
    expect(screen.getByText('modelStudio.local.note')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'modelStudio.container.title' })).not.toBeNull();
    fireEvent.click(tab('train'));
    expect(screen.getByText('aiTraining.localEnforcedNotice')).not.toBeNull();
    fireEvent.click(tab('evaluate'));
    expect(screen.queryByRole('button', { name: 'benchmark.mode.score' })).toBeNull();
    for (const call of Object.values(client)) expect(call).not.toHaveBeenCalled();
  });

  it('opens on training when the tab asked for needs a workspace, and drops a tab the host has no engine for', () => {
    renderWithHost(<ModelStudio projectId="local" local initialTab="datasets" />);
    expect(tab('train').getAttribute('aria-selected')).toBe('true');
    expect(screen.queryByRole('tab', { name: 'modelStudio.tab.optimize' })).toBeNull();
  });
});

describe('ModelStudio', () => {
  it('regression: each tab is its own icon, only the open one draws its text, and an arrow key opens nothing', () => {
    renderWithHost(<ModelStudio projectId={9} initialTab="evaluate" />);
    const tabs = screen.getAllByRole('tab');
    expect(new Set(tabs.map((entry) => entry.querySelector('svg')?.innerHTML)).size).toBe(MODEL_STUDIO_TABS.length);
    expect(tabs.filter((entry) => entry.hasAttribute('data-shown'))).toEqual([tab('evaluate')]);
    fireEvent.keyDown(tab('evaluate'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('export'));
    expect(tab('evaluate').getAttribute('aria-selected')).toBe('true');
  });

  it('renders one tab per registry entry and switches the panel', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([]);
    renderWithHost(<ModelStudio projectId={9} initialTab="models" />, makeTestHost({ client: { listArtifacts, listDatasets: vi.fn().mockResolvedValue([]), listTrainingJobs: vi.fn().mockResolvedValue([]) } }));
    expect(screen.getAllByRole('tab')).toHaveLength(MODEL_STUDIO_TABS.length);
    expect(tab('models').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('heading', { name: 'modelStudio.models.title' })).not.toBeNull();

    fireEvent.click(tab('overview'));
    expect(tab('overview').getAttribute('aria-selected')).toBe('true');
    expect(tab('models').getAttribute('aria-selected')).toBe('false');
    expect(screen.getByRole('heading', { name: 'finetuneStudio.title' })).not.toBeNull();
  });

  it('opens the timeline on the journey a model row names', async () => {
    const listArtifacts = vi.fn().mockResolvedValue([ARTIFACT]);
    const listTrainingJobs = vi.fn().mockResolvedValue([]);
    const journeySpans = vi.fn().mockResolvedValue([]);
    renderWithHost(<ModelStudio projectId={9} initialTab="models" />, makeTestHost({ client: { listArtifacts, listTrainingJobs, journeySpans } }));
    const open = await screen.findByRole('button', { name: 'modelStudio.models.action.viewPipeline' });
    fireEvent.click(open);
    expect(tab('timeline').getAttribute('aria-selected')).toBe('true');
    await vi.waitFor(() => expect(journeySpans).toHaveBeenCalledWith('trace-1'));
  });

  it('sends the overview calls to action to its own tabs when the host does not route them', async () => {
    const client = { listDatasets: vi.fn().mockResolvedValue([]), listTrainingJobs: vi.fn().mockResolvedValue([]), listArtifacts: vi.fn().mockResolvedValue([]) };
    renderWithHost(<ModelStudio projectId={9} />, makeTestHost({ client }));
    fireEvent.click(await screen.findByRole('button', { name: 'finetuneStudio.step2.cta' }));
    expect(tab('train').getAttribute('aria-selected')).toBe('true');
  });

  it('hands the overview calls to action to the host when it routes them', async () => {
    const onGoToTab = vi.fn();
    const client = { listDatasets: vi.fn().mockResolvedValue([]), listTrainingJobs: vi.fn().mockResolvedValue([]) };
    renderWithHost(<ModelStudio projectId={9} onGoToTab={onGoToTab} />, makeTestHost({ client }));
    fireEvent.click(await screen.findByRole('button', { name: 'finetuneStudio.step4.cta' }));
    expect(onGoToTab).toHaveBeenCalledWith('publish');
    expect(tab('overview').getAttribute('aria-selected')).toBe('true');
  });
});
