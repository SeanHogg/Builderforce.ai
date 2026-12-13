import { describe, expect, it } from 'vitest';
import { anchorContinuation, resolveContinuation } from './continuationAnchor.js';
import { isAffirmationText, isContinuationText } from './classifyRequest.js';

describe('regression: bare "ok" acknowledgement', () => {
  it('regression: "ok" alone is a continuation and an affirmation', () => {
    expect(isContinuationText('ok')).toBe(true);
    expect(isContinuationText('okay.')).toBe(true);
    expect(isAffirmationText('ok')).toBe(true);
  });
  it('regression: "ok" after a proposal anchors to the most recent real ask', () => {
    const r = resolveContinuation({ latest: 'ok', priorAsks: ['Add an Agents tab'], previousAssistantText: 'Say the word and I will apply it.' });
    expect(r.anchored).toBe(true);
    expect(r.anchor).toBe('Add an Agents tab');
  });
});

describe('anchorContinuation', () => {
  it('regression: "implement" anchors to the real earlier ask', () => {
    const r = anchorContinuation('implement', ['Add a new Agents tab with Auto Flow']);
    expect(r.anchored).toBe(true);
    expect(r.prior).toBe('Add a new Agents tab with Auto Flow');
    expect(r.request).toContain('Add a new Agents tab with Auto Flow');
    expect(r.request).toContain('"implement"');
  });

  it('chained continuations anchor to the real ask, skipping other continuations', () => {
    const r = anchorContinuation('implement', ['Add an Agents tab', 'go', 'yes']);
    expect(r.anchored).toBe(true);
    expect(r.prior).toBe('Add an Agents tab');
  });

  it('uses the most recent real ask', () => {
    const r = anchorContinuation('go', ['first ask', 'second ask', 'ok']);
    expect(r.prior).toBe('second ask');
  });

  it('a non-continuation latest is left alone', () => {
    const r = anchorContinuation('fix the login redirect', ['something']);
    expect(r).toEqual({ anchored: false, request: 'fix the login redirect' });
  });

  it('no prior real ask means not anchored', () => {
    expect(anchorContinuation('implement', [])).toEqual({ anchored: false, request: 'implement' });
    expect(anchorContinuation('implement', ['', '  ', 'go']).anchored).toBe(false);
  });

  it('clamps a long prior ask', () => {
    const r = anchorContinuation('implement', ['x'.repeat(5000)]);
    expect(r.prior!.length).toBeLessThanOrEqual(2001);
  });
});

describe('resolveContinuation', () => {
  const ask = 'Add a new Agents tab with Auto Flow';

  it('regression: "yes" to an offer to show something does not re-target the run to an earlier ask', () => {
    const r = resolveContinuation({ latest: 'yes', priorAsks: [ask], previousAssistantText: 'Want me to show the summary?' });
    expect(r.anchored).toBe(false);
    expect(r.kind).toBe('none');
    expect(r.request).toBe('yes');
  });

  it('a "yes" to a reply that promised unfinished work anchors to a change ask', () => {
    const r = resolveContinuation({ latest: 'yes', priorAsks: [ask], previousAssistantText: 'Nothing has been changed yet — say the word and I will apply it.' });
    expect(r.anchored).toBe(true);
    expect(r.kind).toBe('affirmation');
    expect(r.anchor).toBe(ask);
  });

  it('a promised-work "yes" does not anchor to an earlier ask that is a question', () => {
    const r = resolveContinuation({ latest: 'yes', priorAsks: ['How does the router pick a model?'], previousAssistantText: 'Say the word and I will apply it.' });
    expect(r.anchored).toBe(false);
  });

  it('regression: "implement" after a plan still anchors', () => {
    const r = resolveContinuation({ latest: 'implement', priorAsks: ['Review the plan for the Agents tab'], previousAssistantText: 'Here is the plan.' });
    expect(r.anchored).toBe(true);
    expect(r.kind).toBe('imperative');
    expect(r.anchor).toBe('Review the plan for the Agents tab');
  });

  it('imperative go-ahead words anchor without any promise in the reply', () => {
    for (const w of ['go ahead', 'build it', 'do it', 'start', 'execute', 'make it happen']) {
      expect(resolveContinuation({ latest: w, priorAsks: [ask], previousAssistantText: 'Done reading.' }).anchored).toBe(true);
    }
  });

  it('regression: a bare "Fix" with no earlier ask after a completed reply is a new request, not a continuation', () => {
    const r = resolveContinuation({ latest: 'Fix', priorAsks: [], previousAssistantText: 'Done — the cap is now min(56vh, 480px) and the tests pass.' });
    expect(r.kind).toBe('none');
    expect(r.anchored).toBe(false);
  });

  it('a bare "go" with no earlier ask after a plan that promises nothing (but reports nothing done) stays an imperative continuation', () => {
    const r = resolveContinuation({ latest: 'go', priorAsks: [], previousAssistantText: 'Here is how the two agents coordinate.' });
    expect(r.kind).toBe('imperative');
  });

  it('a bare "Fix" with no earlier ask after an unfinished proposal stays an imperative continuation', () => {
    const r = resolveContinuation({ latest: 'Fix', priorAsks: [], previousAssistantText: 'The fix is a one-line change. Say the word and I will apply it.' });
    expect(r.kind).toBe('imperative');
  });

  it('a non-continuation is none', () => {
    expect(resolveContinuation({ latest: 'fix the login redirect', priorAsks: [ask] }).kind).toBe('none');
  });
});
