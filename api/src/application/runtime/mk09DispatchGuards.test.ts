/**
 * MK-09 D2 / W6 / W7 / E6 / B1 — the decision modules, including the dropped-handoff race.
 * The 15-minute queued reaper deadline is not the D2 test.
 */
import { describe, expect, it, vi } from 'vitest';
import { QUEUED_DEADLINE_MS } from './staleExecutionReaper';
import {
  DROPPED_HANDOFF_REASON,
  HANDOFF_START_TIMEOUT_MS,
  droppedHandoff,
  withFirstTick,
  withHandoffRecorded,
} from './handoffStartTimeout';
import { gitHubErrorCode, providerAuthFromText, providerAuthOutcome, PROVIDER_AUTH_FAILED } from './providerAuthFailure';
import { mergeabilityRecord, parsePrMergeability, withPrMergeability } from './prMergeability';
import { refreshPrExecutionMergeability } from '../repos/refreshPrExecutionMergeability';
import { emptyDiffTerminalStatus } from './emptyDiffFinalize';
import { ExecutionStatus } from '../../domain/shared/types';
import {
  AGENT_BUDGET_EXHAUSTED,
  DEFAULT_CLOUD_AGENT_BUDGET_MILLICENTS,
  MODEL_NOT_ENTITLED,
  agentBudgetCeiling,
  agentBudgetRefusal,
  modelEntitlementRefusal,
  preflightDispatchEntitlements,
} from './dispatchEntitlements';

const T = Date.parse('2026-11-21T12:00:00.000Z');

describe('MK-09-D2 dropped CloudRunner handoff', () => {
  it('is a shorter deadline than the 15-minute queued reaper', () => {
    expect(HANDOFF_START_TIMEOUT_MS).toBeLessThan(QUEUED_DEADLINE_MS);
    expect(HANDOFF_START_TIMEOUT_MS).not.toBe(QUEUED_DEADLINE_MS);
  });

  it('fails closed when a recorded handoff never ticks, and not before', () => {
    const payload = withHandoffRecorded('{"executor":"durable"}', new Date(T).toISOString());
    expect(droppedHandoff({ payload, status: 'running', nowMs: T + HANDOFF_START_TIMEOUT_MS - 1, updatedAtMs: T })).toEqual({ fail: false });
    expect(droppedHandoff({ payload, status: 'submitted', nowMs: T + HANDOFF_START_TIMEOUT_MS, updatedAtMs: T })).toEqual({
      fail: true,
      reason: DROPPED_HANDOFF_REASON,
    });
  });

  it('a first tick, or any later write, clears the race', () => {
    const recorded = withHandoffRecorded(undefined, new Date(T).toISOString());
    const ticked = withFirstTick(recorded, new Date(T + 1_000).toISOString());
    expect(droppedHandoff({ payload: ticked, status: 'running', nowMs: T + HANDOFF_START_TIMEOUT_MS + 5_000, updatedAtMs: T })).toEqual({ fail: false });
    expect(droppedHandoff({
      payload: recorded,
      status: 'running',
      nowMs: T + HANDOFF_START_TIMEOUT_MS + 5_000,
      updatedAtMs: T + 30_000,
    })).toEqual({ fail: false });
  });
});

describe('MK-09-W5 empty-diff finalize', () => {
  it('marks an empty, non-cancelled run no_changes and leaves a write or a cancel alone', () => {
    expect(emptyDiffTerminalStatus({ writtenCount: 0, cancelled: false })).toBe(ExecutionStatus.NO_CHANGES);
    expect(emptyDiffTerminalStatus({ writtenCount: 0, cancelled: true })).toBeNull();
    expect(emptyDiffTerminalStatus({ writtenCount: 2, cancelled: false })).toBeNull();
  });
});

describe('MK-09-W7 provider auth', () => {
  it('maps 401 and 403 to provider_auth_failed with a re-auth prompt', () => {
    for (const status of [401, 403]) {
      expect(gitHubErrorCode(status)).toBe(PROVIDER_AUTH_FAILED);
      expect(providerAuthOutcome(status)).toEqual({
        outcome: PROVIDER_AUTH_FAILED,
        prompt: expect.stringMatching(/[Rr]econnect/),
      });
    }
    expect(gitHubErrorCode(404)).toBe('not_found');
    expect(gitHubErrorCode(500)).toBe('provider_error');
    expect(providerAuthFromText('401: Bad credentials')?.outcome).toBe(PROVIDER_AUTH_FAILED);
    expect(providerAuthFromText('merge conflict')).toBeNull();
  });
});

describe('MK-09-W6 mergeability', () => {
  it('records whether the PR merges cleanly against its base', () => {
    expect(mergeabilityRecord({ mergeable: true, mergeableState: 'clean' })).toMatchObject({ mergesCleanly: true });
    expect(mergeabilityRecord({ mergeable: false, mergeableState: 'dirty' })).toMatchObject({ mergesCleanly: false });
    expect(mergeabilityRecord({ mergeable: null, mergeableState: null })).toMatchObject({ mergesCleanly: false });
    const stamped = withPrMergeability('{"executor":"durable"}', mergeabilityRecord({ mergeable: true, mergeableState: 'clean' }));
    expect(parsePrMergeability(stamped)).toMatchObject({ mergesCleanly: true, mergeable: true });
  });
});

describe('MK-09-E6 model entitlement', () => {
  it('refuses an unentitled premium model and allows an entitled or non-premium one', () => {
    expect(modelEntitlementRefusal({ model: 'anthropic/claude-opus-4', isPremium: true, premiumEntitled: false })).toMatchObject({
      reason: MODEL_NOT_ENTITLED,
    });
    expect(modelEntitlementRefusal({ model: 'anthropic/claude-opus-4', isPremium: true, premiumEntitled: true })).toBeNull();
    expect(modelEntitlementRefusal({ model: 'openai/gpt-4o-mini', isPremium: false, premiumEntitled: false })).toBeNull();
  });
});

describe('MK-09-B1 per-agent budget', () => {
  it('refuses when the agent ceiling is spent, independent of any other cap', () => {
    expect(agentBudgetRefusal(DEFAULT_CLOUD_AGENT_BUDGET_MILLICENTS, DEFAULT_CLOUD_AGENT_BUDGET_MILLICENTS)).toMatchObject({
      reason: AGENT_BUDGET_EXHAUSTED,
    });
    expect(agentBudgetRefusal(1, DEFAULT_CLOUD_AGENT_BUDGET_MILLICENTS)).toBeNull();
    expect(agentBudgetCeiling({})).toBe(DEFAULT_CLOUD_AGENT_BUDGET_MILLICENTS);
    expect(agentBudgetCeiling({ CLOUD_AGENT_BUDGET_MILLICENTS: '10' })).toBe(10);
  });
});


it('uses the selected agent’s cumulative ledger spend as a dispatch refusal', async () => {
  const limit = vi.fn(async () => [{ spent: '250' }]);
  const where = vi.fn(() => ({ limit }));
  const db = { select: () => ({ from: () => ({ where }) }) };
  await expect(preflightDispatchEntitlements({ CLOUD_AGENT_BUDGET_MILLICENTS: '250' } as never, db as never, {
    tenantId: 12, cloudAgentRef: 'engineer-qa',
  })).resolves.toMatchObject({ reason: AGENT_BUDGET_EXHAUSTED, message: expect.stringContaining('250/250') });
  expect(where).toHaveBeenCalledOnce();
});


it('refreshes the linked execution when a recorded PR update reports a conflict', async () => {
  const payload = withPrMergeability('{"executor":"durable"}', mergeabilityRecord({ mergeable: true, mergeableState: 'clean' }));
  const set = vi.fn((_update: { payload: string }) => ({ where: () => ({ returning: async () => [{ id: 5 }] }) }));
  const db = {
    selectDistinct: () => ({ from: () => ({ where: async () => [{ executionId: 5 }] }) }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ payload }] }) }) }),
    update: () => ({ set }),
  };
  await refreshPrExecutionMergeability(db as never, 12, 'pr-row', {
    provider: 'github', host: null, owner: 'fixture', repo: 'example', token: 'unused', number: 48,
  }, { mergeable: false, mergeableState: 'conflicted' });
  const updated = set.mock.calls[0]![0].payload;
  expect(JSON.parse(updated).executor).toBe('durable');
  expect(parsePrMergeability(updated)).toEqual({ mergeable: false, mergeableState: 'conflicted', mergesCleanly: false });
});
