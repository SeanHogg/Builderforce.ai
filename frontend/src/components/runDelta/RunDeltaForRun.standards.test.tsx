/** The web run card reads the standards ledger stored with the run (1421) in the catalog's words; a row stored before it has no line. */
import { act, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunDelta, StandardsLedgerRow } from '@builderforce/agent-tools/run-delta';
import en from '@/i18n/messages/en.json';
import { getRunDeltas, type StoredRunDelta } from '@/lib/runDeltasApi';
import { RunDeltaForRun } from './RunDeltaForRun';

vi.mock('@/lib/runDeltasApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/runDeltasApi')>()),
  getRunDeltas: vi.fn(),
}));
// As in `RunDeltaForRun.test.tsx`: the details panel is not under test here.
vi.mock('@/components/SlideOutPanel', () => ({
  SlideOutPanel: ({ open, title, children }: { open: boolean; title: string; children: React.ReactNode }) =>
    (open ? <aside aria-label={title}>{children}</aside> : null),
}));

const mocked = vi.mocked(getRunDeltas);

function stored(standards?: StandardsLedgerRow[]): StoredRunDelta {
  const delta = {
    version: 1, runId: 'cloud:9', headline: 'same', digest: 'd', blocking: [], excluded: [],
    summary: { verdict: 'same', clauses: [], unchanged: [], notMeasured: [] },
    blastRadius: { score: 1, band: 'low', formula: 'v1', reasons: [] },
    dimensions: [{ id: 'security', verdict: 'same', reasons: [], findings: [], metrics: [], measuredBy: [] }],
  } as unknown as RunDelta;
  return {
    runId: 'cloud:9', repoKey: 'https://example.test/api.git', surface: 'cloud', mode: 'autonomous', computedAt: '2026-12-01T10:00:00Z',
    headline: 'same', summary: delta.summary, verdicts: { security: 'same' }, counts: { introduced: 0, resolved: 0 },
    blastRadius: { score: 1, band: 'low' }, blocking: [], digest: 'd', delta, ...(standards ? { standards } : {}),
  };
}

const view = () => (
  <NextIntlClientProvider locale="en" messages={en}>
    <RunDeltaForRun runId="cloud:9" settled="completed" />
  </NextIntlClientProvider>
);

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });

describe('RunDeltaForRun stored standards', () => {
  beforeEach(() => {
    mocked.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('shows the stored ledger on the card in the catalog\'s words', async () => {
    mocked.mockImplementation(async () => [stored([{ id: 'dry', verdict: 'fail', at: ['src/a.ts:3'], atTotal: 1 }, { id: 'one-system', verdict: 'pending', at: [] }])]);
    render(view());
    await flush();
    expect(screen.getByTestId('run-delta-standards').textContent).toBe('Standards: 1 failing (dry at src/a.ts:3)');
  });

  it('regression: a delta stored before the ledger existed draws no standards line', async () => {
    mocked.mockImplementation(async () => [stored()]);
    const { container } = render(view());
    await flush();
    expect(container.querySelector('[data-run-delta-for-run]')).not.toBeNull();
    expect(screen.queryByTestId('run-delta-standards')).toBeNull();
  });
});
