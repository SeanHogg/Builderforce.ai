import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import type { ModelArtifactView, TelemetrySpanRow } from '../../client';
import { makeTestHost, renderWithHost } from '../../testing/testHost.test-util';
import { PipelineTimeline } from './PipelineTimeline';

function artifact(id: string, createdAt: string): ModelArtifactView {
  return {
    id, format: 'gguf', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: 'Qwen/Qwen2.5-0.5B', adapterOf: null, license: 'mit',
    sourceJobId: null, sourceDatasetId: null, traceId: `trace-${id}`, createdAt, manifest: { files: [] } as never,
  };
}

function span(traceId: string, kind: string, durationMs: number, attributes: TelemetrySpanRow['attributes'], error: string | null = null): TelemetrySpanRow {
  return { traceId, kind, ts: '2026-12-01T10:00:00.000Z', durationMs, error, attributes };
}

describe('PipelineTimeline', () => {
  it('draws the named journey, its failed stage and the compare table against the previous artifact', async () => {
    const artifacts = [artifact('old', '2026-11-01T00:00:00Z'), artifact('new', '2026-12-01T00:00:00Z')];
    const journeySpans = vi.fn(async (traceId: string) => (traceId === 'trace-new'
      ? [span(traceId, 'own_model.train', 3000, { tokensPerSec: 120 }), span(traceId, 'own_model.eval', 10, {}, 'engine crashed')]
      : [span(traceId, 'own_model.train', 2000, { tokensPerSec: 100 })]));
    renderWithHost(<PipelineTimeline traceId="trace-new" artifacts={artifacts} />, makeTestHost({ client: { journeySpans } }));

    await vi.waitFor(() => expect(document.querySelector('[data-stage="eval"][data-failed="true"]')).not.toBeNull());
    expect(journeySpans).toHaveBeenCalledWith('trace-old');
    expect(screen.getByRole('alert').textContent).toBe('engine crashed');
    const table = screen.getByRole('table');
    expect(table.textContent).toContain('+20 (+20%)');
    expect(table.textContent).toContain('+1,000 (+50%)');
  });

  it('says there is nothing to compare when the artifact has no earlier version', async () => {
    const journeySpans = vi.fn().mockResolvedValue([span('trace-only', 'own_model.dataset', 5, { rows: 3 })]);
    renderWithHost(<PipelineTimeline traceId="trace-only" artifacts={[artifact('only', '2026-12-01T00:00:00Z')]} />, makeTestHost({ client: { journeySpans } }));
    await screen.findByText('modelStudio.timeline.noPrevious');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('reports a failed span read', async () => {
    const journeySpans = vi.fn().mockRejectedValue(new Error('Telemetry offline'));
    renderWithHost(<PipelineTimeline traceId="trace-x" artifacts={[]} />, makeTestHost({ client: { journeySpans } }));
    await vi.waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Telemetry offline'));
  });
});
