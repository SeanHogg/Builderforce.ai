/**
 * `spawn_agent` in the tab: the SHARED tool (`runSpawnAgent`, brain-embedded) bound to what the web has. A slice runs as
 *
 *  - a WORKFORCE agent (the app's own, running in this tab): assigned, and the call waits for its output;
 *  - a BuilderForce CLONE: a child run on the same kernel (`runClone`), on the model the Agent Flow plan gives its role. A reviewer
 *    never runs on a model that wrote the change: its pick excludes the owner's served models and every earlier code child's.
 *
 * Who may be named and which model a role runs on are the shared planner's (`refuseAsAgent`, `childFlowPlan`, `flowPickFields`):
 * the same decisions the editor makes. The child answers with its report (the tab has no run beside the owner to wait for later).
 */
import {
  childFlowPlan,
  flowPickFields,
  flowRoleOf,
  refuseAsAgent,
  runSpawnAgent,
  type AgentFlowRun,
  type BrainAction,
  type ChildFlowModel,
  type FlowHandOffResult,
} from '@seanhogg/builderforce-brain-embedded';
import { DELEGATION_CAPABILITIES, schemaForCapabilities, spawnAgentTool } from '@builderforce/agent-tools';
import { handOffToWorkforceAgent } from './webWorkforceRoster';

/** One in-tab clone child: what it is asked, and the model fields its run takes. */
export interface WebCloneChild {
  label: string;
  task: string;
  role: string;
  context?: string;
  pick: ReturnType<typeof flowPickFields>;
}

export interface WebSpawnDeps {
  run: AgentFlowRun;
  /** The workforce running in this tab, when one is launched for the session. */
  workforce?: Parameters<typeof handOffToWorkforceAgent>[0];
  /** Run one clone child on the kernel and answer its report and the models that actually served it (`servedModelsOf`). */
  runClone(child: WebCloneChild): Promise<{ report: string; models: readonly string[] }>;
  /** The owner's requested model and the models that served its turns (`servedModelsOf`), read when a child starts. */
  ownerModels(): readonly string[];
  /** Models that wrote the change through earlier code children (their `authorModels`), read when a reviewer starts. */
  writerModels(): readonly string[];
  /** A code child finished on these models: a later reviewer excludes them. */
  noteWriter(models: readonly string[]): void;
  /** The owner's own model pick: a child keeps it unless its role's plan replaces it. */
  ownerPick: { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool' };
  /** The model the owner itself runs on (a signed-out role may use it when it is a local model). */
  ownerModel?: string;
  signal?: AbortSignal;
  /** The person pinned the reviewer to the model that made the change (their choice stands): tell them it is no second opinion. */
  onSameModelReview?(model: string): void;
}

const briefOf = (task: string, context: string | undefined): string => (context ? `${context}\n\n${task}` : task);

/** The `spawn_agent` action of one Work turn. */
export function webSpawnAction(deps: WebSpawnDeps): BrainAction<Record<string, unknown>, string> {
  const schema = schemaForCapabilities(spawnAgentTool, new Set(DELEGATION_CAPABILITIES)).function;
  const roster = [...deps.run.spawnable];
  return {
    name: schema.name,
    description: schema.description + (roster.length ? `\n\nAgents of this app you may pass as as_agent (the slice then runs on that agent, not a clone): ${roster.join(', ')}.` : ''),
    parameters: schema.parameters as Record<string, unknown>,
    // The child's own tool calls go through the same approval gate as the owner's; the spawn itself changes nothing.
    mutates: false,
    run: (args) => runSpawnAgent(args, {
      resolve: async (asAgent, role) => {
        const refusal = refuseAsAgent(deps.run, asAgent);
        if (refusal) return { ok: false, error: refusal };
        const named = asAgent.trim().toLowerCase();
        if (named && named !== 'builderforce' && !deps.run.localIds.has(named)) {
          return { ok: false, error: `no agent named '${asAgent.trim()}' on this app's roster${roster.length ? `; spawn one of: ${roster.join(', ')}` : ''}, or omit as_agent for a BuilderForce clone` };
        }
        const plan = childFlowPlan(deps.run, role, asAgent, deps.ownerModel);
        if (!plan.ok) return { ok: false, error: plan.error };
        const agent = plan.asAgent ?? (named && deps.run.localIds.has(named) ? deps.run.agents.find((entry) => entry.id.toLowerCase() === named)?.id : undefined);
        return { ok: true, as: agent ? { workforceAgent: agent } : { ...(plan.model ? { model: plan.model } : {}) } };
      },
      handOff: {
        spawn: async (request): Promise<FlowHandOffResult> => {
          const agent = request.as.workforceAgent;
          if (typeof agent === 'string') {
            if (!deps.workforce) return { ok: false, error: `'${agent}' is not running in this tab: launch the app's team first, or omit as_agent for a BuilderForce clone.` };
            return handOffToWorkforceAgent(deps.workforce, agent, briefOf(request.task, request.context), deps.signal ? { signal: deps.signal } : {});
          }
          const flow = request.as.model as ChildFlowModel | undefined;
          const reviewer = flowRoleOf(request.role) === 'reviewer';
          if (flow?.sameModelReview) deps.onSameModelReview?.(flow.sameModelReview);
          // A reviewer avoids every model that wrote the change: the owner's served models and each earlier code child's.
          const owners = [...new Set([...deps.ownerModels(), ...(reviewer ? deps.writerModels() : [])])];
          const pick = flowPickFields(flow, deps.ownerPick, owners);
          try {
            const { report, models } = await deps.runClone({ label: request.label, task: request.task, role: request.role, ...(request.context ? { context: request.context } : {}), pick });
            // A code child wrote part of the change: the models that served it are the writer's, and a later reviewer avoids them.
            if (flowRoleOf(request.role) === 'executor') deps.noteWriter(models);
            return { ok: true, role: request.role, report };
          } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
          }
        },
      },
    }),
  };
}
