/** Settling one Brain turn — record its answer and stage its proposals, or record why it failed. */
import { trackActivity } from '@/lib/activity/tracker';
import { canvasSurface } from '@/lib/canvasHost';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { isSessionHeld, SessionChangedError } from '@/lib/activeCanvasSyncStatus';
import { isCanvasRunAborted } from '@/lib/canvasAiErrors';
import { recoverIfChunkLoadError } from '@/lib/chunkErrorRecovery';
import { canvasChangesCanAutoApply, type ProposedCanvasChange } from '@/domains/canvas/domain/canvasChange';
import { associateBrainWithArtifacts } from '@/domains/canvas/domain/canvasBoard';
import type { CanvasJournal } from '@/lib/canvasActionJournal';
import type { ExecutiveCanvasWorkflow, PromptUseCase } from '@/lib/templates/promptUseCases';
import type { CreationObjectKind } from '../types';
import type { CanvasTurnDeps } from '../hooks/useCanvasBrainTurn';
import { modelRefusalAction } from './modelRefusal';

/** What settling a turn reads: the board's live deps plus the facts this turn fixed when it began. */
export interface CanvasTurnSettleContext extends Pick<CanvasTurnDeps,
  | 'appendTimeline' | 'autoApplyRef' | 'describeTurnError' | 'effectiveSelectedIds'
  | 'nodes' | 'persistence' | 'resolvedScopeMode' | 'scopedNodeIds' | 'sessionId'
  | 'setAcceptedProposalIds' | 'setActiveAgentIds' | 'setAutoApplyPending' | 'setEdges' | 'setGuestLimit'
  | 'setModelRefusal' | 'setNodes' | 'setNotice' | 'setProposedChanges' | 'stage' | 't'> {
  /** The user's request, trimmed. */
  request: string;
  /** The transcript id of the request — every line this turn writes is keyed off it. */
  requestMessageId: string;
  /** The Brain object this turn answered through. */
  brainId: string;
  /** `performance.now()` when the turn began. */
  promptStartedAt: number;
  /** Where a failed outcome write is reported (the board's action journal). */
  journalRef?: CanvasTurnDeps['journalRef'];
  /** Closes the turn's journal span. */
  turnDone: ReturnType<CanvasJournal['begin']>;
  /** The executive use case the prompt carried a contract for, if any. */
  executiveUseCase: PromptUseCase | null;
  executiveWorkflow: ExecutiveCanvasWorkflow | null;
}

/**
 * The shared run settled (PRD 51 `afterSettle`): the reply is already saved by the run's persistence port, so this stages what the
 * turn proposed, applies what may apply on its own, checks the executive contract and reports the outcome.
 *
 * `unverified` is the notice for an answer that CLAIMS a canvas change nobody made (`unverifiedCreationClaim`): the saved reply
 * cannot be rewritten, so it is recorded beside it as a failed-turn row the model never reads back.
 */
export function settleCanvasTurnSuccess(ctx: CanvasTurnSettleContext, answer: string, outcome: { aborted: boolean; unverified?: string | null }): void {
  const { appendTimeline, autoApplyRef, brainId, effectiveSelectedIds, executiveUseCase, executiveWorkflow, nodes, persistence, promptStartedAt, request, requestMessageId, resolvedScopeMode, scopedNodeIds, sessionId, setAcceptedProposalIds, setActiveAgentIds, setAutoApplyPending, setEdges, setGuestLimit, setNodes, setNotice, setProposedChanges, stage, t, turnDone } = ctx;
  // A run the user stopped has no result to record. `stopCanvasRun` already
  // unwound the UI and wrote the "you stopped this" line; a late answer from a
  // request that was already in flight must not overwrite it. The journal still
  // closes the turn: returning with the span open is a `brain.turn` that "never
  // completed" in the next diagnostics report, for a turn that did.
  if (outcome.aborted) {
    turnDone({ ok: false, detail: 'stopped by user' });
    return;
  }
  // A turn that ran at all means the allowance is no longer spent (a new day,
  // or they took the account) — retire the conversion CTA the refusal armed.
  setGuestLimit(null);
  const changes = stage.drain();
  const changedKinds = new Set(changes.flatMap((change) => {
    if (change.type === 'object.add') return [change.node.data.kind];
    if ('objectId' in change) {
      const target = nodes.find((node) => node.id === change.objectId)
        ?? changes.find((candidate): candidate is Extract<ProposedCanvasChange, { type: 'object.add' }> => candidate.type === 'object.add' && candidate.node.id === change.objectId)?.node;
      return target ? [target.data.kind] : [];
    }
    return [];
  }));
  const executiveContractSatisfied = !executiveWorkflow || executiveWorkflow.outputs.some((kind) => changedKinds.has(kind as CreationObjectKind));
  turnDone({ ok: executiveContractSatisfied, detail: `${changes.length} proposed change(s)${executiveUseCase ? ` · ${executiveUseCase.id} ${executiveContractSatisfied ? 'complete' : 'incomplete'}` : ''}` });
  const shouldAutoApply = changes.length > 0 && (autoApplyRef.current || canvasChangesCanAutoApply(changes));
  if (outcome.unverified) {
    appendTimeline('system', outcome.unverified, { scope: resolvedScopeMode, objectIds: [...scopedNodeIds], error: true }, `${requestMessageId}:unverified`);
  }
  if (answer.trim()) {
    setNodes((current) => current.map((node) => node.id === brainId ? { ...node, data: { ...node.data, subtitle: request, aiResponse: answer.trim() } } : node));
    const promptTargets = effectiveSelectedIds.filter((id) => id !== brainId && nodes.some((node) => node.id === id && node.data.kind !== 'chat'));
    if (promptTargets.length) setEdges((current) => associateBrainWithArtifacts(current, brainId, promptTargets));
  }
  if (!executiveContractSatisfied && executiveUseCase && executiveWorkflow) {
    appendTimeline('system', `${executiveUseCase.label} is incomplete: the run did not successfully create or update an allowed ${executiveWorkflow.outputs.join(' or ')} Canvas object.`, { scope: resolvedScopeMode, objectIds: [...scopedNodeIds], error: true }, `${requestMessageId}:use-case-incomplete`);
  }
  if (changes.length) {
    setProposedChanges(changes);
    setAcceptedProposalIds(new Set(changes.map((change) => change.id)));
    // Basic, non-destructive canvas output (including authored visual/image
    // objects and the response attached to them) applies immediately. A
    // user should not have to approve the ordinary result of their own
    // prompt, and on mobile the review surface may not be visible yet.
    setAutoApplyPending(shouldAutoApply);
  }
  setActiveAgentIds(new Set());
  setNotice(!executiveContractSatisfied && executiveUseCase
    ? `${executiveUseCase.label} did not produce its required Canvas artifact.`
    : changes.length ? t(shouldAutoApply ? 'noticeApplyingBrainChanges' : 'noticeBrainChangesAwaitReview', { count: changes.length }) : t('noticeBrainFinished'));
  trackActivity('creation_ai_evaluation_completed', { sessionId, metadata: { clientSurface: canvasSurface(), proposedChangeCount: changes.length, objectKinds: [...new Set(nodes.map((node) => node.data.kind))], ...(executiveUseCase ? { useCaseId: executiveUseCase.id, contractSatisfied: executiveContractSatisfied } : {}) } });
  if (persistence === 'server') void creationSessionsApi.recordOutcome(sessionId, { correlationId: requestMessageId, action: 'prompt.evaluate', phase: executiveContractSatisfied ? 'succeeded' : 'failed', actorType: 'brain', durationMs: performance.now() - promptStartedAt, metricKey: 'artifacts_proposed', metricValue: changes.length, unit: 'count', metadata: executiveUseCase ? { useCaseId: executiveUseCase.id, contractSatisfied: executiveContractSatisfied, allowedOutputs: executiveWorkflow?.outputs } : undefined }).catch((outcomeError) => reportOutcomeFailure(ctx.journalRef, outcomeError));
}

/** The outcome write failed: the journal (the diagnostics report's record of the board's actions) keeps the reason. */
export function reportOutcomeFailure(journalRef: CanvasTurnSettleContext['journalRef'], error: unknown): void {
  if (error instanceof SessionChangedError) return;
  journalRef?.current.record({ kind: 'turn', label: 'prompt.outcome', at: new Date().toISOString(), ok: false, detail: error instanceof Error ? error.message : String(error) });
}

/**
 * The turn threw BEFORE it had a settle context (while setting itself up - writing its request into the transcript, laying out the
 * board): there is no span to close and no transcript row to key a failure on, so the reason goes where the person and the
 * diagnostics report both see it - the board's notice and the action journal.
 */
export function reportTurnSetupFailure(deps: Pick<CanvasTurnSettleContext, 'describeTurnError' | 'journalRef' | 'setActiveAgentIds' | 'setNotice'>, error: unknown): void {
  const detail = deps.describeTurnError(error, 'noticeBrainFailed');
  deps.journalRef?.current.record({ kind: 'turn', label: 'brain.turn', at: new Date().toISOString(), ok: false, detail });
  deps.setActiveAgentIds(new Set());
  deps.setNotice(detail);
  // A chunk of an earlier deploy (a long-open tab): this catch swallows it, so it reaches the one guarded reload from here.
  recoverIfChunkLoadError(error);
}

/** The turn threw: close it as stopped, or record the failure where the user and diagnostics see it. */
export function settleCanvasTurnFailure(ctx: CanvasTurnSettleContext, error: unknown): void {
  const { appendTimeline, describeTurnError, executiveUseCase, persistence, promptStartedAt, request, requestMessageId, resolvedScopeMode, scopedNodeIds, sessionId, setActiveAgentIds, setModelRefusal, setNotice, turnDone } = ctx;
  if (isCanvasRunAborted(error)) {
    // Stop is not a failure. The journal still closes the turn (an open span
    // would make the next diagnostics report unreadable), and the transcript
    // entry was written by `stopCanvasRun` at the moment the user asked.
    turnDone({ ok: false, detail: 'stopped by user' });
    // The server keeps the stop as the turn's outcome, keyed by the request's id (the shared run has no narrated `turn` to read it from).
    if (persistence === 'server') void creationSessionsApi.recordOutcome(sessionId, { correlationId: requestMessageId, action: 'prompt.evaluate', phase: 'failed', actorType: 'user', durationMs: performance.now() - promptStartedAt, metadata: { stopped: true } }).catch((outcomeError) => reportOutcomeFailure(ctx.journalRef, outcomeError));
    return;
  }
  const detail = describeTurnError(error, 'noticeBrainFailed');
  turnDone({ ok: false, detail });
  // NO MODEL COULD TAKE IT: a verdict with remedies (Switch to Hybrid, Download a local
  // model, Pick a model). It is THE banner beside the conversation, holding the request so
  // "Switch to Hybrid" re-sends it — not a plain system line that names the fix and offers
  // no way to take it (`modelRefusal.ts`). Anything else is narrated in the transcript.
  const refusal = modelRefusalAction(error);
  if (refusal) setModelRefusal({ request, message: detail, action: refusal });
  else appendTimeline('system', detail, { scope: resolvedScopeMode, objectIds: [...scopedNodeIds], error: true }, `${requestMessageId}:error`);
  setActiveAgentIds(new Set());
  setNotice(detail);
  const outcomeWritten = persistence === 'server'
    ? creationSessionsApi.recordOutcome(sessionId, { correlationId: requestMessageId, action: 'prompt.evaluate', phase: 'failed', actorType: 'brain', durationMs: performance.now() - promptStartedAt, metadata: executiveUseCase ? { useCaseId: executiveUseCase.id, contractSatisfied: false } : undefined }).catch((outcomeError) => reportOutcomeFailure(ctx.journalRef, outcomeError))
    : Promise.resolve();
  // `ChunkLoadError: Loading chunk 53615 failed` — the turn lazily loaded a chunk the last deploy removed. Only once the
  // failure's outcome write has settled (a reload must not cut it off): the ONE guarded reload, which an unsaved board
  // holds back (`holdChunkReloadWhile`) — then, or once the reload is spent, the "new version" notice instead. A write that
  // waits for the server to hold the session is not waited for: that may never come.
  void (isSessionHeld(sessionId) ? outcomeWritten : Promise.resolve()).finally(() => recoverIfChunkLoadError(error));
}
