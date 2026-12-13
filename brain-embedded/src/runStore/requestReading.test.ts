import { describe, expect, it, vi } from 'vitest';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import type { RunCell } from './runCell';
import { resolveContinuation } from '@builderforce/agent-stall';
import { markPersonTurn } from './chatAsks';
import { latestRequestContext, readRequest } from './requestReading';

const pushed: Array<{ label: string; args?: unknown; result?: unknown }> = [];
vi.mock('./runCells', () => ({
  nowIso: () => '2026-01-01T00:00:00.000Z',
  pushTrace: (_c: unknown, ev: { label: string; args?: unknown; result?: unknown }) => {
    pushed.push(ev);
  },
}));

const cell = {} as RunCell;
const person = (content: string): ChatCompletionMessage => markPersonTurn({ role: 'user', content });
const bot = (content: string): ChatCompletionMessage => ({ role: 'assistant', content });

const FEATURE_ASK = 'We want add A NEW tab for Agents with an Auto Flow default that coordinates the other agents.';
// A review/plan that promises nothing (no "I'll …", no deferral).
const PLAN = 'Here is how the two agents execute and coordinate. The tab would list installed agents and route work.';

describe('readRequest', () => {
  it('regression: "implement" after a plan that promises nothing resolves the continuation and anchors to the earlier ask', () => {
    pushed.length = 0;
    const r = readRequest(cell, [person(FEATURE_ASK), bot(PLAN), person('implement')], 'agent');
    expect(r.userRequest).toBe('implement');
    expect(r.directives.length).toBeGreaterThanOrEqual(2);
    const anchor = r.directives.find((d) => d.startsWith('THE REQUEST THIS CONTINUES'));
    expect(anchor).toBeDefined();
    expect(anchor).toContain(FEATURE_ASK);
    expect(r.goal).toContain(FEATURE_ASK);
    const step = pushed.find((e) => e.label === 'turn.continuation_resolved');
    expect(step?.args).toEqual({ anchoredTo: FEATURE_ASK.slice(0, 200) });
  });

  it('regression: "implement" is still a change request', () => {
    const r = readRequest(cell, [person(FEATURE_ASK), bot(PLAN), person('implement')], 'agent');
    expect(r.goal).not.toBe('implement');
  });

  it('a non-continuation request carries no continuation directive and its goal is unchanged', () => {
    pushed.length = 0;
    const r = readRequest(cell, [person('Explain the router'), bot(PLAN), person('What does the cache do?')], 'agent');
    expect(r.directives).toEqual([]);
    expect(r.goal).toBe('What does the cache do?');
    expect(pushed).toEqual([]);
  });

  it('regression: "yes" to an offer to show something does not re-target the run to an earlier ask', () => {
    pushed.length = 0;
    const r = readRequest(cell, [person(FEATURE_ASK), bot('Want me to show the summary?'), person('yes')], 'agent');
    expect(r.directives.some((d) => d.startsWith('THE REQUEST THIS CONTINUES'))).toBe(false);
    expect(r.goal).not.toContain('carry the request above out');
    expect(pushed).toEqual([]);
  });

  it('a "yes" to a reply that promised unfinished work anchors to the earlier change ask', () => {
    const r = readRequest(cell, [person(FEATURE_ASK), bot('Nothing has been changed yet — say the word and I will apply it.'), person('yes')], 'agent');
    expect(r.goal).toContain(FEATURE_ASK);
  });

  it('regression: the VSIX context pack and the run goal anchor the same turn identically', () => {
    for (const [reply, turn] of [[PLAN, 'implement'], ['Want me to show the summary?', 'yes'], ['I will apply it next turn.', 'yes']] as const) {
      const r = readRequest(cell, [person(FEATURE_ASK), bot(reply), person(turn)], 'agent');
      const shared = resolveContinuation({ latest: turn, priorAsks: [FEATURE_ASK], previousAssistantText: reply });
      if (shared.anchored) expect(r.goal).toBe(shared.request);
      else expect(r.goal.includes('carry the request above out')).toBe(false);
    }
  });

  it('a continuation with no earlier person ask resolves without an anchor', () => {
    const r = readRequest(cell, [bot(PLAN), person('go')], 'agent');
    expect(r.directives.some((d) => d.startsWith('THE REQUEST THIS CONTINUES'))).toBe(false);
    expect(r.directives.length).toBe(1);
  });
});

describe('readRequest — the continuation trace says what happened', () => {
  it('regression: a go-ahead after a reply that promised nothing does not claim an unfinished proposal', () => {
    pushed.length = 0;
    readRequest(cell, [person(FEATURE_ASK), bot(PLAN), person('implement')], 'agent');
    const text = String(pushed.find((e) => e.label === 'turn.continuation_resolved' && 'result' in e)?.result);
    expect(text).toContain('promised no unfinished work');
    expect(text).not.toContain("unfinished proposal");
  });

  it('regression: an affirmation after a reply that promised work names the unfinished proposal', () => {
    pushed.length = 0;
    readRequest(cell, [person(FEATURE_ASK), bot('I will apply it next turn.'), person('yes')], 'agent');
    const text = String(pushed.find((e) => e.label === 'turn.continuation_resolved' && 'result' in e)?.result);
    expect(text).toContain('unfinished proposal');
  });
});

describe('latestRequestContext', () => {
  it('regression: reads the reply above the LATEST user turn, and is what readRequest hands every run-side classifier', () => {
    const convo = [person(FEATURE_ASK), bot('I will apply it next turn.'), person('yes')];
    expect(latestRequestContext(convo).previousOffersWork).toBe(true);
    expect(readRequest(cell, convo, 'agent').requestContext).toEqual(latestRequestContext(convo));
    expect(latestRequestContext([person(FEATURE_ASK), bot('In ChatScroller.tsx.'), person('ok')]).previousOffersWork).toBe(false);
  });
});
