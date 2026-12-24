import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { ModelArtifactView } from '../../client';
import { ModelStudioHostProvider } from '../../host/ModelStudioHost';
import { makeTestHost } from '../../testing/testHost.test-util';
import { useJourneyChoices } from './useJourney';

const artifact = (id: string) => ({ id, traceId: `trace-${id}`, createdAt: '2026-12-01T00:00:00Z' }) as ModelArtifactView;

describe('useJourneyChoices', () => {
  it('regression: a fresh `given` array with the same artifacts does not re-run the reads', async () => {
    const listTrainingJobs = vi.fn().mockResolvedValue([]);
    const host = makeTestHost({ client: { listTrainingJobs } });
    const wrapper = ({ children }: { children: ReactNode }) => <ModelStudioHostProvider host={host}>{children}</ModelStudioHostProvider>;
    // A new array identity on every render, the same ids.
    const { result, rerender } = renderHook(() => useJourneyChoices(1, [artifact('a'), artifact('b')]), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender();
    rerender();
    expect(listTrainingJobs).toHaveBeenCalledTimes(1);
    expect(result.current.choices).toHaveLength(2);
  });

  it('re-reads when the given artifacts actually change', async () => {
    const listTrainingJobs = vi.fn().mockResolvedValue([]);
    const host = makeTestHost({ client: { listTrainingJobs } });
    const wrapper = ({ children }: { children: ReactNode }) => <ModelStudioHostProvider host={host}>{children}</ModelStudioHostProvider>;
    const { result, rerender } = renderHook(({ ids }: { ids: string[] }) => useJourneyChoices(1, ids.map(artifact)), { wrapper, initialProps: { ids: ['a'] } });
    await waitFor(() => expect(result.current.choices).toHaveLength(1));
    rerender({ ids: ['a', 'b'] });
    await waitFor(() => expect(result.current.choices).toHaveLength(2));
    expect(listTrainingJobs).toHaveBeenCalledTimes(2);
  });
});
