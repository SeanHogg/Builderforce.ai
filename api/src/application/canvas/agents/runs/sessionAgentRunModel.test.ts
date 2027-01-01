import { describe, expect, it } from 'vitest';
import {
  CHECK_KIND, RUN_KIND, RUN_SILENT_AFTER_MS, STEP_KIND, boundedStep, isEvidence, isReviewable, toRunDetail, toRunView, verdictOf,
  type RunRow, type SessionRunRow, type StepInput, type StepType,
} from './sessionAgentRunModel';

const NOW = new Date('2026-12-31T12:00:00.000Z');
const row = (id: number, kind: string, status: string, input: unknown, output: unknown = null, parentRunId: number | null = 1): RunRow =>
  ({ id, kind, parentRunId, status, startedAt: NOW, finishedAt: null, updatedAt: NOW, error: null, input, output });
const run = (over: Partial<RunRow> = {}) => ({
  ...row(1, RUN_KIND, 'succeeded', { sessionId: 's', agentRef: 'agent-1', agentName: 'Ada', startedBy: 'u1' }, null, null), ...over,
}) as SessionRunRow;
const step = (id: number, type: StepType, over: Partial<StepInput> = {}, status = 'succeeded') =>
  row(id, STEP_KIND, status, boundedStep({ eventId: `e${id}`, type, title: type, ...over }));
const check = (status: string, evidence: number[]) => row(50, CHECK_KIND, status, { criterionId: 'a', text: 'Adds up' }, { evidence });

describe('what can prove a criterion', () => {
  it.each([
    ['a canvas change that happened', step(2, 'canvas', { wrote: true }), true],
    ['a canvas read', step(2, 'canvas', { wrote: false }), false],
    ['a refused canvas call', step(2, 'canvas', { wrote: true }, 'failed'), false],
    ['an object read back', step(2, 'object'), true],
    ['evidence the host gathered', step(2, 'evidence'), true],
    ['a check that held', step(2, 'check'), true],
    ['a check that did not hold', step(2, 'check', {}, 'failed'), false],
    ['the agent talking', step(2, 'note'), false],
    ['what it says it is doing', step(2, 'step'), false],
  ])('%s', (_what, candidate, proves) => {
    expect(isEvidence(candidate)).toBe(proves);
  });

  it('a reviewer also reads a check that did not hold', () => {
    expect(isReviewable(step(2, 'check', {}, 'failed'))).toBe(true);
    expect(isReviewable(step(2, 'note'))).toBe(false);
  });
});

describe('verdictOf', () => {
  it('is `passed` only with evidence, all of it this run\'s', () => {
    expect(verdictOf('passed', [2], new Set([2]))).toBe('passed');
    expect(verdictOf('passed', [], new Set([2]))).toBe('not_checked');
    expect(verdictOf('passed', [2, 99], new Set([2]))).toBe('not_checked');
    expect(verdictOf('failed', [], new Set())).toBe('failed');
  });
});

describe('the run as it is read', () => {
  const verdict = (children: RunRow[]) => toRunView(run(), children, NOW, 0).checks[0]!.verdict;

  it('a stored pass without evidence reads as not checked, however it got there', () => {
    expect(verdict([check('succeeded', [])])).toBe('not_checked');
    expect(verdict([check('succeeded', [2]), step(2, 'note')])).toBe('not_checked');
    expect(verdict([check('succeeded', [2]), { ...step(2, 'evidence'), parentRunId: 9 }])).toBe('not_checked');
    expect(verdict([check('succeeded', [2]), step(2, 'evidence')])).toBe('passed');
    expect(verdict([check('failed', [])])).toBe('failed');
    expect(verdict([check('queued', [])])).toBe('not_checked');
  });

  it('a run that stopped reporting is unresponsive, never still working', () => {
    const at = (ago: number) => toRunView(run({ status: 'running', updatedAt: new Date(NOW.getTime() - ago) }), [], NOW, 0).status;
    expect(at(RUN_SILENT_AFTER_MS)).toBe('running');
    expect(at(RUN_SILENT_AFTER_MS + 1)).toBe('unresponsive');
  });

  it('says who reported each step and never shows the host\'s event id', () => {
    const { steps } = toRunDetail(run(), [step(2, 'canvas', { wrote: true }), step(3, 'note')], NOW, 0);
    expect(steps.map(({ id, source, evidence }) => ({ id, source, evidence }))).toEqual([
      { id: 2, source: 'server', evidence: true }, { id: 3, source: 'host', evidence: false },
    ]);
    expect(steps[0]).not.toHaveProperty('eventId');
  });
});

it('boundedStep clips what a host may send', () => {
  const stored = boundedStep({ eventId: 'e', type: 'note', title: 'x'.repeat(900), detail: 'y'.repeat(9_000), objectIds: Array(80).fill('o') });
  expect(stored.title).toHaveLength(240);
  expect(stored.detail).toHaveLength(4_000);
  expect(stored.objectIds).toHaveLength(50);
});
