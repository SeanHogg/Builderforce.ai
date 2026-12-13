/**
 * The model plan of one spawn under an Agent Flow: which agent the slice runs as when BuilderForce cannot hold the role, which model the
 * role runs on, and which models the reviewer must avoid. Host-agnostic: the extension's child runs and the web's in-tab child runs
 * both ask it, so a role runs on the same model on every surface.
 */
import { isLocalModelRef } from '@seanhogg/builderforce-local-inference';
import { isReviewRole } from '@builderforce/agent-tools';
import { BUILDERFORCE_FLOW_AGENT_ID } from '../agentFlow';
import type { ChatModelSelection } from '../modelChoice';
import { labelOf } from './flowDirective';
import type { AgentFlowRun } from './flowRun';

/** What a child run is told about its model beyond the owner's pick. */
export interface ChildFlowModel {
  /** A model the person pinned for this role (never `auto`: auto keeps the run's own pick). */
  selection?: ChatModelSelection;
  /** Models the child must not run on (the executor's), as the gateway's `excludeModels` hint. */
  excludeModels?: readonly string[];
  /** Also exclude the owner run's own model (the executor ran on it). */
  excludeOwnerModel?: boolean;
  /** The reviewer is pinned to the SAME model that made the change (the person's choice, kept): the review is not a second opinion. */
  sameModelReview?: string;
}

export type ChildFlowPlan = { ok: true; asAgent?: string; model?: ChildFlowModel } | { ok: false; error: string };

type FlowRoleName = 'executor' | 'reviewer';

/** Which Agent Flow role a delegation role fills: a code slice is the executor's, a review/verify slice the reviewer's. */
export function flowRoleOf(role: string): FlowRoleName | undefined {
  if (role === 'code') return 'executor';
  if (isReviewRole(role)) return 'reviewer';
  return undefined;
}

const SIGN_IN_FIX = 'sign in, or choose a model on this device (a local model) for this role in the Agents tab';

/** An installed agent that can stand in for a BuilderForce role that has no model: a roster agent other than the one holding the OTHER role. */
function standIn(run: AgentFlowRun, role: FlowRoleName): string | undefined {
  const other = role === 'reviewer' ? run.plan.executor.agent : run.plan.reviewer?.agent;
  // Never the other role's holder: the reviewer must not be the executor.
  return run.plan.roster.find((agent) => agent.id !== other)?.id;
}

/** The refusal for a named local agent asked to fill one role while it holds the OTHER (the reviewer must not be the executor); undefined when it may go on. */
function refuseSameAgentBothRoles(run: AgentFlowRun, role: FlowRoleName, named: string, shown: string): string | undefined {
  const other = role === 'reviewer' ? run.plan.executor : run.plan.reviewer;
  if (!other || other.agent.toLowerCase() !== named) return undefined;
  const holder = role === 'reviewer' ? run.plan.reviewer : run.plan.executor;
  const mayFill = holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID ? labelOf(run, holder.agent) : 'BuilderForce itself (omit as_agent)';
  return role === 'reviewer'
    ? `'${shown}' is the executor in this run's Agent Flow, so it cannot review its own change. The reviewer may be: ${mayFill}.`
    : `'${shown}' is the reviewer in this run's Agent Flow, so it cannot make the change it reviews. The executor may be: ${mayFill}.`;
}

/** A named local agent runs on its own model (nothing to plan), unless it would hold both roles. */
function planNamedAgent(run: AgentFlowRun, flowRole: FlowRoleName, asAgent: string): ChildFlowPlan {
  const refusal = refuseSameAgentBothRoles(run, flowRole, asAgent.trim().toLowerCase(), asAgent.trim());
  return refusal ? { ok: false, error: refusal } : { ok: true };
}

/** The on-device model a signed-out role with no pin runs on, or undefined when there is none. */
function signedOutLocalModel(run: AgentFlowRun, flowRole: FlowRoleName, ownerModel: string | undefined): ChatModelSelection | undefined {
  const ownerLocal = ownerModel && isLocalModelRef(ownerModel) ? ownerModel : undefined;
  const other = flowRole === 'reviewer' ? (run.localModels ?? []).find((ref) => ref !== ownerModel && isLocalModelRef(ref)) : undefined;
  const chosen = other ?? ownerLocal;
  return chosen ? ({ mode: 'model', model: chosen } as ChatModelSelection) : undefined;
}

/**
 * The model of a reviewer's pin that ALSO wrote the change, given every model known to have written it (the owner's requested and served
 * models and each code child's served models): the person's pin stands, but the review is no second opinion, so it is told.
 */
export function sameModelReviewOf(flow: ChildFlowModel | undefined, writerModels: readonly string[]): string | undefined {
  const selection = flow?.selection;
  return selection?.mode === 'model' && writerModels.includes(selection.model) ? selection.model : undefined;
}

export function childFlowPlan(run: AgentFlowRun, role: string, asAgent: string, ownerModel?: string): ChildFlowPlan {
  const flowRole = flowRoleOf(role);
  const named = asAgent.trim().toLowerCase();
  if (flowRole && named && run.localIds.has(named)) return planNamedAgent(run, flowRole, asAgent);
  if (!flowRole) return { ok: true };
  const holder = run.plan[flowRole];
  if (holder && holder.agent !== BUILDERFORCE_FLOW_AGENT_ID) return { ok: true };
  const planned = holder ? holder.model : run.tier === 'signedOut' ? 'none' : ({ mode: 'auto' } as ChatModelSelection);
  // Signed out with no pin: BuilderForce has no pool model, but a model on this device is one the role can use. A REVIEWER prefers one
  // other than the owner's own (a second opinion); with only the owner's, it runs on that and the hand-off says it is not one.
  const model = planned === 'none' ? signedOutLocalModel(run, flowRole, ownerModel) ?? planned : planned;
  if (model === 'none') {
    const agent = standIn(run, flowRole);
    if (agent) return { ok: true, asAgent: agent };
    return { ok: false, error: `BuilderForce cannot run the ${flowRole} here: it has no model (signed out, none chosen on this device) and no installed agent is on the roster. Fix: ${SIGN_IN_FIX}.` };
  }
  if (model === 'agent-own') return { ok: true };
  const pinned = model.mode === 'auto' ? undefined : model;
  const exclude = flowRole === 'reviewer' && run.plan.reviewDistinctModel && pinned?.mode !== 'model';
  const executorModel = run.plan.executor.model;
  const excluded = exclude && typeof executorModel === 'object' && executorModel.mode === 'model' ? [executorModel.model] : [];
  if (!pinned && !exclude) return { ok: true };
  // The person's choice stands, but a reviewer pinned to the model that made the change is no second opinion: say so.
  const executorPin = typeof executorModel === 'object' && executorModel.mode === 'model' ? executorModel.model : undefined;
  const sameModel = flowRole === 'reviewer' && pinned?.mode === 'model' && (pinned.model === executorPin || pinned.model === ownerModel) ? pinned.model : undefined;
  return {
    ok: true,
    model: {
      ...(pinned ? { selection: pinned } : {}),
      ...(sameModel ? { sameModelReview: sameModel } : {}),
      ...(excluded.length ? { excludeModels: excluded } : {}),
      ...(exclude ? { excludeOwnerModel: true } : {}),
    },
  };
}

/** The model fields a child inherits from its owner. `pinned`: a PERSON chose `model` (the chat's strict pin, the sub-agent setting, a role pin). */
export interface ChildBasePick { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool'; pinned?: boolean }

/** The base model a person pinned: the host's explicit `pinned` flag, else a strict model (strictness is only ever the person's choice here). */
export function personPinnedModel(base: ChildBasePick): string | undefined {
  return base.model && (base.pinned ?? base.modelStrict === true) ? base.model : undefined;
}

/** The model fields of a child's run: the owner's pick unless the role's plan replaces it; with `excludeModels` the reviewer never runs on the executor's model. */
export function flowPickFields(
  flow: ChildFlowModel | undefined,
  base: ChildBasePick,
  /** The owner's requested model and/or the models that actually served its turns (`servedModelsOf`): under auto routing only the latter exist. */
  ownerModels: string | readonly string[] | undefined,
): { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool'; excludeModels?: string[] } {
  const owner = (typeof ownerModels === 'string' ? [ownerModels] : [...(ownerModels ?? [])]).filter(Boolean);
  // A model the person pinned is never excluded, even when the plan demands a distinct review (`excludeOwnerModel`): it is their choice, told when it is no second opinion.
  const kept = personPinnedModel(base);
  const excluded = [...new Set([...(flow?.excludeModels ?? []), ...(flow?.excludeOwnerModel ? owner : [])])].filter((model) => model !== kept);
  const selection = flow?.selection;
  if (selection?.mode === 'model') return { model: selection.model, modelStrict: true, ...(excluded.length ? { excludeModels: excluded } : {}) };
  if (selection?.mode === 'byo_pool') return { routingMode: 'byo_pool', ...(excluded.length ? { excludeModels: excluded } : {}) };
  // The owner's pick, unless it IS an excluded model: a reviewer pinned to the executor's model would be no second opinion.
  const keep = !(base.model && excluded.includes(base.model));
  return {
    ...(keep && base.model ? { model: base.model } : {}),
    ...(keep && base.modelStrict != null ? { modelStrict: base.modelStrict } : {}),
    ...(base.routingMode ? { routingMode: base.routingMode } : {}),
    ...(excluded.length ? { excludeModels: excluded } : {}),
  };
}
