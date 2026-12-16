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
  claimsEarlyWriter,
  isWriterChild,
  resolveFlowChild,
  runSpawnAgent,
  SPAWN_AGENT_MUTATES,
  spawnWriterClaims,
  trackRunChild,
  type AgentFlowRun,
  type BrainAction,
  type ChildBasePick,
  type ChildFlowModel,
  type FlowChildPick,
  type FlowHandOffResult,
  type OwnerFlowState,
  type WriterHandle,
} from '@seanhogg/builderforce-brain-embedded';
import { DELEGATION_CAPABILITIES, schemaForCapabilities, spawnAgentTool } from '@builderforce/agent-tools';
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
  /** The owner run's key: each clone child is listed on its snapshot while it works (`trackRunChild`). */
  ownerKey: string;
  /** The key of the next clone child of this owner run, and its ordinal. */
  nextChild(): { key: string; n: number };
  /** The owner's own model pick: a child keeps it unless its role's plan replaces it. */
  ownerPick: ChildBasePick;
  /** The model the owner itself runs on (a signed-out role may use it when it is a local model). */
  ownerModel?: string;
  signal?: AbortSignal;
}

/** The `spawn_agent` action of one Work turn. */
export function webSpawnAction(deps: WebSpawnDeps): BrainAction<Record<string, unknown>, string> {
  const schema = schemaForCapabilities(spawnAgentTool, new Set(DELEGATION_CAPABILITIES)).function;
  const roster = [...deps.run.spawnable];
  const rosterAgents = deps.run.agents.filter((agent) => deps.run.spawnable.has(agent.id.toLowerCase()));
  /**
   * The writers claimed when their spawn was REQUESTED (`onRequested`, before the approval prompt), waiting for their call to run
   * (the shared `spawnWriterClaims`: the editor binds the same one). A claim has no child key yet: the ordinal is allocated only once
   * validation passes (`bind` below), so a refused spawn uses none; one the step's end finds untaken is settled (`onSettled`).
   */
  const claims = spawnWriterClaims<WriterHandle<string>>((order) => deps.flow.beginWriter(undefined, order), (what, error) => recordedFailure(what, undefined)(error));
  /** The claim a running call takes, or - a call nobody requested ahead (a direct run) - one made now; none for a non-editing role or a named agent. */
  const claimWriter = (args: Record<string, unknown>): { handle: WriterHandle<string> | undefined; order: number | undefined } => {
    const taken = claims.take(args);
    return { ...taken, handle: taken.handle ?? (claimsEarlyWriter(args) ? deps.flow.beginWriter() : undefined) };
  };

  const spawn = (args: Record<string, unknown>, claimed: WriterHandle<string> | undefined, order: number | undefined): Promise<string> =>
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
          // Validation passed: only now does the child take its key and ordinal. A writer claimed when the spawn was requested is bound to
          // that key; one that was not (a named flow agent) registers now.
          const { key, n } = deps.nextChild();
          const writer = claimed ?? (isWriterChild(request.role, false) ? deps.flow.beginWriter() : undefined);
          writer?.bind(key);
          try {
            // Listed on the owner's snapshot from now until it settles (a reviewer waiting for the writers included): the world shows it.
            return await trackRunChild(deps.ownerKey, { key, role: request.role, label: request.label }, async (): Promise<FlowHandOffResult> => {
              const pick = await deps.flow.pickFor(request.role, request.as.model as ChildFlowModel | undefined, deps.ownerPick, deps.signal, order);
              // A Stop ended the reviewer's wait for the writers: it is not started.
              if (deps.signal?.aborted) throw new CanvasRunAbortedError();
              const report = await deps.runClone({ key, n, label: request.label, task: request.task, role: request.role, ...(request.context ? { context: request.context } : {}), pick });
              return { ok: true, role: request.role, report };
            });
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
    // A clone writer is claimed when its spawn is REQUESTED - before the approval prompt of any call of the turn - so a reviewer asked
    // alongside it can be approved first and still waits (AE-G089). A declined call settles it; whatever else is left when the turn
    // ends is settled by the step's `onSettled` (the kernel's, on every path) or the flow's own `dispose`.
    onRequested: claims.onRequested,
    onAbandoned: claims.onAbandoned,
    onDispatching: claims.onDispatching,
    onSettled: claims.onSettled,
    run: (args) => {
      // The claim (made at the request, or now) is held until the child settles; a refusal or failure settles it in `finally`.
      const { handle, order } = claimWriter(args);
      return spawn(args, handle, order).finally(() => handle?.done());
    },
  };
}
