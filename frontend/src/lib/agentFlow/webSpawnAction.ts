/**
 * `spawn_agent` in the tab: the SHARED tool (`runSpawnAgent`, brain-embedded) bound to what the web has. A slice runs as
 *
 *  - a WORKFORCE agent (the app's own, running in this tab): assigned, and the call waits for its output;
 *  - a BuilderForce CLONE: a child run on the same kernel (`runClone`), on the model the Agent Flow plan gives its role. A reviewer
 *    never runs on a model that wrote the change (the owner run's flow state, `createOwnerFlowState`: it waits for the writers still in
 *    flight, then excludes the models that served them and the owner).
 *
 * Who may be named, which model a role runs on, who counts as a writer and what a reviewer avoids are the shared runtime's
 * (`resolveFlowChild`, `isWriterChild`, `createOwnerFlowState`): the same decisions the editor makes. The child answers with its report
 * (the tab has no run beside the owner to wait for later).
 */
import {
  agentRosterNote,
  BUILDERFORCE_FLOW_AGENT_ID,
  briefOf,
  isWriterChild,
  resolveFlowChild,
  runSpawnAgent,
  SPAWN_AGENT_MUTATES,
  type AgentFlowRun,
  type BrainAction,
  type ChildFlowModel,
  type FlowChildPick,
  type FlowHandOffResult,
  type OwnerFlowState,
} from '@seanhogg/builderforce-brain-embedded';
import { DELEGATION_CAPABILITIES, requiredDelegationRole, schemaForCapabilities, spawnAgentTool } from '@builderforce/agent-tools';
import { CanvasRunAbortedError, isCanvasRunAborted } from '@/lib/canvasAiErrors';
import { recordedFailure } from '@/lib/reportError';
import { handOffToWorkforceAgent } from './webWorkforceRoster';

/** One in-tab clone child: what it is asked, the run cell it runs on and the model fields its run takes. */
export interface WebCloneChild {
  /** The child's own run key and its ordinal among the owner's children (its transcript row, its Stop). */
  key: string;
  n: number;
  label: string;
  task: string;
  role: string;
  context?: string;
  pick: FlowChildPick;
}

export interface WebSpawnDeps {
  run: AgentFlowRun;
  /** The workforce running in this tab, when one is launched for the session. */
  workforce?: Parameters<typeof handOffToWorkforceAgent>[0];
  /** Run one clone child on the kernel and answer its report. A Stop rejects with the canvas's abort error. */
  runClone(child: WebCloneChild): Promise<string>;
  /** This owner run's flow state: its writers, the models a reviewer avoids, the notices told. */
  flow: OwnerFlowState<string>;
  /** The key of the next clone child of this owner run, and its ordinal. */
  nextChild(): { key: string; n: number };
  /** The owner's own model pick: a child keeps it unless its role's plan replaces it. */
  ownerPick: { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool' };
  /** The model the owner itself runs on (a signed-out role may use it when it is a local model). */
  ownerModel?: string;
  signal?: AbortSignal;
}

/** The `spawn_agent` action of one Work turn. */
export function webSpawnAction(deps: WebSpawnDeps): BrainAction<Record<string, unknown>, string> {
  const schema = schemaForCapabilities(spawnAgentTool, new Set(DELEGATION_CAPABILITIES)).function;
  const roster = [...deps.run.spawnable];
  const rosterAgents = deps.run.agents.filter((agent) => deps.run.spawnable.has(agent.id.toLowerCase()));
  /** The clone writer a spawn request is, claimed before anything is awaited; none for a non-editing role or a named agent. */
  const claimWriter = (args: Record<string, unknown>): { key: string; n: number; writer: { done(): void } } | undefined => {
    const role = requiredDelegationRole(args.role);
    const named = typeof args.as_agent === 'string' ? args.as_agent.trim() : '';
    if (!role || named || !isWriterChild(role, false)) return undefined;
    const { key, n } = deps.nextChild();
    return { key, n, writer: deps.flow.beginWriter(key) };
  };

  const spawn = (args: Record<string, unknown>, claimed: ReturnType<typeof claimWriter>): Promise<string> =>
    runSpawnAgent(args, {
      resolve: async (asAgent, role) => {
        const child = await resolveFlowChild<{ as: Record<string, unknown> }>(deps.run, role, asAgent, deps.ownerModel, async (name) => {
          const named = name.trim().toLowerCase();
          if (named && named !== BUILDERFORCE_FLOW_AGENT_ID && !deps.run.localIds.has(named)) {
            return { ok: false, error: `no agent named '${name.trim()}' on this app's roster${roster.length ? `; spawn one of: ${roster.join(', ')}` : ''}, or omit as_agent for a BuilderForce clone` };
          }
          const agent = named ? deps.run.agents.find((entry) => entry.id.toLowerCase() === named)?.id : undefined;
          return agent ? { ok: true, onOtherAgent: true, as: { workforceAgent: agent } } : { ok: true, onOtherAgent: false, as: {} };
        });
        if (!child.ok) return { ok: false, error: child.error };
        return { ok: true, as: child.flowModel ? { model: child.flowModel } : child.as };
      },
      handOff: {
        spawn: async (request): Promise<FlowHandOffResult> => {
          const agent = request.as.workforceAgent;
          if (typeof agent === 'string') {
            if (!deps.workforce) return { ok: false, error: `'${agent}' is not running in this tab: launch the app's team first, or omit as_agent for a BuilderForce clone.` };
            return handOffToWorkforceAgent(deps.workforce, agent, briefOf(request.task, request.context), deps.signal ? { signal: deps.signal } : {});
          }
          // A writer claimed when the spawn was requested keeps its key; one that was not (a named flow agent) registers now.
          const { key, n } = claimed ?? deps.nextChild();
          const writer = claimed ? undefined : isWriterChild(request.role, false) ? deps.flow.beginWriter(key) : undefined;
          try {
            const pick = await deps.flow.pickFor(request.role, request.as.model as ChildFlowModel | undefined, deps.ownerPick, deps.signal);
            // A Stop ended the reviewer's wait for the writers: it is not started.
            if (deps.signal?.aborted) throw new CanvasRunAbortedError();
            const report = await deps.runClone({ key, n, label: request.label, task: request.task, role: request.role, ...(request.context ? { context: request.context } : {}), pick });
            return { ok: true, role: request.role, report };
          } catch (error) {
            // A Stop is the person's, not a failed child: it ends the owner's turn too. Anything else is the child's failure: reported, and
            // the owner reads it as the tool result.
            if (isCanvasRunAborted(error) || deps.signal?.aborted) throw error;
            recordedFailure('Agent Flow: a child run failed', undefined)(error);
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
          } finally {
            writer?.done();
          }
        },
      },
    });

  return {
    name: schema.name,
    description: schema.description + agentRosterNote(rosterAgents),
    parameters: schema.parameters as Record<string, unknown>,
    // A spawn starts a run that edits and runs commands: it asks like any mutation (the shared catalog's verdict, the editor's too).
    mutates: SPAWN_AGENT_MUTATES,
    run: (args) => {
      // A clone writer is claimed the moment its spawn is requested (before the persona resolution and the hand-off awaits), so a
      // reviewer asked alongside it, whichever reaches its pick first, always sees it. A refusal or failure settles it in `finally`.
      const claimed = claimWriter(args);
      return spawn(args, claimed).finally(() => claimed?.writer.done());
    },
  };
}
