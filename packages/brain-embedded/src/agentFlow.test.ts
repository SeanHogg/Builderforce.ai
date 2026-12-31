import { describe, expect, it } from 'vitest';
import {
  AUTO_FLOW_PREFERENCE,
  DEFAULT_AGENT_FLOW,
  isCloneReviewer,
  normalizeAgentFlow,
  pinAgentRole,
  pinRoleModel,
  planAgentFlow,
  setAgentAllowed,
  type AgentFlowPlan,
  type AgentFlowPolicy,
} from './agentFlow';
import type { LocalAgentOption } from './localAgents';

const agent = (id: string, available = true, label = id): LocalAgentOption => ({ id, label, available, ...(available ? {} : { detail: 'Not installed' }) });
const BF = agent('builderforce', true, 'BuilderForce runtime');
const CLAUDE = agent('claude-code', true, 'Claude Code');
const CODEX = agent('codex', true, 'Codex');
const KIMI = agent('kimi', true, 'Kimi');
const manual = (extra: Partial<AgentFlowPolicy>): AgentFlowPolicy => ({ mode: 'manual', disabled: [], ...extra });
const PAID = 'paid' as const;
const FREE = 'free' as const;
const OUT = 'signedOut' as const;
/** `executor -> reviewer` ids of a plan. */
const pair = (plan: AgentFlowPlan) => [plan.executor.agent, plan.reviewer?.agent ?? null];
const GPT = { mode: 'model', model: 'gpt-x' } as const;

describe('DEFAULT_AGENT_FLOW', () => {
  it('is Auto Flow with nothing excluded', () => {
    expect(DEFAULT_AGENT_FLOW).toEqual({ mode: 'auto', disabled: [] });
  });
});

describe('planAgentFlow (auto)', () => {
  it('uses the preferred ready agent to execute and a different ready agent to review', () => {
    const plan = planAgentFlow([BF, CODEX, CLAUDE], DEFAULT_AGENT_FLOW);
    expect(plan).toMatchObject({ mode: 'auto', coordinator: 'builderforce', reasons: [] });
    expect(pair(plan)).toEqual(['claude-code', 'codex']);
    expect(plan.roster.map((a) => a.id)).toEqual(['claude-code', 'codex']);
  });

  it('follows the preference order data, not the order the host listed the agents', () => {
    expect(AUTO_FLOW_PREFERENCE[0]).toBe('claude-code');
    expect(pair(planAgentFlow([KIMI, CODEX], DEFAULT_AGENT_FLOW))).toEqual(['codex', 'kimi']);
  });

  it('ranks an unknown (custom) agent after the catalog agents, keeping the host order among unknowns', () => {
    const plan = planAgentFlow([agent('zed'), agent('acme'), KIMI], DEFAULT_AGENT_FLOW);
    expect(plan.roster.map((a) => a.id)).toEqual(['kimi', 'zed', 'acme']);
    expect(pair(plan)).toEqual(['kimi', 'zed']);
  });

  it('skips agents that are not ready', () => {
    const plan = planAgentFlow([agent('claude-code', false), CODEX], DEFAULT_AGENT_FLOW);
    expect(plan.executor.agent).toBe('codex');
    expect(plan.roster.map((a) => a.id)).toEqual(['codex']);
  });

  it('leaves out an agent the person excluded', () => {
    const plan = planAgentFlow([CLAUDE, CODEX, KIMI], { mode: 'auto', disabled: ['claude-code'] });
    expect(pair(plan)).toEqual(['codex', 'kimi']);
    expect(plan.roster.map((a) => a.id)).toEqual(['codex', 'kimi']);
  });

  it('never makes the reviewer the executor', () => {
    for (const set of [[CLAUDE], [CLAUDE, CODEX], [CLAUDE, CODEX, KIMI], [BF], [BF, CLAUDE]]) {
      const plan = planAgentFlow(set, DEFAULT_AGENT_FLOW);
      expect(plan.reviewer?.agent).not.toBe(plan.executor.agent);
    }
  });

  it('never makes the reviewer the executor, except the marked clone a manual reviewer-model pin produces', () => {
    for (const set of [[], [CLAUDE], [CLAUDE, CODEX]]) {
      const plan = planAgentFlow(set, manual({ reviewerModel: GPT }), PAID);
      if (plan.reviewer?.agent === plan.executor.agent) expect(plan.reviewer).toMatchObject({ clone: true });
      else expect(plan.reviewer?.clone).toBeUndefined();
    }
    const clone = planAgentFlow([], manual({ reviewerModel: GPT }), PAID);
    expect(clone.reviewer).toEqual({ agent: 'builderforce', model: GPT, clone: true });
  });

  it('on a single-agent machine the one agent executes and BuilderForce reviews', () => {
    expect(pair(planAgentFlow([BF, CLAUDE], DEFAULT_AGENT_FLOW))).toEqual(['claude-code', 'builderforce']);
  });

  it('with no agent installed BuilderForce executes and reviews as an independent clone (reviewer null)', () => {
    const plan = planAgentFlow([BF, agent('claude-code', false), agent('codex', false)], DEFAULT_AGENT_FLOW);
    expect(plan).toMatchObject({ reviewer: null, roster: [] });
    expect(plan.executor.agent).toBe('builderforce');
    expect(pair(planAgentFlow([], DEFAULT_AGENT_FLOW))).toEqual(['builderforce', null]);
  });

  it('with every agent excluded falls back to BuilderForce alone', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], { mode: 'auto', disabled: ['claude-code', 'codex'] });
    expect(pair(plan)).toEqual(['builderforce', null]);
    expect(plan.roster).toEqual([]);
  });

  it('never lists BuilderForce in the roster', () => {
    expect(planAgentFlow([BF, CLAUDE], DEFAULT_AGENT_FLOW).roster.map((a) => a.id)).not.toContain('builderforce');
  });

  it('ignores manual pins (agents and models) while in auto mode', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], { mode: 'auto', disabled: [], executor: 'codex', reviewer: 'claude-code' });
    expect(pair(plan)).toEqual(['claude-code', 'codex']);
    const bf = planAgentFlow([], { mode: 'auto', disabled: [], executorModel: GPT }, PAID);
    expect(bf.executor.model).toEqual({ mode: 'auto' });
  });
});

describe('planAgentFlow (role models)', () => {
  it('gives a local CLI agent its own model and never the pool', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], DEFAULT_AGENT_FLOW, PAID);
    expect(plan.executor.model).toBe('agent-own');
    expect(plan.reviewer?.model).toBe('agent-own');
  });

  it('gives a BuilderForce role the routed pool (auto) by default', () => {
    const plan = planAgentFlow([CLAUDE], DEFAULT_AGENT_FLOW);
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: { mode: 'auto' } });
  });

  it('honours a pinned model for a BuilderForce role when the viewer may choose', () => {
    const plan = planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: GPT }), PAID);
    expect(plan.executor).toEqual({ agent: 'builderforce', model: GPT });
    expect(plan.reasons).toEqual([]);
  });

  it('refuses a free viewer a pool model pin but honours a local/ pin and BYO', () => {
    const local = { mode: 'model', model: 'local/kimi-code/k2' } as const;
    expect(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: local }), FREE).executor.model).toEqual(local);
    expect(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: { mode: 'byo_pool' } }), FREE).executor.model).toEqual({ mode: 'byo_pool' });
  });

  it('regression: signed out never resolves a BuilderForce role to the Builderforce pool', () => {
    for (const policy of [DEFAULT_AGENT_FLOW, manual({ executor: 'builderforce', executorModel: GPT }), manual({ executor: 'builderforce', executorModel: { mode: 'byo_pool' } })]) {
      const plan = planAgentFlow([], policy, OUT);
      expect(plan.executor).toEqual({ agent: 'builderforce', model: 'none' });
      expect(plan.reasons.length).toBeGreaterThan(0);
      expect(plan.reviewDistinctModel).toBe(false);
    }
    expect(planAgentFlow([CLAUDE], DEFAULT_AGENT_FLOW, OUT).reviewer).toEqual({ agent: 'builderforce', model: 'none' });
  });

  it('signed out may still run BuilderForce on a pinned local/ model, and installed agents on their own', () => {
    const local = { mode: 'model', model: 'local/bfi/bonsai' } as const;
    expect(planAgentFlow([], manual({ executor: 'builderforce', executorModel: local }), OUT).executor.model).toEqual(local);
    expect(planAgentFlow([CLAUDE, CODEX], DEFAULT_AGENT_FLOW, OUT).executor).toEqual({ agent: 'claude-code', model: 'agent-own' });
  });

  it('falls back to auto with a reason when the viewer cannot choose a model', () => {
    const plan = planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: GPT }), FREE);
    expect(plan.executor.model).toEqual({ mode: 'auto' });
    expect(plan.reasons).toHaveLength(1);
    expect(plan.reasons[0]).toContain('cannot use the model');
  });

  it('defaults the tier to free, which cannot pin a pool model', () => {
    const plan = planAgentFlow([CLAUDE], manual({ reviewer: 'builderforce', reviewerModel: GPT }));
    expect(plan.reviewer?.model).toEqual({ mode: 'auto' });
  });

  it('regression: a free viewer keeps a pin on a model their connected account serves', () => {
    const own = { mode: 'model', model: 'claude-sonnet-5-5' } as const;
    const byoIds = new Set(['claude-sonnet-5-5']);
    expect(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: own }), FREE, byoIds).executor.model).toEqual(own);
    expect(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', executorModel: own }), FREE).executor.model).toEqual({ mode: 'auto' });
  });

  it('ignores a model pin for a role a local agent holds', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], manual({ executor: 'codex', executorModel: GPT }), PAID);
    expect(plan.executor).toEqual({ agent: 'codex', model: 'agent-own' });
  });

  it('flags a distinct-model review when BuilderForce holds both roles (reviewer is its clone)', () => {
    const plan = planAgentFlow([], DEFAULT_AGENT_FLOW);
    expect(plan.reviewDistinctModel).toBe(true);
  });

  it('does not flag it when a local agent holds either role', () => {
    expect(planAgentFlow([CLAUDE], DEFAULT_AGENT_FLOW).reviewDistinctModel).toBe(false);
    expect(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', reviewer: 'claude-code' })).reviewDistinctModel).toBe(false);
  });
});

describe('planAgentFlow (manual)', () => {
  it('honours a ready executor and a different ready reviewer', () => {
    const plan = planAgentFlow([CLAUDE, CODEX, KIMI], manual({ executor: 'codex', reviewer: 'kimi' }));
    expect(plan).toMatchObject({ mode: 'manual', reasons: [] });
    expect(pair(plan)).toEqual(['codex', 'kimi']);
  });

  it('lets BuilderForce itself be pinned as executor or reviewer', () => {
    expect(pair(planAgentFlow([CLAUDE], manual({ executor: 'builderforce', reviewer: 'claude-code' })))).toEqual(['builderforce', 'claude-code']);
    expect(planAgentFlow([CLAUDE], manual({ executor: 'claude-code', reviewer: 'builderforce' })).reviewer?.agent).toBe('builderforce');
  });

  it('honours a pin even for an agent Auto Flow excluded', () => {
    expect(planAgentFlow([CLAUDE, CODEX], manual({ disabled: ['codex'], executor: 'codex' })).executor.agent).toBe('codex');
  });

  it('falls back to auto for an executor pin that is not ready, and says why', () => {
    const plan = planAgentFlow([CLAUDE, agent('codex', false, 'Codex')], manual({ executor: 'codex' }));
    expect(plan.executor.agent).toBe('claude-code');
    expect(plan.reasons).toHaveLength(1);
    expect(plan.reasons[0]).toContain('Codex is not ready');
  });

  it('falls back to auto for a reviewer pin that is not ready, and says why', () => {
    const plan = planAgentFlow([CLAUDE, CODEX, agent('kimi', false, 'Kimi')], manual({ executor: 'claude-code', reviewer: 'kimi' }));
    expect(pair(plan)).toEqual(['claude-code', 'codex']);
    expect(plan.reasons[0]).toContain('Kimi is not ready');
  });

  it('treats a pin for an agent the host no longer lists as not ready', () => {
    const plan = planAgentFlow([CLAUDE], manual({ executor: 'gone' }));
    expect(plan.executor.agent).toBe('claude-code');
    expect(plan.reasons).toHaveLength(1);
  });

  it('refuses a reviewer equal to the executor', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], manual({ executor: 'codex', reviewer: 'codex' }));
    expect(pair(plan)).toEqual(['codex', 'claude-code']);
    expect(plan.reasons).toHaveLength(1);
  });

  it('chooses the reviewer automatically when only the executor is pinned', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], manual({ executor: 'codex' }));
    expect(pair(plan)).toEqual(['codex', 'claude-code']);
    expect(plan.reasons).toEqual([]);
  });

  it('chooses the executor automatically when only the reviewer is pinned', () => {
    const plan = planAgentFlow([CLAUDE, CODEX], manual({ reviewer: 'claude-code' }));
    expect(pair(plan)).toEqual(['claude-code', 'codex']);
    expect(plan.reasons).toHaveLength(1);
  });

  it('with no pins behaves like auto', () => {
    const auto = planAgentFlow([CLAUDE, CODEX], DEFAULT_AGENT_FLOW);
    const man = planAgentFlow([CLAUDE, CODEX], manual({}));
    expect({ ...man, mode: 'auto' }).toEqual(auto);
  });
});

describe('normalizeAgentFlow', () => {
  it('returns the default for garbage', () => {
    for (const raw of [undefined, null, 5, 'manual', [], true]) expect(normalizeAgentFlow(raw)).toEqual(DEFAULT_AGENT_FLOW);
  });

  it('never returns the shared default object', () => {
    const out = normalizeAgentFlow(null);
    out.disabled.push('x');
    expect(DEFAULT_AGENT_FLOW.disabled).toEqual([]);
  });

  it('reads a well-formed policy', () => {
    expect(normalizeAgentFlow({ mode: 'manual', disabled: ['kimi'], executor: 'codex', reviewer: 'claude-code' }))
      .toEqual({ mode: 'manual', disabled: ['kimi'], executor: 'codex', reviewer: 'claude-code' });
  });

  it('coerces an unknown mode to auto and drops non-string / blank / duplicate ids', () => {
    expect(normalizeAgentFlow({ mode: 'turbo', disabled: ['a', 'a', ' b ', '', 3, null], executor: 7, reviewer: '  ' }))
      .toEqual({ mode: 'auto', disabled: ['a', 'b'] });
  });

  it('drops a reviewer that equals the executor', () => {
    expect(normalizeAgentFlow({ mode: 'manual', executor: 'codex', reviewer: 'codex' })).toEqual({ mode: 'manual', disabled: [], executor: 'codex' });
  });

  it('tolerates a non-array disabled', () => {
    expect(normalizeAgentFlow({ disabled: 'kimi' })).toEqual(DEFAULT_AGENT_FLOW);
  });

  it('keeps a model pin for a BuilderForce (or not yet pinned) role', () => {
    expect(normalizeAgentFlow({ mode: 'manual', executor: 'builderforce', executorModel: GPT, reviewerModel: { mode: 'byo_pool' } }))
      .toEqual({ mode: 'manual', disabled: [], executor: 'builderforce', executorModel: GPT, reviewerModel: { mode: 'byo_pool' } });
  });

  it('drops a model pin for a role a local agent holds', () => {
    expect(normalizeAgentFlow({ mode: 'manual', executor: 'codex', reviewer: 'claude-code', executorModel: GPT, reviewerModel: GPT }))
      .toEqual({ mode: 'manual', disabled: [], executor: 'codex', reviewer: 'claude-code' });
  });

  it('drops auto / malformed model selections (absent already means auto)', () => {
    expect(normalizeAgentFlow({ executorModel: { mode: 'auto' }, reviewerModel: { mode: 'model' } })).toEqual(DEFAULT_AGENT_FLOW);
    expect(normalizeAgentFlow({ executorModel: 'gpt-x' })).toEqual(DEFAULT_AGENT_FLOW);
    expect(normalizeAgentFlow({ executorModel: { mode: 'model', model: 5 } })).toEqual(DEFAULT_AGENT_FLOW);
  });
});

describe('setAgentAllowed', () => {
  it('adds an excluded agent once and removes it when allowed again', () => {
    const off = setAgentAllowed(DEFAULT_AGENT_FLOW, 'codex', false);
    expect(off.disabled).toEqual(['codex']);
    expect(setAgentAllowed(off, 'codex', false).disabled).toEqual(['codex']);
    expect(setAgentAllowed(off, 'codex', true).disabled).toEqual([]);
  });

  it('does not mutate the policy it was given', () => {
    setAgentAllowed(DEFAULT_AGENT_FLOW, 'codex', false);
    expect(DEFAULT_AGENT_FLOW.disabled).toEqual([]);
  });
});

describe('pinAgentRole', () => {
  const agents = [CLAUDE, CODEX, KIMI];
  it('pins one role and switches to manual', () => {
    const plan = planAgentFlow(agents, DEFAULT_AGENT_FLOW);
    expect(pinAgentRole(DEFAULT_AGENT_FLOW, plan, 'executor', 'kimi')).toEqual({ mode: 'manual', disabled: [], executor: 'kimi' });
  });

  it('swaps the roles when the executor is chosen as reviewer', () => {
    const policy = manual({ executor: 'claude-code', reviewer: 'codex' });
    const next = pinAgentRole(policy, planAgentFlow(agents, policy), 'reviewer', 'claude-code');
    expect(next).toMatchObject({ executor: 'codex', reviewer: 'claude-code' });
    const plan = planAgentFlow(agents, next);
    expect(pair(plan)).toEqual(['codex', 'claude-code']);
    expect(plan.reasons).toEqual([]);
  });

  it('swaps the roles when the reviewer is chosen as executor', () => {
    const policy = manual({ executor: 'claude-code', reviewer: 'codex' });
    expect(pinAgentRole(policy, planAgentFlow(agents, policy), 'executor', 'codex')).toMatchObject({ executor: 'codex', reviewer: 'claude-code' });
  });

  it("swaps against the PLAN's roles when the policy had no pins (auto-resolved)", () => {
    const plan = planAgentFlow(agents, DEFAULT_AGENT_FLOW); // claude-code -> codex
    expect(pinAgentRole(DEFAULT_AGENT_FLOW, plan, 'executor', 'codex')).toMatchObject({ mode: 'manual', executor: 'codex', reviewer: 'claude-code' });
  });

  it('drops a stale pin of the same agent in the other role', () => {
    const next = pinAgentRole(manual({ reviewer: 'kimi' }), { executor: { agent: 'claude-code', model: 'agent-own' }, reviewer: { agent: 'codex', model: 'agent-own' } }, 'executor', 'kimi');
    expect(next.executor).toBe('kimi');
    expect(next.reviewer).toBeUndefined();
  });

  it('drops the role\'s model pin when the role goes to a local agent', () => {
    const policy = manual({ executor: 'builderforce', executorModel: GPT });
    const next = pinAgentRole(policy, planAgentFlow(agents, policy, PAID), 'executor', 'codex');
    expect(next.executor).toBe('codex');
    expect(next.executorModel).toBeUndefined();
  });

  it('moves a BuilderForce model pin with BuilderForce when the roles swap', () => {
    const policy = manual({ executor: 'builderforce', executorModel: GPT, reviewer: 'claude-code' });
    const next = pinAgentRole(policy, planAgentFlow(agents, policy, PAID), 'reviewer', 'builderforce');
    expect(next).toMatchObject({ executor: 'claude-code', reviewer: 'builderforce', reviewerModel: GPT });
    expect(next.executorModel).toBeUndefined();
  });

  it('never produces a policy whose reviewer equals its executor', () => {
    for (const role of ['executor', 'reviewer'] as const) {
      for (const id of ['claude-code', 'codex', 'kimi', 'builderforce']) {
        const policy = manual({ executor: 'claude-code', reviewer: 'codex' });
        const next = pinAgentRole(policy, planAgentFlow(agents, policy), role, id);
        expect(next.executor === undefined || next.executor !== next.reviewer).toBe(true);
      }
    }
  });
});

describe('pinRoleModel', () => {
  it('pins a model for a role and switches to manual', () => {
    expect(pinRoleModel(DEFAULT_AGENT_FLOW, 'reviewer', GPT)).toEqual({ mode: 'manual', disabled: [], reviewerModel: GPT });
  });

  it('clears the pin for auto', () => {
    const pinned = pinRoleModel(DEFAULT_AGENT_FLOW, 'executor', GPT);
    expect(pinRoleModel(pinned, 'executor', { mode: 'auto' }).executorModel).toBeUndefined();
  });
});

describe('pinRoleModel for a role BuilderForce holds as the fallback of an agent that is not ready', () => {
  const CLAUDE_OFF = agent('claude-code', false, 'Claude Code');
  const CODEX_OFF = agent('codex', false, 'Codex');
  const OTHER = { mode: 'model', model: 'other-x' } as const;
  /** What a host does with a pick: store it, read it back through normalize, plan from that. */
  const reread = (policy: AgentFlowPolicy) => normalizeAgentFlow(JSON.parse(JSON.stringify(policy)));

  it('regression: an executor model picked while the pinned executor is not ready is kept, with the reviewer pinned to BuilderForce', () => {
    const before = manual({ executor: 'claude-code', reviewer: 'builderforce', reviewerModel: OTHER });
    expect(planAgentFlow([CLAUDE_OFF], before, PAID).executor.agent).toBe('builderforce');
    const policy = reread(pinRoleModel(before, 'executor', GPT));
    expect(policy).toEqual({ mode: 'manual', disabled: [], executor: 'builderforce', executorModel: GPT, reviewerModel: OTHER });
    const plan = planAgentFlow([CLAUDE_OFF], policy, PAID);
    expect(plan.executor).toEqual({ agent: 'builderforce', model: GPT });
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: OTHER, clone: true });
    expect(plan.reasons).toEqual([]);
  });

  it('regression: a reviewer model picked while the pinned reviewer is not ready is kept on the clone when BuilderForce executes', () => {
    const before = manual({ executor: 'builderforce', executorModel: OTHER, reviewer: 'codex' });
    const policy = reread(pinRoleModel(before, 'reviewer', GPT));
    expect(policy).toEqual({ mode: 'manual', disabled: [], executor: 'builderforce', executorModel: OTHER, reviewerModel: GPT });
    const plan = planAgentFlow([CODEX_OFF], policy, PAID);
    expect(plan.executor).toEqual({ agent: 'builderforce', model: OTHER });
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: GPT, clone: true });
  });

  it('regression: a reviewer model picked for the fallback is kept when an installed agent executes', () => {
    const before = manual({ executor: 'claude-code', reviewer: 'codex' });
    expect(pair(planAgentFlow([CLAUDE, CODEX_OFF], before, PAID))).toEqual(['claude-code', 'builderforce']);
    const policy = reread(pinRoleModel(before, 'reviewer', GPT));
    expect(policy).toEqual({ mode: 'manual', disabled: [], executor: 'claude-code', reviewer: 'builderforce', reviewerModel: GPT });
    const plan = planAgentFlow([CLAUDE, CODEX_OFF], policy, PAID);
    expect(plan.executor.agent).toBe('claude-code');
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: GPT });
  });

  it('regression: with both pinned agents not ready, a model picked for each role in turn is kept', () => {
    const agents = [CLAUDE_OFF, CODEX_OFF];
    const first = reread(pinRoleModel(manual({ executor: 'claude-code', reviewer: 'codex' }), 'executor', GPT));
    expect(first).toMatchObject({ executor: 'builderforce', executorModel: GPT, reviewer: 'codex' });
    const plan = planAgentFlow(agents, reread(pinRoleModel(first, 'reviewer', OTHER)), PAID);
    expect(plan.executor).toEqual({ agent: 'builderforce', model: GPT });
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: OTHER, clone: true });
  });

  it('regression: an auto pick stores no model, so the pinned agent keeps the role for when it is ready again', () => {
    const before = manual({ executor: 'claude-code', reviewer: 'builderforce' });
    const policy = reread(pinRoleModel(before, 'executor', { mode: 'auto' }));
    expect(policy).toEqual(before);
    expect(planAgentFlow([CLAUDE_OFF], policy, PAID).executor).toEqual({ agent: 'builderforce', model: { mode: 'auto' } });
    expect(planAgentFlow([CLAUDE], policy, PAID).executor).toEqual({ agent: 'claude-code', model: 'agent-own' });
  });

  it('does not mutate the policy it was given', () => {
    const before = manual({ executor: 'claude-code', reviewer: 'builderforce' });
    pinRoleModel(before, 'executor', GPT);
    expect(before).toEqual(manual({ executor: 'claude-code', reviewer: 'builderforce' }));
  });
});

describe('a reviewer model pin when BuilderForce executes', () => {
  it('regression: the pin of a reviewer clone is kept (no separate reviewer agent), not dropped', () => {
    const plan = planAgentFlow([], pinRoleModel(DEFAULT_AGENT_FLOW, 'reviewer', GPT), PAID);
    expect(plan.executor.agent).toBe('builderforce');
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: GPT, clone: true });
  });

  it('regression: a reviewer pinned to builderforce with BuilderForce executing keeps its model pin', () => {
    const plan = planAgentFlow([], manual({ reviewer: 'builderforce', reviewerModel: GPT }), PAID);
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: GPT, clone: true });
  });

  it('regression: the pinned clone is marked clone, so isCloneReviewer tells it apart from a reviewer that really is the executor', () => {
    const pinned = planAgentFlow([], pinRoleModel(DEFAULT_AGENT_FLOW, 'reviewer', GPT), PAID);
    expect(pinned.reviewer?.agent).toBe(pinned.executor.agent); // the marker, not the agent id, says it is the clone
    expect(isCloneReviewer(pinned)).toBe(true);
    expect(isCloneReviewer(planAgentFlow([], DEFAULT_AGENT_FLOW, PAID))).toBe(true); // reviewer null
    expect(isCloneReviewer(planAgentFlow([CLAUDE], DEFAULT_AGENT_FLOW, PAID))).toBe(false); // BuilderForce reviews claude-code
    expect(isCloneReviewer(planAgentFlow([CLAUDE, CODEX], DEFAULT_AGENT_FLOW, PAID))).toBe(false);
  });

  it('regression: a clone reviewer holding the person\'s model pin says it stays pinned, not that "an independent clone reviews instead"', () => {
    const pinned = planAgentFlow([], manual({ reviewer: 'builderforce', reviewerModel: GPT }), PAID);
    expect(pinned.reasons.join(' ')).toContain('stays pinned to the model you chose');
    expect(pinned.reasons.join(' ')).not.toContain('an independent BuilderForce clone reviews instead');
    const unpinned = planAgentFlow([], manual({ reviewer: 'builderforce' }), PAID);
    expect(unpinned.reasons.join(' ')).toContain('an independent BuilderForce clone reviews instead');
  });

  it('regression: a clone pinned to a POOL says it stays on the pool, not "the model you chose" (only a pinned model beats the distinct-review rule)', () => {
    const plan = planAgentFlow([], manual({ reviewer: 'builderforce', reviewerModel: { mode: 'byo_pool' } }), PAID);
    expect(plan.reviewer).toEqual({ agent: 'builderforce', model: { mode: 'byo_pool' }, clone: true });
    expect(plan.reasons.join(' ')).toContain('stays pinned to the pool you chose');
    expect(plan.reasons.join(' ')).not.toContain('the model you chose');
  });

  it('with no pin the clone stays reviewer null, and a pin the tier cannot use falls back to null', () => {
    expect(planAgentFlow([], manual({}), PAID).reviewer).toBeNull();
    expect(planAgentFlow([], manual({ reviewerModel: GPT }), OUT).reviewer).toBeNull();
  });
});
