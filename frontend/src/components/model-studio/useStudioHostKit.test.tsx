import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ModelStudioClient, TrainingWorkerFactory } from '@builderforce/model-studio';
import en from '@/i18n/messages/en.json';
import { filenameFromResponse } from '@/lib/download';
import { initMambaProvider } from '@/lib/mamba-worker-client';
import { runEvermindBenchmark } from '@/lib/evermind-benchmark';
import { useStudioHostKit, type StudioHostBase } from './useStudioHostKit';

// The global mock echoes keys; these assert the real English copy, so a wrong key path fails.
vi.unmock('next-intl');

const mambaEngineCtor = vi.fn();
vi.mock('@/lib/mamba-engine', () => ({
  MambaEngine: class {
    constructor(...args: unknown[]) {
      mambaEngineCtor(...args);
    }
  },
}));
vi.mock('@/lib/mamba-worker-client', () => ({ initMambaProvider: vi.fn(() => ({ kind: 'mamba-provider' })) }));
vi.mock('@/lib/evermind-benchmark', () => ({ runEvermindBenchmark: vi.fn(async () => ({ kind: 'bench-result' })) }));
vi.mock('./PythonTrainingImport', () => ({ PythonTrainingImport: () => null }));
vi.mock('@/components/HuggingFacePublishForm', () => ({ HuggingFacePublishForm: () => null }));

function wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      {children}
    </NextIntlClientProvider>
  );
}

function makeBase(): StudioHostBase {
  return {
    client: {} as ModelStudioClient,
    saveBlob: vi.fn(),
    trainingWorker: vi.fn() as unknown as TrainingWorkerFactory,
  };
}

function renderKit(base: StudioHostBase) {
  return renderHook(() => useStudioHostKit(base), { wrapper }).result.current;
}

describe('useStudioHostKit', () => {
  it('regression: t resolves the full dotted key the Studio passes against the root catalog', () => {
    const host = renderKit(makeBase());
    expect(host.t('aiTraining.title')).toBe(en.aiTraining.title);
    expect(host.t('aiTraining.trainMethod')).toBe(en.aiTraining.trainMethod);
  });

  it('regression: saveBlob and filenameFromResponse pass through to the files port', () => {
    const base = makeBase();
    const host = renderKit(base);
    expect(host.files.saveBlob).toBe(base.saveBlob);
    expect(host.files.filenameFromResponse).toBe(filenameFromResponse);
  });

  it('regression: the training worker is the host one and the client is passed through', () => {
    const base = makeBase();
    const host = renderKit(base);
    expect(host.engines.trainingWorker).toBe(base.trainingWorker);
    expect(host.client).toBe(base.client);
    expect(host.datasetSources).toBeUndefined();
  });

  it('regression: only a host that supplies the WebContainer bridge exposes it', () => {
    const runContainerTraining = vi.fn();
    expect(renderKit(makeBase()).engines.runContainerTraining).toBeUndefined();
    expect(renderKit({ ...makeBase(), runContainerTraining }).engines.runContainerTraining).toBe(runContainerTraining);
  });

  it('regression: mambaMemory constructs one MambaEngine per project through the kit', async () => {
    const host = renderKit(makeBase());
    await host.engines.mambaMemory(7);
    expect(mambaEngineCtor).toHaveBeenCalledWith('project-7', 7);
  });

  it('regression: mambaModel and benchmark route through the frontend engines', async () => {
    const host = renderKit(makeBase());
    const config = { modelId: 'm' } as unknown as Parameters<typeof host.engines.mambaModel>[0];
    host.engines.mambaModel(config);
    expect(initMambaProvider).toHaveBeenCalledWith(config);

    const corpus = ['a'] as unknown as Parameters<typeof host.engines.benchmark>[0];
    const options = {} as Parameters<typeof host.engines.benchmark>[1];
    await host.engines.benchmark(corpus, options);
    expect(runEvermindBenchmark).toHaveBeenCalledWith(corpus, options);
  });

  it('regression: every host gets both slots — the blueprint read is a client port now, so the VSIX keeps PythonTrainingImport', () => {
    expect(Object.keys(renderKit(makeBase()).slots ?? {}).sort()).toEqual(['HuggingFacePublish', 'PythonTrainingImport']);
  });

  it('regression: a host save-target opener passes through to the files port; a host without one offers none', () => {
    expect(renderKit(makeBase()).files.openSaveTarget).toBeUndefined();
    const openSaveTarget = vi.fn();
    expect(renderKit({ ...makeBase(), openSaveTarget }).files.openSaveTarget).toBe(openSaveTarget);
  });

  it('regression: a host folder opener passes through to the files port; a host without one offers none', () => {
    expect(renderKit(makeBase()).files.openSaveFolder).toBeUndefined();
    const openSaveFolder = vi.fn();
    expect(renderKit({ ...makeBase(), openSaveFolder }).files.openSaveFolder).toBe(openSaveFolder);
  });

  it('regression: a host that knows whether it has a folder picker passes that through; another leaves it unknown', () => {
    expect(renderKit(makeBase()).files.hasFolderPicker).toBeUndefined();
    const hasFolderPicker = () => true;
    expect(renderKit({ ...makeBase(), hasFolderPicker }).files.hasFolderPicker).toBe(hasFolderPicker);
  });

  it('regression: a host-only dataset source is kept when given', () => {
    const datasetSources = [{ id: 'workspace' }] as unknown as StudioHostBase['datasetSources'];
    const host = renderKit({ ...makeBase(), datasetSources });
    expect(host.datasetSources).toBe(datasetSources);
  });

  it("regression: the host's workspace role passes through to the port; an unknown one stays absent", () => {
    expect(renderKit({ ...makeBase(), role: 'viewer' }).role).toBe('viewer');
    expect(renderKit(makeBase()).role).toBeUndefined();
  });
});
