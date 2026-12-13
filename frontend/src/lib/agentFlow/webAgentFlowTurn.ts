/**
 * Agent Flow for one Work turn on the web: read the flow through the web's bindings of the shared ports, and answer the two things
 * the turn needs - the directive naming the roles, and the `spawn_agent` action bound to this tab. A session that is not in Work mode,
 * or a flow that cannot be read, gets neither (the Brain answers alone): Auto Flow degrades, it never blocks a turn.
 */
import {
  agentFlowDirective,
  readAgentFlowRun,
  servedModelsOf,
  type AgentFlowPorts,
  type BrainAction,
} from '@seanhogg/builderforce-brain-embedded';
import { recordedFailure } from '@/lib/reportError';
import { publishedWorkforceFor } from '@/lib/workforce/publishWorkforceRuns';
import { webByoIdsPort, webViewerTierPort } from './webFlowFacts';
import { webFlowSettingsPort } from './webAgentFlowSettings';
import { webSpawnAction, type WebCloneChild } from './webSpawnAction';
import { workforceRosterPort } from './webWorkforceRoster';

/** The web's bindings of Agent Flow's ports for a session's room. */
export function webAgentFlowPorts(sessionId: string): AgentFlowPorts {
  return {
    roster: workforceRosterPort(sessionId),
    viewerTier: webViewerTierPort,
    byoIds: webByoIdsPort,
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
  runClone(child: WebCloneChild): Promise<{ report: string; models: readonly string[] }>;
  signal?: AbortSignal;
  onSameModelReview?(model: string): void;
}

export interface WebFlowTurn {
  directive: string;
  spawn: BrainAction<Record<string, unknown>, string>;
}

/** The turn's Agent Flow, or undefined when the turn has none (not Work mode, or the flow could not be read: reported). */
export async function webFlowTurn(input: WebFlowTurnInput, ports: AgentFlowPorts = webAgentFlowPorts(input.sessionId)): Promise<WebFlowTurn | undefined> {
  if (input.sessionMode !== 'work') return undefined;
  try {
    const run = await readAgentFlowRun(ports);
    const directive = agentFlowDirective(run, 'run', 'work');
    if (!directive) return undefined;
    const writers: string[] = [];
    const workforce = publishedWorkforceFor(input.sessionId)?.workforce;
    const spawn = webSpawnAction({
      run,
      ...(workforce ? { workforce } : {}),
      runClone: input.runClone,
      ownerModels: () => [...new Set([...(input.ownerPick.model ? [input.ownerPick.model] : []), ...servedModelsOf(input.runKey)])],
      writerModels: () => writers,
      noteWriter: (models) => { for (const model of models) if (!writers.includes(model)) writers.push(model); },
      ownerPick: input.ownerPick,
      ...(input.ownerPick.model ? { ownerModel: input.ownerPick.model } : {}),
      ...(input.signal ? { signal: input.signal } : {}),
      ...(input.onSameModelReview ? { onSameModelReview: input.onSameModelReview } : {}),
    });
    return { directive, spawn };
  } catch (error) {
    recordedFailure('Agent Flow: roles not named in this turn', undefined)(error);
    return undefined;
  }
}
