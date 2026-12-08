// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';

const prefetchRun = vi.fn(async () => ({ opening: 'prefetched' }));
vi.mock('@/lib/knowledge/useWebKnowledgePrefetch', () => ({ useWebKnowledgePrefetch: () => ({ prepareRun: prefetchRun, timelinePrefetch: ['row'] }) }));
vi.mock('@builderforce/agent-run', () => ({ newBrainRunRef: () => 'run-1' }));
vi.mock('@/lib/brain/webRunOutcome', () => ({ reportWebRunOutcome: 'report-port' }));

import { useBrainPanelRunPreparation } from './useBrainPanelRunPreparation';

describe('useBrainPanelRunPreparation', () => {
  it('regression: a run starts with the PreFetch, the web entry point, a fresh run ref, the outcome report port and the wire names', async () => {
    const wireToolNames = { sentinel: 'wire' } as never;
    const { result } = renderHook(() => useBrainPanelRunPreparation(7, wireToolNames));
    await expect(result.current.prepareRun()).resolves.toEqual({
      opening: 'prefetched', runId: 'run-1', entryPoint: 'web', reportRunRecord: 'report-port', wireToolNames,
    });
    expect(result.current.timelinePrefetch).toEqual(['row']);
  });
});
