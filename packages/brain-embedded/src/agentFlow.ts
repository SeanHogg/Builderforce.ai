/**
 * Agent Flow: WHICH agent makes the changes and WHICH agent reviews them, decided from the local agents
 * that are ready on this machine and the person's policy. Pure and shared: the composer's AGENTS tab renders
 * the plan today, the runtime spawns from the same plan later, so the two can never describe different flows.
 *
 *  - Auto Flow (default): BuilderForce coordinates; the first ready, allowed agent in {@link AUTO_FLOW_PREFERENCE}
 *    executes; a DIFFERENT ready agent reviews (BuilderForce itself reviews when no other agent is ready).
 *  - Manual: the person pins the executor and the reviewer; a pin that is not ready falls back to Auto.
 *
 * The reviewer is never the executor — the planner enforces it for any policy, and {@link pinAgentRole}
 * keeps the UI from ever writing one (choosing the executor as reviewer SWAPS the two).
 *
 * A role BuilderForce holds runs on the routed pool (`{ mode: 'auto' }`, "Builderforce Free/PRO") unless the
 * person pinned a model their account tier allows (`tierAllowsSelection`); signed out there is no pool, so such a role
 * has no model (`'none'`) unless a `local/` model is pinned. A role a local CLI agent holds
 * runs on that agent's own subscription: `'agent-own'`, never the pool.
 */
import type { LocalAgentOption } from './localAgents';
import type { ChatModelSelection } from './modelChoice';
import { tierAllowsSelection, type ViewerTier } from './modelIdentity';

export type AgentFlowMode = 'auto' | 'manual';

export interface AgentFlowPolicy {
  mode: AgentFlowMode;
  /** Agent ids excluded from Auto Flow. Default `[]` = every ready agent may take part. */
  disabled: string[];
  /** Manual mode: the agent that makes the changes. */
  executor?: string;
  /** Manual mode: the agent that reviews them (never the executor). */
  reviewer?: string;
  /** The model BuilderForce runs the executor role on; absent = auto (the routed pool). Meaningful only when the executor is BuilderForce. */
  executorModel?: ChatModelSelection;
  /** Likewise for the reviewer role. */
  reviewerModel?: ChatModelSelection;
}

export const DEFAULT_AGENT_FLOW: AgentFlowPolicy = { mode: 'auto', disabled: [] };

/** The id of BuilderForce's own runtime: the coordinator, and the executor/reviewer of last resort. */
export const BUILDERFORCE_FLOW_AGENT_ID = 'builderforce';

/**
 * Who Auto Flow prefers to execute, best first — DATA. Ids are the catalog's (`localAgentCatalog.ts`); an id not
 * listed (a custom ACP agent) ranks after these, in the order the host listed it.
 */
export const AUTO_FLOW_PREFERENCE: readonly string[] = ['claude-code', 'codex', 'kimi', 'gemini'];

/** What a role runs on: the person's selection (BuilderForce), the local agent's own model, or nothing (signed out, no `local/` pin). */
export type AgentRoleModel = ChatModelSelection | 'agent-own' | 'none';

export interface AgentRole {
  agent: string;
  model: AgentRoleModel;
  /** The reviewer is an independent BuilderForce CLONE of the executor (it holds the person's model pin); see {@link isCloneReviewer}. */
  clone?: true;
}

/**
 * Whether the plan's reviewer is the independent BuilderForce clone: the reviewer is `null` (the clone on the routed pool) or a
 * role marked `clone` (the clone holding the person's model pin). The ONE test; never compare `reviewer === null` for this.
 */
export function isCloneReviewer(plan: Pick<AgentFlowPlan, 'reviewer'>): boolean {
  return plan.reviewer === null || plan.reviewer.clone === true;
}

export interface AgentFlowPlan {
  mode: AgentFlowMode;
  coordinator: 'builderforce';
  /** Who makes the changes (BuilderForce itself when no other agent takes part). */
  executor: AgentRole;
  /** Who reviews; `null` = BuilderForce reviews as an independent clone of itself. */
  reviewer: AgentRole | null;
  /** Ready, allowed agents other than BuilderForce, in preference order. */
  roster: LocalAgentOption[];
  /**
   * BuilderForce holds BOTH roles (the reviewer is its clone): the runtime asks the pool's review route to
   * exclude the model that served the executor (`excludeModels`), so the review is a second opinion.
   */
  reviewDistinctModel: boolean;
  /** Why a pin was not honoured (developer-facing English; the UI does not render these). */
  reasons: string[];
}

function cleanId(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** A pinned model selection; `auto` is the absence of a pin, so it is not stored. */
function cleanSelection(value: unknown): ChatModelSelection | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const entry = value as Record<string, unknown>;
  if (entry.mode === 'byo_pool') return { mode: 'byo_pool' };
  if (entry.mode === 'model') {
    const model = cleanId(entry.model);
    return model ? { mode: 'model', model } : undefined;
  }
  return undefined;
}

/** A tolerant parse of the persisted policy: anything unusable becomes the default. */
export function normalizeAgentFlow(raw: unknown): AgentFlowPolicy {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_AGENT_FLOW, disabled: [] };
  const value = raw as Record<string, unknown>;
  const disabled: string[] = [];
  if (Array.isArray(value.disabled)) {
    for (const entry of value.disabled) {
      const id = cleanId(entry);
      if (id && !disabled.includes(id)) disabled.push(id);
    }
  }
  const executor = cleanId(value.executor);
  const reviewer = cleanId(value.reviewer) !== executor ? cleanId(value.reviewer) : undefined;
  // A model is meaningful only for a role BuilderForce holds; a role not pinned yet may still be BuilderForce's.
  const executorModel = !executor || executor === BUILDERFORCE_FLOW_AGENT_ID ? cleanSelection(value.executorModel) : undefined;
  const reviewerModel = !reviewer || reviewer === BUILDERFORCE_FLOW_AGENT_ID ? cleanSelection(value.reviewerModel) : undefined;
  return {
    mode: value.mode === 'manual' ? 'manual' : 'auto',
    disabled,
    ...(executor ? { executor } : {}),
    ...(reviewer ? { reviewer } : {}),
    ...(executorModel ? { executorModel } : {}),
    ...(reviewerModel ? { reviewerModel } : {}),
  };
}

function rank(id: string): number {
  const at = AUTO_FLOW_PREFERENCE.indexOf(id);
  return at === -1 ? AUTO_FLOW_PREFERENCE.length : at;
}

/** Ready, allowed agents other than BuilderForce, best first (stable: unknown ids keep the host's order). */
function autoRoster(agents: readonly LocalAgentOption[], disabled: readonly string[]): LocalAgentOption[] {
  return agents
    .filter((agent) => agent.available && agent.id !== BUILDERFORCE_FLOW_AGENT_ID && !disabled.includes(agent.id))
    .map((agent, order) => ({ agent, order }))
    .sort((a, b) => rank(a.agent.id) - rank(b.agent.id) || a.order - b.order)
    .map(({ agent }) => agent);
}

function reviewerFor(executor: string, roster: readonly LocalAgentOption[]): string | null {
  const other = roster.find((agent) => agent.id !== executor);
  if (other) return other.id;
  return executor !== BUILDERFORCE_FLOW_AGENT_ID ? BUILDERFORCE_FLOW_AGENT_ID : null;
}

function nameOf(agents: readonly LocalAgentOption[], id: string): string {
  return agents.find((agent) => agent.id === id)?.label ?? id;
}

/** Whether `id` can be pinned in Manual mode: BuilderForce always can; another agent only while ready. */
function pinnable(agents: readonly LocalAgentOption[], id: string): boolean {
  return id === BUILDERFORCE_FLOW_AGENT_ID || agents.some((agent) => agent.id === id && agent.available);
}

const AUTO_MODEL: ChatModelSelection = { mode: 'auto' };

/**
 * BuilderForce executes and its own clone reviews (no separate reviewer agent): the role stays `null` (the clone, on the routed pool)
 * unless the person PINNED the reviewer's model, which must not be lost - then the clone is a role holding that pin, marked `clone: true`
 * so it is never mistaken for a reviewer that is the executor ({@link isCloneReviewer}).
 */
function bfCloneReviewerRole(
  policy: AgentFlowPolicy,
  modelFor: (agent: string, pin: ChatModelSelection | undefined, honourPin: boolean, role: string) => AgentRoleModel,
): AgentRole | null {
  if (policy.mode !== 'manual' || !policy.reviewerModel) return null;
  const model = modelFor(BUILDERFORCE_FLOW_AGENT_ID, policy.reviewerModel, true, 'reviewer');
  return typeof model === 'object' && model.mode !== 'auto' ? { agent: BUILDERFORCE_FLOW_AGENT_ID, model, clone: true } : null;
}

/**
 * Decide who executes and who reviews, and on what model. Total: always returns an executor, never a reviewer
 * equal to it, except the independent BuilderForce clone ({@link isCloneReviewer}: `null`, or a `clone` role holding the person's
 * model pin), which is a second instance, not the executor itself. `tier` is the viewer's account state (`viewerTier`): a pin is honoured only when that tier allows it;
 * `byoIds` are the models the viewer's connected accounts serve (`byoModelIds`), which a free viewer may pin.
 */
export function planAgentFlow(
  agents: readonly LocalAgentOption[],
  policy: AgentFlowPolicy,
  tier: ViewerTier = 'free',
  byoIds?: ReadonlySet<string>,
): AgentFlowPlan {
  const roster = autoRoster(agents, policy.disabled);
  const reasons: string[] = [];
  let executor = roster[0]?.id ?? BUILDERFORCE_FLOW_AGENT_ID;
  let reviewer: string | null;
  let pinnedExecutor = false;
  let pinnedReviewer = false;
  /** Index of the "reviewer is already the executor" reason, reworded once we know the clone reviewer holds the person's model pin. */
  let sameAsExecutor: { index: number; name: string } | undefined;

  if (policy.mode === 'manual') {
    if (policy.executor) {
      if (pinnable(agents, policy.executor)) {
        executor = policy.executor;
        pinnedExecutor = true;
      } else {
        reasons.push(`${nameOf(agents, policy.executor)} is not ready, so ${nameOf(agents, executor)} executes instead.`);
      }
    }
    reviewer = reviewerFor(executor, roster);
    if (policy.reviewer) {
      if (policy.reviewer === executor) {
        const name = nameOf(agents, policy.reviewer);
        sameAsExecutor = { index: reasons.push(`${name} is already the executor, so ${reviewer ? nameOf(agents, reviewer) : 'an independent BuilderForce clone'} reviews instead.`) - 1, name };
      } else if (!pinnable(agents, policy.reviewer)) {
        reasons.push(`${nameOf(agents, policy.reviewer)} is not ready, so ${reviewer ? nameOf(agents, reviewer) : 'an independent BuilderForce clone'} reviews instead.`);
      } else {
        reviewer = policy.reviewer;
        pinnedReviewer = true;
      }
    }
  } else {
    reviewer = reviewerFor(executor, roster);
  }

  /** A role's model: BuilderForce → the (allowed) pin or the routed pool; a local agent → its own. */
  const modelFor = (agent: string, pin: ChatModelSelection | undefined, honourPin: boolean, role: string): AgentRoleModel => {
    if (agent !== BUILDERFORCE_FLOW_AGENT_ID) return 'agent-own';
    if (pin && honourPin) {
      if (tierAllowsSelection(tier, pin, byoIds)) return pin;
      reasons.push(`This account cannot use the model chosen for the ${role}, so it uses the default.`);
    }
    if (tier === 'signedOut') {
      reasons.push(`Sign in to let BuilderForce act as the ${role}; signed out only local models and installed agents are available.`);
      return 'none';
    }
    return AUTO_MODEL;
  };
  const executorRole: AgentRole = { agent: executor, model: modelFor(executor, policy.executorModel, policy.mode === 'manual' && (pinnedExecutor || !policy.executor), 'executor') };
  const reviewerRole: AgentRole | null = reviewer
    ? { agent: reviewer, model: modelFor(reviewer, policy.reviewerModel, policy.mode === 'manual' && (pinnedReviewer || !policy.reviewer), 'reviewer') }
    : bfCloneReviewerRole(policy, modelFor);
  // An independent clone that holds the person's pin is not an arbitrary substitute: the reason says what it stays on. Only a pinned
  // MODEL beats the distinct-review rule; a pool pin still reviews on a different model, so it is named as a pool.
  if (sameAsExecutor && !reviewer && reviewerRole) {
    const pinnedModel = typeof reviewerRole.model === 'object' && reviewerRole.model.mode === 'model';
    reasons[sameAsExecutor.index] = `${sameAsExecutor.name} is already the executor, so the independent reviewer stays pinned to ${pinnedModel ? 'the model' : 'the pool'} you chose.`;
  }

  return {
    mode: policy.mode,
    coordinator: 'builderforce',
    executor: executorRole,
    reviewer: reviewerRole,
    roster,
    reviewDistinctModel: tier !== 'signedOut' && executor === BUILDERFORCE_FLOW_AGENT_ID && (reviewerRole === null || reviewerRole.agent === BUILDERFORCE_FLOW_AGENT_ID),
    reasons,
  };
}

/** The policy with `id` allowed to take part in Auto Flow (or not). */
export function setAgentAllowed(policy: AgentFlowPolicy, id: string, allowed: boolean): AgentFlowPolicy {
  const rest = policy.disabled.filter((entry) => entry !== id);
  return { ...policy, disabled: allowed ? rest : [...rest, id] };
}

type Role = 'executor' | 'reviewer';
const MODEL_KEY = { executor: 'executorModel', reviewer: 'reviewerModel' } as const;

/**
 * Manual mode: pin `id` as the executor or the reviewer. Choosing the agent that holds the OTHER role swaps the
 * two (agents and their models, using the roles the `plan` resolved), so a policy with reviewer == executor can
 * never be written. A role given to a local agent drops its model pin (the agent uses its own).
 */
export function pinAgentRole(
  policy: AgentFlowPolicy,
  plan: Pick<AgentFlowPlan, 'executor' | 'reviewer'>,
  role: Role,
  id: string,
): AgentFlowPolicy {
  const other: Role = role === 'executor' ? 'reviewer' : 'executor';
  const mine = plan[role];
  const theirs = plan[other];
  const next: AgentFlowPolicy = { ...policy, mode: 'manual', [role]: id };
  delete next[MODEL_KEY[role]];
  if (theirs?.agent === id) {
    // Taking the other role's agent: it gets this role's previous holder (or goes back to automatic).
    if (mine) {
      next[other] = mine.agent;
      if (mine.agent === BUILDERFORCE_FLOW_AGENT_ID && typeof mine.model === 'object' && mine.model.mode !== 'auto') next[MODEL_KEY[other]] = mine.model;
      else delete next[MODEL_KEY[other]];
    } else {
      delete next[other];
      delete next[MODEL_KEY[other]];
    }
    // The agent that moved keeps ITS model pin when it is BuilderForce.
    if (id === BUILDERFORCE_FLOW_AGENT_ID && typeof theirs.model === 'object' && theirs.model.mode !== 'auto') next[MODEL_KEY[role]] = theirs.model;
  } else if (next[other] === id) {
    delete next[other];
    delete next[MODEL_KEY[other]];
  }
  return next;
}

/**
 * Manual mode: choose the model a BuilderForce-held role runs on (`{ mode: 'auto' }` clears the model pin and changes no agent).
 *
 * BuilderForce may hold the role only as the FALLBACK for a pinned agent that is not ready. A model belongs to BuilderForce, and
 * {@link normalizeAgentFlow} drops it while the policy still names the other agent, so picking one pins BuilderForce to the role
 * too. When that gives BuilderForce both roles, the reviewer's AGENT pin goes (a policy never names one agent twice) and its model
 * stays: with no other agent ready, the reviewer is BuilderForce's clone, which holds that model.
 */
export function pinRoleModel(policy: AgentFlowPolicy, role: Role, model: ChatModelSelection): AgentFlowPolicy {
  const next: AgentFlowPolicy = { ...policy, mode: 'manual' };
  if (model.mode === 'auto') {
    delete next[MODEL_KEY[role]];
    return next;
  }
  next[MODEL_KEY[role]] = model;
  const holder = next[role];
  if (holder && holder !== BUILDERFORCE_FLOW_AGENT_ID) {
    next[role] = BUILDERFORCE_FLOW_AGENT_ID;
    if (next.executor === next.reviewer) delete next.reviewer;
  }
  return next;
}
