import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QualityDashboard } from './QualityDashboard';

/**
 * Each error group is a row the Brain can fix, and an empty Quality panel offers the one
 * "ask the Brain to set this up" action — both through `useAskBrain`, the ONE way a row
 * reaches the composer (copy is the passthrough key under the global next-intl mock).
 */

const h = vi.hoisted(() => ({
  ask: vi.fn(),
  groups: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/lib/brain/useAskBrain', () => ({ useAskBrain: () => h.ask }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useProjectScope: () => ({ currentProjectId: 7 }) }));
vi.mock('./ErrorConsumptionCard', () => ({ ErrorConsumptionCard: () => null }));
vi.mock('./QualityStatsPanel', () => ({ QualityStatsPanel: () => null }));
vi.mock('./ErrorGroupDetail', () => ({ ErrorGroupDetail: () => <div data-testid="detail" /> }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return {
    ...actual,
    qualityApi: {
      ...actual.qualityApi,
      groups: { ...actual.qualityApi.groups, list: vi.fn(async () => ({ groups: h.groups, nextCursor: null })) },
      stats: vi.fn(async () => null),
    },
  };
});

const group = (id: string, title: string) => ({
  id, projectId: 7, collectorId: null, fingerprint: id, title, type: 'TypeError', level: 'error', status: 'unresolved',
  eventCount: 4, userCount: 2, firstSeen: '2026-12-01T00:00:00Z', lastSeen: '2026-12-02T00:00:00Z',
  environment: null, release: null, taskId: null,
});

beforeEach(() => {
  h.ask.mockClear();
  h.groups = [];
});
afterEach(cleanup);

describe('Quality — Ask the Brain', () => {
  it('puts each error group into the composer as a context chip with a fix prompt', async () => {
    h.groups = [group('g1', 'TypeError: price of undefined'), group('g2', 'RangeError: stack')];
    render(<QualityDashboard />);
    const buttons = await screen.findAllByRole('button', { name: /fixWithBrain/ });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]!);
    expect(h.ask).toHaveBeenCalledWith({
      label: 'TypeError: price of undefined',
      prompt: expect.stringContaining('fixPrompt'),
    });
  });

  it('asking does not also open the group\'s detail drawer', async () => {
    h.groups = [group('g1', 'TypeError: price of undefined')];
    render(<QualityDashboard />);
    fireEvent.click(await screen.findByRole('button', { name: /fixWithBrain/ }));
    expect(screen.queryByTestId('detail')).toBeNull();
  });

  it('offers the one "set this up" action when there are no errors yet', async () => {
    render(<QualityDashboard />);
    const setUp = await screen.findByRole('button', { name: /setUpWithBrain/ });
    fireEvent.click(setUp);
    await waitFor(() => expect(h.ask).toHaveBeenCalledTimes(1));
    expect(h.ask.mock.calls[0]?.[0]).toMatchObject({ prompt: expect.stringContaining('setUpPrompt') });
  });
});
