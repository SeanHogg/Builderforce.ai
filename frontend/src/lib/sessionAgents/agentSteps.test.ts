import { describe, expect, it } from 'vitest';
import { nextAction, shownVerdict, stepAt, workStatus, type AgentFacts } from './agentSteps';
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

  it('regression: an app that can never run an agent is not offered to be started', () => {
    expect(next({ app: 'noPreview' })).toBe('cannotRun');
  });

  it('regression: a start that failed is what comes next, until its run works or what it was made from is changed', () => {
    const run = agentRun({ status: 'succeeded', checks: [check], review: reviewed });
    expect(stepAt(facts({ run, startFailed: true }))).toBe('run');
    expect(next({ run, startFailed: true, app: 'stopped' })).toBe('startApp');
    expect(stepAt(facts({ run: agentRun(), startFailed: true }))).toBe('watch');
    expect(stepAt(facts({ run, startFailed: true, saved: false }))).toBe('save');
  });

  it('regression: a result that is not stored is saved before anything else', () => {
    const run = agentRun({ status: 'unresponsive', checks: [check] });
    expect(next({ run, unsaved: 'failed' })).toBe('saveResult');
    expect(next({ run, unsaved: 'saving' })).toBe('savingResult');
    expect(nextAction(facts({ run, unsaved: 'failed' }), 'run')).toBe('runAgain');
  });

  it('regression: what waits is answered before the result counts, and a change after the check is checked again', () => {
    const run = agentRun({ status: 'succeeded', checks: [check], review: reviewed });
    expect(next({ run, waiting: 2 })).toBe('answer');
    expect(next({ run, changedSinceCheck: true })).toBe('check');
  });
});

describe('regression: how the work is going, in one word', () => {
  const done = agentRun({ status: 'succeeded', checks: [check], review: reviewed });
  it.each([
    ['nothing ran', {}, null],
    ['a start', { starting: 'app' }, 'starting'],
    ['an open run', { run: agentRun() }, 'running'],
    ['a silent run', { run: agentRun({ status: 'unresponsive' }) }, 'unresponsive'],
    ['a check on its way', { run: { ...done, review: null }, hosted: true }, 'checking'],
    ['every check passed', { run: done }, 'validated'],
    ['a check that failed', { run: { ...done, checks: [check, { ...check, verdict: 'failed' }] } }, 'rejected'],
    ['a pass without evidence', { run: { ...done, checks: [{ ...check, evidence: [] }] } }, 'unvalidated'],
    ['nothing to check', { run: { ...done, checks: [] } }, 'unvalidated'],
    ['a failed run', { run: { ...done, status: 'failed' } }, 'failed'],
    ['a stopped run', { run: { ...done, status: 'cancelled' } }, 'cancelled'],
    ['a run from before the last save', { run: done, savedAt: '2026-01-02T00:00:00.000Z' }, null],
    ['unsaved changes after a run', { run: done, saved: false }, null],
    ['a start that failed after a validated run', { run: done, startFailed: true }, 'notStarted'],
    ['a result that is not stored', { run: agentRun({ status: 'unresponsive' }), unsaved: 'failed' }, 'unsaved'],
    ['changes nobody answered yet', { run: done, waiting: 1 }, 'waiting'],
    ['not knowing whether changes wait', { run: done, waiting: null }, 'unvalidated'],
    ['a change after the check',{ run: done, changedSinceCheck: true }, 'unvalidated'],
  ] as [string, Partial<AgentFacts>, ReturnType<typeof workStatus>][])('%s', (_case, patch, status) => {
    expect(workStatus(facts(patch))).toBe(status);
  });
});

it('regression: a criterion without evidence never reads as passed', () => {
  expect(shownVerdict({ verdict: 'passed', evidence: [] })).toBe('not_checked');
  expect(shownVerdict({ verdict: 'passed', evidence: [4] })).toBe('passed');
  expect(shownVerdict({ verdict: 'failed', evidence: [] })).toBe('failed');
});
