import { clearRunError, getRunSnapshot, startRun, type BrainRunPersistence, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { buildCanvasBrainRequest } from '@/lib/canvasBrainRequest';
import { loadCanvasToolCatalog } from '@/lib/canvasToolCatalog';
import { newCanvasTurnState } from '@/lib/canvasTurnState';
import type { CanvasAiOptions } from '@/lib/canvasAiRun';

/**
 * Run one canvas turn on the ONE driver every surface calls (PRD 51): build the request from the canvas's data and ports
 * (`canvasBrainRequest.ts`), hand it to the shared `startRun`, and resolve with the answer the run settled on.
 *
 * There is no runner here. The model transport and its failover, the output ceiling and idle timeout, the tool selection, the
 * delivery ladder, compaction, the streamed reply, the activity row, the persisted steps and the diagnostics are the shared run's;
 * what the canvas adds rides the request (its tool catalog, its system block, its delivery rungs, its persistence port and its
 * `afterSettle` tail). A stopped turn rejects with `CanvasRunAbortedError`; a failed one rethrows the very error the stream threw,
 * so `chatErrorAction` reads what it always read.
 */
export async function runCreationCanvasAi(options: CanvasAiOptions): Promise<string> {
  const catalog = await loadCanvasToolCatalog(options.persistence, options.canvasActions);
  const state = newCanvasTurnState({
    prompt: options.prompt,
    notices: options.notices,
    actions: catalog.actions,
    canvasSnapshot: options.canvasSnapshot,
    ...(options.conversation ? { conversation: options.conversation } : {}),
    ...(options.participant ? { participant: options.participant } : {}),
  });
  let answer = '';
  let failure: unknown;
  let stopped = false;
  const base = options.runPersistence ?? keepReplyOnly();
  // The reply the run saves is the turn's answer: whichever port stores it, this reads it back.
  const runPersistence: BrainRunPersistence = {
    ...base,
    sendMessages: async (chatId, rows) => {
      const saved = await base.sendMessages(chatId, rows);
      for (const row of rows) if (row.role === 'assistant') answer = row.content;
      return saved;
    },
  };
  const request = buildCanvasBrainRequest({
    prompt: options.prompt,
    canvasSnapshot: options.canvasSnapshot,
    persistence: options.persistence,
    catalog,
    state,
    history: options.conversation ?? [],
    ...(options.participant ? { participant: options.participant } : {}),
    ...(options.mode ? { mode: options.mode } : {}),
    ...(options.projectId !== undefined ? { projectId: options.projectId } : {}),
    ...(options.model ? { model: options.model, modelStrict: options.modelStrict === true } : {}),
    ...(options.routingMode ? { routingMode: options.routingMode } : {}),
    ...(options.excludeModels?.length ? { excludeModels: options.excludeModels } : {}),
    ...(options.excludeModelsBinding ? { excludeModelsBinding: true } : {}),
    ...(options.onExcludedModelServed ? { onExcludedModelServed: options.onExcludedModelServed } : {}),
    ...(options.agentFlow ? { agentFlow: options.agentFlow } : {}),
    ...(options.childStandards ? { childStandards: options.childStandards } : {}),
    ...(options.arcStage ? { arcStage: options.arcStage } : {}),
    effort: options.effort,
    thinking: options.thinking,
    webBrowsing: options.webBrowsing,
    autoApprove: options.autoApprove ?? (() => false),
    ...(options.evermind ? { evermind: options.evermind } : {}),
    ...(options.prefetch ? { prefetch: options.prefetch } : {}),
    ...(options.recall ? { recall: options.recall } : {}),
    ...(options.windowSources ? { windowSources: options.windowSources } : {}),
    ...(options.pickFallbackModel ? { pickFallbackModel: options.pickFallbackModel } : {}),
    ...(options.runId ? { runId: options.runId } : {}),
    runPersistence,
    ...(options.onToolDone ? { onToolDone: options.onToolDone } : {}),
    ...(options.stream ? { stream: options.stream } : {}),
    ...(options.workspaceFiles ? { workspaceFiles: options.workspaceFiles } : {}),
    ...(options.decorateEvents ? { decorateEvents: options.decorateEvents } : {}),
    afterSettle: async (settled) => {
      if (settled.error !== undefined) failure = settled.error;
      if (settled.kind === 'stopped' || settled.aborted) stopped = true;
      await options.afterSettle?.(settled, state);
    },
  });
  if (options.childLineage) request.childLineage = options.childLineage;
  const outcome = await startRun(options.runKey, request);
  // A second start on a running session joins the live run (its words become that run's next steer): there is no answer of its own.
  if (outcome === 'joined') return '';
  if (stopped) throw new CanvasRunAbortedError();
  // A run that failed BEFORE the shared settle (no model could take it, a refusal at the gateway) never reached `afterSettle`: the cell
  // holds its message and its verdict, and the error carries both so the canvas reads the same remedy the chat banner would.
  const snapshot = getRunSnapshot(options.runKey);
  if (failure === undefined && snapshot.error) failure = Object.assign(new Error(snapshot.error), { errorAction: snapshot.errorAction });
  if (failure !== undefined) {
    // The canvas narrates its own failure (transcript row, notice, outcome record), so the cell does not repeat it as its banner.
    clearRunError(options.runKey);
    throw failure;
  }
  return answer;
}

/** A turn with no timeline of its own (an agent test) keeps nothing but its reply. */
function keepReplyOnly(): BrainRunPersistence {
  let id = 0;
  return {
    sendMessages: async (chatId, rows) => rows.map((row): BrainMessage => {
      id += 1;
      return { id, role: row.role, content: row.content, metadata: row.metadata ?? null, seq: id, createdAt: new Date().toISOString(), chatId } as unknown as BrainMessage;
    }),
  };
}
