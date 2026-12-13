/**
 * Agent Flow for one Work turn on the web: read the flow through the web's bindings of the shared ports, and answer the things
 * the turn needs - the directive naming the roles, and the `spawn_agent` action bound to this tab. A session that is not in Work mode,
 * or a flow that cannot be read, gets neither (the Brain answers alone): Auto Flow degrades, it never blocks a turn.
 *
 * The turn is ONE owner run: its flow state (the writers in flight, the models a reviewer avoids, the notices told) lives exactly as
 * long as the turn, and the caller disposes it when the turn ends (`WebFlowTurn.dispose`).
 */
import {
  agentFlowDirective,
  createOwnerFlowState,
  readAgentFlowRun,
  servedModelsOf,
  type AgentFlowPorts,
  type BrainAction,
} from '@seanhogg/builderforce-brain-embedded';
import { recordedFailure } from '@/lib/reportError';
import { publishedWorkforceFor } from '@/lib/workforce/publishWorkforceRuns';
import { webViewerFactsPorts } from './webFlowFacts';
import { webFlowSettingsPort } from './webAgentFlowSettings';
import { webSpawnAction, type WebCloneChild } from './webSpawnAction';
import { workforceRosterPort } from './webWorkforceRoster';

/** The web's bindings of Agent Flow's ports for a session's room. The viewer facts are the session's own composer's. */
export function webAgentFlowPorts(sessionId: string): AgentFlowPorts {
  return {
    roster: workforceRosterPort(sessionId),
    ...webViewerFactsPorts(sessionId),
    flowSettings: webFlowSettingsPort,
    report: (what, error) => recordedFailure(`Agent Flow: ${what}`, undefined)(error),
  };
}

export interface WebFlowTurnInput {
  sessionId: string;
  sessionMode: 'chat' | 'work';
  /** The owner's run key (its served models are the writer's). */
  runKey: string;
  ownerPick: { model?: string; modelStrict?: boolean; routingMode?: 'auto' | 'byo_pool' };
  /** The run key of the n-th clone child of this turn. */
  childKey(n: number): string;
  runClone(child: WebCloneChild): Promise<string>;
  signal?: AbortSignal;
  onSameModelReview?(model: string): void;
}

export interface WebFlowTurn {
  directive: string;
  spawn: BrainAction<Record<string, unknown>, string>;
  /** The turn ended: forget its writers and the notices told. */
  dispose(): void;
}

/** The turn's Agent Flow, or undefined when the turn has none (not Work mode, or the flow could not be read: reported). */
export async function webFlowTurn(input: WebFlowTurnInput, ports: AgentFlowPorts = webAgentFlowPorts(input.sessionId)): Promise<WebFlowTurn | undefined> {
  if (input.sessionMode !== 'work') return undefined;
  try {
    const run = await readAgentFlowRun(ports);
    const directive = agentFlowDirective(run, 'run', 'work');
    if (!directive) return undefined;
    const flow = createOwnerFlowState<string>({
      ownerRequested: () => input.ownerPick.model,
      ownerServed: () => servedModelsOf(input.runKey),
      servedBy: (key) => servedModelsOf(key),
      notifySameModel: (model) => input.onSameModelReview?.(model),
      report: (what, error) => recordedFailure(`Agent Flow: ${what}`, undefined)(error),
    });
    let children = 0;
    const workforce = publishedWorkforceFor(input.sessionId)?.workforce;
    const spawn = webSpawnAction({
      run,
      ...(workforce ? { workforce } : {}),
      runClone: input.runClone,
      flow,
      nextChild: () => { children += 1; return { key: input.childKey(children), n: children }; },
      ownerPick: input.ownerPick,
      ...(input.ownerPick.model ? { ownerModel: input.ownerPick.model } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
    });
    return { directive, spawn, dispose: () => flow.dispose() };
  } catch (error) {
    recordedFailure('Agent Flow: roles not named in this turn', undefined)(error);
    return undefined;
  }
}
