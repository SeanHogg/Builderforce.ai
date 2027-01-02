/**
 * One Brain turn on the board as a SEQUENCER of shared runs (PRD 51 D4): each invited specialist, then the Brain's answer or
 * synthesis, is one `startRun` turn on the session's run key. This module owns no runner, transport, ledger or budget: it decides
 * WHO speaks next and what each is asked, and the shared run does the rest.
 */
import type { BrainRunSettled, RunWindowSources } from '@seanhogg/builderforce-brain-embedded';
import { actionsForChildRole, briefOf, routingModeForSelection, stopRun, watchRunStop } from '@seanhogg/builderforce-brain-embedded';
import { spawnChild, type ChildStartRequest } from '@builderforce/agent-run';
import { webFlowTurn } from '@/lib/agentFlow/webAgentFlowTurn';
import { childModelFields, childRunKey, type ChildPick } from './childTurnFields';
import type { BrainEffort } from '@/lib/brain';
import { CanvasRunAbortedError, isCanvasRunAborted } from '@/lib/canvasAiErrors';
import { canvasTranscriptForModel } from '@/lib/canvasTranscript';
import { canvasDraftPersona } from '@/lib/canvasAiSystemPrompt';
import { canvasProjectId, canvasProjectNodes } from '@/lib/canvasProjectRef';
import { getStoredTenant } from '@/lib/auth';
import { agentIdentities } from '@/lib/sessionAgents/sessionAgentRoster';
import { runCanonicalCanvasGroupTurn } from '@/lib/creationAgentChat';
import { runCreationCanvasAi } from '@/lib/creationCanvasAi';
import { bindWorldRun } from '@/lib/brain/worldRunStream';
import { brainConfig } from '@/lib/brain/runtime';
import { guestBrainConfig } from '@/lib/brain/guestRuntime';
import { readChosenCanvasPhase } from '@/lib/canvasPhases';
import { canvasTurnPersistence } from '@/lib/canvasTurnPersistence';
import { canvasMemoryPorts } from '@/lib/knowledge/canvasMemoryPorts';
import { selectedPacksForProject } from '@/lib/knowledge/evermindPackRecall';
import type { CanvasTurnState } from '@/lib/canvasTurnState';
import { canvasRunKey } from './canvasRunKey';
import { safeTraceJson } from '../canvasArtifactExport';
import type { CreationFlowNode } from '../CreationNode';
import type { CanvasTurnDeps } from '../hooks/useCanvasBrainTurn';
import { readNamedAssignedAgents } from './assignedAgents';
import { canonicalTurnAgents } from './turnParticipants';
import { publishedWorkforceFor } from '@/lib/workforce/publishWorkforceRuns';
import { directedPrompt, directMentionedAgents } from './directWorkforce';

/** What one group turn reads: the board's live deps plus the facts this turn fixed when it began. */
export interface CanvasGroupTurnContext extends Pick<CanvasTurnDeps,
  | 'appendTimeline' | 'autoApplyRef' | 'canvasActions' | 'canvasNotices'
  | 'describeTurnError' | 'evermindProjectId' | 'journalRef' | 'memoryEnabled'
  | 'modelSelection' | 'nodes' | 'persistence' | 'resolvedScopeMode'
  | 'scopedNodeIds' | 'sessionId' | 'sessionMode' | 'setActiveAgentIds'
  | 'setNodes' | 'stage' | 't' | 'timeline' | 'title' | 'turnToolCallsRef'> {
  /** The composer's shared, persisted run shaping. */
  runShaping: { effort: BrainEffort; thinking: boolean; webBrowsing?: boolean };
  /** Where the run's window fit learns a model's window - the web chat's `browserRunWindowSources`. */
  windowSources?: RunWindowSources;
  /** The shared failover selector, as the web chat passes it. */
  pickFallbackModel?: (tried: readonly string[]) => string | undefined;
  /** The user's request, trimmed. */
  request: string;
  /** The transcript id of the request - every reply this turn writes is keyed off it. */
  requestMessageId: string;
  /** The Brain object this turn answers through. */
  brainId: string;
  /** The agents this turn is for - see `turnAgentNodes`. */
  connectedAgentNodes: readonly CreationFlowNode[];
  /** The board as one loop of this turn sees it - see `canvasTurnSnapshot`. */
  turnSnapshot: (board: readonly CreationFlowNode[]) => string;
  /** The canvas's tail for the Brain's own run, after the shared settle: what the turn did to the board. */
  settleBrainRun: (settled: BrainRunSettled, state: CanvasTurnState) => void;
}

/** The synthesis request: what the invited agents said, then what is owed. */
export function synthesisPrompt(request: string, replies: ReadonlyArray<{ name: string; text: string }>): string {
  const said = replies.map((reply) => `${reply.name}: ${reply.text}`).join('\n\n');
  return `${request}\n\nThe invited agents have each replied, under their own names:\n\n${said}\n\nComplete the user's requested outcome from what they said: resolve disagreements and make the final Canvas changes. Do not repeat or rewrite their replies, and never speak for an agent who did not reply. End with a short summary: one line per agent with their key point, then what was actually created.`;
}

/** What a specialist with no runtime behind it is asked. */
export const specialistPrompt = (request: string): string => `Contribute a specialist perspective to this request:\n\n${request}`;

/**
 * Run the turn's shared runs and resolve with the Brain's answer.
 *
 * A Stop is the shared run store's (`stopRun(runKey)`). It aborts whichever run is live; the stretches BETWEEN runs (the canonical
 * group turn, the gap from one specialist to the next) have no run to abort, so the sequence also watches the same Stop
 * (`watchRunStop`) and ends at the next boundary: no further turn starts after a Stop.
 */
export async function runCanvasGroupTurn(ctx: CanvasGroupTurnContext): Promise<string> {
  const stop = watchRunStop(canvasRunKey(ctx.sessionId));
  try {
    return await sequenceGroupTurn(ctx, stop.signal);
  } finally {
    stop.dispose();
  }
}

function ownerPickFor(selection: CanvasGroupTurnContext['modelSelection']) {
  if (selection.mode === 'model') return { model: selection.model, modelStrict: true };
  const routingMode = routingModeForSelection(selection);
  return routingMode ? { routingMode } : {};
}

async function sequenceGroupTurn(ctx: CanvasGroupTurnContext, stopSignal: AbortSignal): Promise<string> {
  const { appendTimeline, autoApplyRef, brainId, canvasActions, canvasNotices, connectedAgentNodes, describeTurnError, evermindProjectId, journalRef, memoryEnabled, modelSelection, runShaping, nodes, persistence, request, requestMessageId, resolvedScopeMode, scopedNodeIds, sessionId, sessionMode, setActiveAgentIds, setNodes, stage, t, timeline, title, turnSnapshot, turnToolCallsRef, settleBrainRun, windowSources, pickFallbackModel } = ctx;
  // The phase someone CHOSE for this canvas is the arc stage the gateway nudges its role/cost ordering by; undefined sends nothing.
  const arcStage = readChosenCanvasPhase(sessionId);
  const runKey = canvasRunKey(sessionId);
  const ownerSelection = ownerPickFor(modelSelection);
  // Every specialist, clone and synthesis shares one permission ceiling, even across login.
  const { stream, allowsConnected } = bindWorldRun(persistence === 'server' ? brainConfig : guestBrainConfig, {
    ...ownerSelection, persistence, projectId: evermindProjectId,
  });
  const runIdOf = (part: string) => `canvas:${requestMessageId}:${part}`;
  const brain = { kind: 'brain', ref: 'brain', name: 'Brain' } as const;
  // The board Evermind's pack picker narrows the ONE shared knowledge recall; no selection ⇒ every project pack.
  const memory = canvasMemoryPorts({ projectId: evermindProjectId, persistence, memoryEnabled, packIds: selectedPacksForProject(nodes, evermindProjectId) });
  const scope = { scope: resolvedScopeMode, objectIds: [...scopedNodeIds] };
  const history = canvasTranscriptForModel(timeline);
  const replies: Array<{ name: string; text: string }> = [];
  /** A Stop ends the sequence at the next boundary - the same rejection a stopped run settles with. */
  const ensureNotStopped = (): void => { if (stopSignal.aborted) throw new CanvasRunAbortedError(); };

  /** One shared turn on the session's key. The model choice is passed exactly as the web chat passes it; a hand-off never re-pins it. */
  const turn = (part: string, prompt: string, extra: { participant?: { ref: string; name: string; instructions?: string }; author: { kind: 'agent' | 'brain'; ref: string; name: string }; actions: typeof canvasActions; afterSettle?: (settled: BrainRunSettled, state: CanvasTurnState) => void; /** An Agent Flow child: its own run cell, the model fields its role's plan gives it and what THE child seam prepared. */ child?: { runKey: string; pick: ChildPick; start: ChildStartRequest }; agentFlow?: string }): Promise<string> => {
    // No turn starts after a Stop, whichever boundary it landed on.
    ensureNotStopped();
    return runCreationCanvasAi({
    prompt,
    stream,
    runKey: extra.child?.runKey ?? runKey,
    runId: runIdOf(part),
    // The clone keeps the canvas's own standing (its system block, persona and author); from the seam it takes the lineage and,
    // for a `code` / `review` role only, the engineering standards block.
    ...(extra.child ? { childLineage: extra.child.start.lineage, ...(extra.child.start.standards ? { childStandards: extra.child.start.standards } : {}) } : {}),
    canvasSnapshot: turnSnapshot(stage.nodes()),
    persistence,
    canvasActions: extra.actions,
    notices: canvasNotices,
    ...(extra.child ? childModelFields(extra.child.pick) : ownerSelection),
    ...(extra.agentFlow ? { agentFlow: extra.agentFlow } : {}),
    ...(arcStage ? { arcStage } : {}),
    effort: runShaping.effort,
    thinking: runShaping.thinking,
    webBrowsing: runShaping.webBrowsing,
    autoApprove: () => autoApplyRef.current,
    ...(memory.evermind ? { evermind: memory.evermind } : {}),
    ...(memory.prefetch ? { prefetch: memory.prefetch } : {}),
    ...(memory.recall ? { recall: memory.recall } : {}),
    ...(windowSources ? { windowSources } : {}),
    ...(pickFallbackModel ? { pickFallbackModel } : {}),
    conversation: history,
    ...(extra.participant ? { participant: extra.participant } : {}),
    mode: sessionMode,
    projectId: evermindProjectId,
    runPersistence: canvasTurnPersistence({ appendTimeline, scope, author: extra.author, rowKey: `${requestMessageId}:${part}`, toolsSoFar: () => [...turnToolCallsRef.current] }),
    // Every call, as it returns: the trace already shows it; journalling it puts the CALLS beside the timings and the user's actions in one
    // ordered record. A FAILURE JOURNALS ITS REASON - "error" is the one thing the reader already knows from `ok: false`.
    onToolDone: ({ name, outcome, durationMs, isError }) => {
      journalRef.current.record({
        kind: 'tool', label: name, at: new Date().toISOString(), durationMs,
        ...(isError ? { ok: false } : {}),
        detail: isError ? safeTraceJson(outcome) || 'error' : 'tool',
      });
      if (!isError) turnToolCallsRef.current.add(name);
    },
    ...(extra.afterSettle ? { afterSettle: extra.afterSettle } : {}),
    });
  };

  // `@agent` of the app's own workforce: handed to that agent first, deterministically; it answers in Chat itself.
  const workforce = publishedWorkforceFor(sessionId);
  const directed = workforce ? directMentionedAgents(request, workforce.org.agents, workforce.workforce) : [];
  const { agents: carded, objectIds: canonicalObjectIds } = canonicalTurnAgents(connectedAgentNodes, agentIdentities([], getStoredTenant()?.id));
  const reportGroupFailure = (error: unknown, part: string) => {
    const detail = describeTurnError(error, 'noticeAgentGroupFailed');
    appendTimeline('system', t('noticeAgentGroupTurnFailed', { reason: detail }), { ...scope, error: true }, `${requestMessageId}:${part}`);
  };
  ensureNotStopped();
  // Canonical replies run on a separate server runtime with no Free funding guarantee.
  const assigned = persistence === 'server' && request.includes('@') && allowsConnected()
    ? await readNamedAssignedAgents(sessionId, request, carded).catch((error: unknown) => { reportGroupFailure(error, 'session-agents-error'); return []; })
    : [];
  ensureNotStopped();
  const canonicalAgents = [...carded, ...assigned];
  if (persistence === 'server' && canonicalAgents.length && allowsConnected()) {
    try {
      const existingChatId = nodes.find((node) => node.data.kind === 'chat')?.data.resourceId?.match(/^chat:(\d+)$/)?.[1];
      const projectId = canvasProjectNodes(nodes).map((node) => canvasProjectId(node.data))[0] ?? null;
      const groupTurn = await runCanonicalCanvasGroupTurn({
        chatId: existingChatId ? Number(existingChatId) : null,
        title, projectId, sessionId, prompt: request, agents: canonicalAgents, signal: stopSignal,
      });
      setNodes((current) => current.map((node) => node.id === brainId ? { ...node, data: { ...node.data, resourceId: `chat:${groupTurn.chatId}`, status: 'Canonical group chat' } } : node));
      for (const { agent, message } of groupTurn.contributions) {
        appendTimeline('assistant', message.content, { ...scope, authoredBy: { kind: 'agent', ref: agent.ref, name: agent.name } }, `${requestMessageId}:agent:${agent.ref}`);
        replies.push({ name: agent.name, text: message.content });
        setActiveAgentIds((current) => {
          const next = new Set(current);
          const canvasAgent = connectedAgentNodes.find((candidate) => candidate.data.resourceId === `agent:${agent.ref}` || candidate.data.agentRef === agent.ref);
          if (canvasAgent) next.delete(canvasAgent.id);
          return next;
        });
      }
    } catch (error) {
      // A stopped run is the user's decision, not a group-turn failure.
      if (isCanvasRunAborted(error) || stopSignal.aborted) throw error instanceof CanvasRunAbortedError ? error : new CanvasRunAbortedError();
      reportGroupFailure(error, 'agent-group-error');
    }
    // A Stop that landed while the canonical turn was answering ends the sequence before any specialist or the Brain starts.
    ensureNotStopped();
  }
  // AGENTS WITH NO RUNTIME BEHIND THEM still answer, in their own names. On a board that lives only on this device that is every card:
  // each is a local persona with the canvas tools, never presented as a canonical agent. On a signed-in board it is the cards the canonical
  // turn could not reach, and those answer TALK-ONLY, with no canvas tools.
  const draftAgentNodes = persistence === 'server' ? connectedAgentNodes.filter((node) => !canonicalObjectIds.has(node.id)) : connectedAgentNodes;
  for (const agent of draftAgentNodes) {
    const name = agent.data.title || 'Draft specialist';
    try {
      const text = await turn(`agent:${agent.id}`, specialistPrompt(request), {
        participant: { ref: agent.id, name, instructions: canvasDraftPersona(name, agent.data) },
        author: { kind: 'agent', ref: agent.id, name },
        actions: persistence === 'server' ? [] : canvasActions,
      });
      if (text.trim()) replies.push({ name, text: text.trim() });
    } catch (error) {
      // Brain synthesis still runs with the available replies - unless the user stopped the turn, which ends every remaining specialist too.
      if (isCanvasRunAborted(error) || stopSignal.aborted) throw error instanceof CanvasRunAbortedError ? error : new CanvasRunAbortedError();
      // The failure is reported, never swallowed: a timeline row names the specialist and the reason, and the journal keeps the entry.
      const reason = describeTurnError(error, 'noticeAgentGroupFailed');
      appendTimeline('system', t('noticeSpecialistTurnFailed', { name, reason }), { ...scope, error: true }, `${requestMessageId}:agent:${agent.id}:error`);
      journalRef.current.record({ kind: 'turn', label: 'brain.specialist', at: new Date().toISOString(), ok: false, detail: `${name}: ${reason}` });
    } finally {
      setActiveAgentIds((current) => {
        const next = new Set(current);
        next.delete(agent.id);
        return next;
      });
    }
  }
  ensureNotStopped();
  // A synthesis only when there is something to synthesize; otherwise the Brain answers the request itself - told,
  // when it named workforce agents, that they already have it.
  const brainRequest = directed.length > 0 ? directedPrompt(request, directed) : request;
  // Auto Flow: a Work turn names who executes and who reviews, and may spawn them (the shared spawn_agent, bound to this tab). Absent ⇒ the Brain alone.
  const flow = await webFlowTurn({
    sessionId, sessionMode, runKey,
    ownerPick: ownerSelection,
    childKey: (n) => childRunKey(runKey, n),
    signal: stopSignal,
    onSameModelReview: (model) => appendTimeline('system', t('noticeReviewSameModel', { model }), { ...scope }, `${requestMessageId}:review-same-model:${model}`),
    runClone: async (child) => {
      // A Stop of the owner is the child's Stop too.
      const onStop = () => stopRun(child.key);
      stopSignal.addEventListener('abort', onStop);
      try {
        // THE child seam every surface's clone passes (`spawnChild` → `prepareChildStart`): it validates the start, names the lineage and
        // decides by role whether the child reads the engineering standards (a `code` / `review` child does).
        return await spawnChild({
          parentRunId: runIdOf(brain.ref), entryPoint: 'canvas', depth: 1,
          owner: brain.name, task: briefOf(child.task, child.context), role: child.role,
        }, {
          openRun: (start) => turn(`child:${child.n}`, start.prompt, {
            author: { kind: 'agent', ref: `child-${child.n}`, name: child.label },
            // A child whose role does not edit (review, verify, plan, explore) gets only the board's read actions (the shared role rule).
            actions: actionsForChildRole(child.role, canvasActions),
            child: { runKey: child.key, pick: child.pick, start },
          }),
        });
      } finally {
        stopSignal.removeEventListener('abort', onStop);
      }
    },
  });
  try {
    return await turn(brain.ref, replies.length > 0 ? synthesisPrompt(brainRequest, replies) : brainRequest, {
      author: brain,
      actions: flow ? [...canvasActions, flow.spawn as (typeof canvasActions)[number]] : canvasActions,
      ...(flow ? { agentFlow: flow.directive } : {}),
      afterSettle: settleBrainRun,
    });
  } finally {
    // The owner turn ended: its writers and the notices told go with it.
    flow?.dispose();
  }
}
