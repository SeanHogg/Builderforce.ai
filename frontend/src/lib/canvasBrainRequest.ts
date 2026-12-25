import {
  buildComposerDirectives,
  effortProfile,
  reasoningForRun,
  resolveBrainStream,
  toolNamed,
  toolRequestPorts,
  type BrainRunPersistence,
  type BrainRunRequest,
  type BrainRunSettled,
  type BrainStreamFn,
  type ChatCompletionMessage,
  type ChatMode,
  type EvermindRunHooks,
  type RunWindowSources,
} from '@seanhogg/builderforce-brain-embedded';
import type { RecallSource, RunRef } from '@builderforce/agent-run';
import type { PrefetchPort } from '@builderforce/prefetch';
import { brainConfig } from '@/lib/brain/runtime';
import { guestBrainConfig } from '@/lib/brain/guestRuntime';
import { browserOnDeviceTasks } from '@/lib/brain/onDeviceTasks';
import { reportWebRunOutcome } from '@/lib/brain/webRunOutcome';
import { recordedFailure } from '@/lib/reportError';
import type { BrainEffort } from '@/lib/brain';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { canvasSystemMessages } from '@/lib/canvasAiSystemPrompt';
import { canvasDeliveryRungs } from '@/lib/canvasDeliveryRungs';
import { canvasNeedsConfirm, canvasRunTool, canvasToolSpecs, type CanvasToolPortDeps } from '@/lib/canvasToolPort';
import type { CanvasToolCatalog } from '@/lib/canvasToolCatalog';
import type { CanvasTurnState } from '@/lib/canvasTurnState';

/**
 * A canvas turn as the shared run's REQUEST (PRD 51): DATA and PORTS, nothing that runs.
 *
 * `startRun(canvasRunKey, request)` is the one driver every surface calls. The canvas supplies what only it knows - its tool
 * catalog, its system block (the canvas prompt and the board snapshot), its extra delivery rungs, where rows are stored and what
 * happens to the board at settle - and the run owns the rest: the model transport and its failover, the output ceiling and idle
 * timeout, the tool selection, compaction, the delivery ledger, the activity row, the trace and the diagnostics.
 */
export interface CanvasBrainRequestInput {
  /** What this run is asked: the user's request, or a specialist's / synthesis prompt for a group turn. */
  prompt: string;
  /** The board as this turn sees it. */
  canvasSnapshot: string;
  persistence: 'local' | 'server';
  catalog: CanvasToolCatalog;
  state: CanvasTurnState;
  /** The session's earlier turns, seeded the first time the run's cell is touched. */
  history: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  participant?: { ref: string; name: string; instructions?: string };
  mode?: ChatMode;
  projectId?: number | null;
  model?: string;
  modelStrict?: boolean;
  routingMode?: 'auto' | 'byo_pool';
  /** Models the gateway routes around (an Agent Flow reviewer avoids the writer's). */
  excludeModels?: readonly string[];
  /** The exclusion is BINDING (a reviewer): enforced where the client chooses a model, and a turn an excluded model served is reported. */
  excludeModelsBinding?: boolean;
  onExcludedModelServed?: (model: string) => void;
  /** The Agent Flow directive of a Work turn, appended to the system block. */
  agentFlow?: string;
  /** A `code` / `review` clone child's engineering standards block from THE child seam (`prepareChildStart`), ahead of the system block. */
  childStandards?: string;
  arcStage?: CanvasPhase;
  /** The shared, persisted run shaping (Balanced, thinking off by default). */
  effort: BrainEffort;
  thinking: boolean;
  webBrowsing?: boolean;
  /** Read live, so a mid-run Auto toggle is honoured. */
  autoApprove: () => boolean;
  /** The shared recall, memory-first answer and learn hooks (D5: on for the canvas). */
  evermind?: EvermindRunHooks;
  /** The shared PreFetch port (D5: on for the canvas). */
  prefetch?: PrefetchPort;
  /** The project's knowledge recall, the web chat's own (`webKnowledgeRecallSource`): the run's context pack reads it once, before turn 1. */
  recall?: RecallSource;
  /** Where the run's window fit learns a model's window - the web chat's `browserRunWindowSources`. */
  windowSources?: RunWindowSources;
  /** The shared failover selector (`webPickFallbackModel`), exactly what the web chat passes: the delivery ladder's hand-off rungs need it. */
  pickFallbackModel?: BrainRunRequest['pickFallbackModel'];
  runId?: RunRef;
  /** The canvas session timeline, as the run's persistence port. */
  runPersistence: BrainRunPersistence;
  afterSettle: (settled: BrainRunSettled) => void | Promise<void>;
  onToolDone?: CanvasToolPortDeps['onToolDone'];
  /**
   * The model port, replaced ONLY by the pipeline bench's driver (`components/creation-canvas/bench/benchDriver.ts`) with the bench's cassette model.
   * Absent (every product caller) ⇒ the config's own stream, exactly as before.
   */
  stream?: BrainStreamFn;
  /**
   * The run's event-sink seam (`BrainRunRequest.decorateEvents`), set ONLY by the pipeline bench's driver
   * (`components/creation-canvas/bench/benchDriver.ts`). Absent (every product caller) ⇒ the request carries no such key.
   */
  workspaceFiles?: BrainRunRequest['workspaceFiles'];
  decorateEvents?: BrainRunRequest['decorateEvents'];
}

/** The system block: the canvas prompt and the board snapshot. The conversation and the request ride the shared run's own transcript. */
export function canvasSystemBlock(input: Pick<CanvasBrainRequestInput, 'prompt' | 'canvasSnapshot' | 'persistence' | 'participant' | 'mode' | 'projectId'>): string {
  return canvasSystemMessages({
    prompt: input.prompt,
    canvasSnapshot: input.canvasSnapshot,
    persistence: input.persistence,
    // The shared run's recall (and the knowledge-pack cards its hooks merge in) fills the memory block.
    memoryBlock: '',
    ...(input.participant ? { participant: input.participant } : {}),
    ...(input.mode ? { mode: input.mode } : {}),
    ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
    conversation: [],
  }).filter((message) => message.role === 'system').map((message) => String((message as ChatCompletionMessage).content)).join('\n\n');
}

/** The arc stage the gateway nudges its role/cost ordering by, riding every wire request of the run. */
function withArcStage(stream: BrainStreamFn, arcStage: CanvasPhase | undefined): BrainStreamFn {
  return arcStage ? (opts, handlers) => stream({ ...opts, arcStage }, handlers) : stream;
}

export function buildCanvasBrainRequest(input: CanvasBrainRequestInput): BrainRunRequest {
  const config = input.persistence === 'server' ? brainConfig : guestBrainConfig;
  const toolPort = { state: input.state, autoApprove: input.autoApprove, ...(input.onToolDone ? { onToolDone: input.onToolDone } : {}) };
  return {
    entryPoint: 'canvas',
    // The run's uniform outcome row (PRD 35 section 8.2) goes to the one write-back door, ambient and skipped on a guest board.
    reportRunRecord: reportWebRunOutcome,
    ...(input.runId ? { runId: input.runId } : {}),
    // A code / review clone child's standards open its prompt, then the canvas's own block (and a Work turn's Agent Flow) as before.
    resolvedSystemPrompt: [input.childStandards, canvasSystemBlock(input), buildComposerDirectives({ effort: input.effort, web: !!input.webBrowsing }), input.agentFlow].filter(Boolean).join('\n\n'),
    // The canvas opts into the assembled opening (`assembleOpening`) with no fields of its own: an owner turn whose catalog can
    // change code (the build tools) then opens with the engineering standards; a clone child stays role-gated (`childLineage`).
    opening: {},
    // Where each round trip runs is the config's: the Brain's own stream (so an unpinned, tool-free turn may be served on the
    // browser's model first). The failover policy and the model hand-off are the stream's and the run's, never re-pinned here.
    stream: withArcStage(input.stream ?? resolveBrainStream(config), input.arcStage),
    ...(input.workspaceFiles ? { workspaceFiles: input.workspaceFiles } : {}),
    ...(input.decorateEvents ? { decorateEvents: input.decorateEvents } : {}),
    persistence: {
      ...input.runPersistence,
      authoredSlides: () => input.state.authoredSlides,
      async deliverSlides({ title, markdown }) {
        if (input.state.participant || input.childStandards) return;
        const args = { kind: 'slides', title, fields: { markdown } };
        if (!input.state.authoredSlides) {
          if (canvasNeedsConfirm(toolPort)({ name: 'canvas_add_object', args })) return;
          await canvasRunTool(toolPort)('canvas_add_object', args);
          if (!input.state.authoredSlides) throw new Error(input.state.lastToolError || 'slides.board.write');
        }
        const { exportPptx } = await import('./exportApi');
        await exportPptx(input.state.authoredSlides.markdown, input.state.authoredSlides.title);
      },
    },
    // A canvas session has no server chat of its own: no chat id leaves the machine, the board's timeline is the store.
    serverChatId: null,
    userTurn: input.prompt,
    seed: input.history.filter((message) => message.role !== 'system') as BrainRunRequest['seed'],
    tools: canvasToolSpecs(input.catalog.actions),
    ...(input.catalog.wireToolNames.length ? { wireToolNames: input.catalog.wireToolNames } : {}),
    runTool: canvasRunTool(toolPort),
    needsConfirm: canvasNeedsConfirm(toolPort),
    // The actions that claim something when their call is REQUESTED (a spawn's writer, before the approval prompt) hear it here.
    ...toolRequestPorts((name) => toolNamed(input.state.byName.values(), name), (name, error) => recordedFailure(`The ${name} request hook failed`, undefined)(error)),
    deliveryRungs: canvasDeliveryRungs(input.state),
    afterSettle: input.afterSettle,
    ...(input.model ? { model: input.model, modelStrict: input.modelStrict === true } : {}),
    ...(input.routingMode ? { routingMode: input.routingMode } : {}),
    ...(input.excludeModels?.length ? { excludeModels: input.excludeModels } : {}),
    ...(input.excludeModelsBinding ? { excludeModelsBinding: true } : {}),
    ...(input.onExcludedModelServed ? { onExcludedModelServed: input.onExcludedModelServed } : {}),
    maxTokens: effortProfile(input.effort).maxTokens,
    reasoning: reasoningForRun({ effort: input.effort, thinking: input.thinking }),
    onDeviceTasks: browserOnDeviceTasks(),
    chatMode: input.mode ?? 'chat',
    ...(input.projectId != null ? { projectId: input.projectId } : {}),
    ...(input.evermind ? { evermind: input.evermind } : {}),
    ...(input.prefetch ? { prefetch: input.prefetch } : {}),
    ...(input.recall ? { recall: input.recall } : {}),
    ...(input.windowSources ? { windowSources: input.windowSources } : {}),
    ...(input.pickFallbackModel ? { pickFallbackModel: input.pickFallbackModel } : {}),
  };
}
