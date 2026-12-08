// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const surface = { models: ['m-1'] };
const llmModels = { fundingSurface: surface };
const windowSources = { sentinel: 'windows' };
const policy = { sentinel: 'policy' };
const picker = () => 'fallback';
const setWebFailoverContext = vi.fn();
const useBrowserRunWindowSources = vi.fn((_surface: unknown) => windowSources);
const failoverPolicyFor = vi.fn((_input: unknown) => policy);
const webPickFallbackModel = vi.fn((..._args: unknown[]) => picker);

vi.mock('@seanhogg/builderforce-brain-embedded', () => ({
  failoverPolicyFor: (input: unknown) => failoverPolicyFor(input),
  routingModeForSelection: (selection: { mode: string }) => selection.mode,
}));
vi.mock('@/lib/useLlmModels', () => ({ useLlmModels: () => llmModels }));
vi.mock('@/lib/brain/runWindowSources', () => ({ useBrowserRunWindowSources: (s: unknown) => useBrowserRunWindowSources(s) }));
vi.mock('@/lib/brain/failoverContext', () => ({ setWebFailoverContext: (...args: unknown[]) => setWebFailoverContext(...args) }));
vi.mock('@/lib/brain/failoverSurface', () => ({ webPickFallbackModel: (...args: unknown[]) => webPickFallbackModel(...args) }));

import { useBrainFailoverWiring } from './useBrainFailoverWiring';

const failover = { enabled: true } as never;

describe('useBrainFailoverWiring', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns the policy, the selector and the window sources from ONE read of the model surface, and publishes the failover context', () => {
    const { result } = renderHook(() => useBrainFailoverWiring({ mode: 'model', model: 'm-1' } as never, failover));
    expect(result.current).toMatchObject({ llmModels, selectedModel: 'm-1', failoverPolicy: policy, pickFallbackModel: picker, windowSources });
    expect(failoverPolicyFor).toHaveBeenCalledWith({ model: 'm-1', routingMode: 'model', surface: surface, settings: failover });
    expect(webPickFallbackModel).toHaveBeenCalledWith(policy, true, llmModels);
    expect(useBrowserRunWindowSources).toHaveBeenCalledWith(surface);
    expect(setWebFailoverContext).toHaveBeenCalledWith(surface, failover);
  });

  it('regression: an automatic selection has no explicit model, and the selector is told so', () => {
    const { result } = renderHook(() => useBrainFailoverWiring({ mode: 'auto' } as never, failover));
    expect(result.current.selectedModel).toBeUndefined();
    expect(webPickFallbackModel).toHaveBeenCalledWith(policy, false, llmModels);
  });
});
