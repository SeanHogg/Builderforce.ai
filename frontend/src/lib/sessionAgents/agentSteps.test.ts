import { describe, expect, it } from 'vitest';
import { nextAction, shownVerdict, stepAt, type AgentFacts } from './agentSteps';
import { agentRun } from './sessionAgentTestkit';

const facts = (patch: Partial<AgentFacts> = {}): AgentFacts => ({
  hasInstructions: true, saved: true, saving: false, savedAt: '2026-01-01T00:00:00.000Z', run: null, starting: null, hosted: false, app: 'running', ...patch,
});
const check = { criterionId: 'c1', text: 'Done', verdict: 'passed' as const, reason: null, evidence: [1] };
const reviewed = { at: '2026-01-01T00:03:00.000Z', model: 'm2', problem: null };
/** What the button says while the step the work is at is on screen. */
const next = (patch: Partial<AgentFacts>) => nextAction(facts(patch), stepAt(facts(patch)));

describe('the next step', () => {
  it('goes from describing to saving to running', () => {
    expect(next({ hasInstructions: false, saved: false })).toBe('describe');
    expect(next({ saved: false })).toBe('save');
    expect(next({})).toBe('run');
  });

  it('says what running takes: an app to make, or one to start', () => {
    expect(next({ app: 'none' })).toBe('openApp');
    expect(next({ app: 'stopped' })).toBe('startApp');
    expect(next({ starting: 'app' })).toBe('startingApp');
    expect(next({ starting: 'run' })).toBe('starting');
  });

  it('follows an open run, and offers it again when it went silent', () => {
    expect(next({ run: agentRun() })).toBe('working');
    expect(nextAction(facts({ run: agentRun() }), 'describe')).toBe('watch');
    expect(next({ run: agentRun({ status: 'unresponsive' }) })).toBe('runAgain');
  });

  it('leads a finished run to its checked result', () => {
    const run = agentRun({ status: 'succeeded', checks: [check] });
    expect(nextAction(facts({ run }), 'watch')).toBe('seeResult');
    expect(next({ run, hosted: true })).toBe('checking');
    expect(next({ run })).toBe('check');
    expect(next({ run: { ...run, review: reviewed } })).toBe('runAgain');
    expect(next({ run: { ...run, review: { ...reviewed, problem: 'reviewer_unavailable' } } })).toBe('check');
    expect(next({ run: { ...run, checks: [] } })).toBe('addCriteria');
  });

  it('a run made before the last save is not the result of what is saved', () => {
    expect(next({ run: agentRun({ status: 'succeeded', checks: [check] }), savedAt: '2026-01-02T00:00:00.000Z' })).toBe('runAgain');
  });

  it('a failed run is run again rather than checked', () => {
    expect(next({ run: agentRun({ status: 'failed', checks: [check] }) })).toBe('runAgain');
  });
});

it('regression: a criterion without evidence never reads as passed', () => {
  expect(shownVerdict({ verdict: 'passed', evidence: [] })).toBe('not_checked');
  expect(shownVerdict({ verdict: 'passed', evidence: [4] })).toBe('passed');
  expect(shownVerdict({ verdict: 'failed', evidence: [] })).toBe('failed');
});
