/**
 * The canvas surface's pipeline-bench driver (docs/specs/pipeline-bench.md §4): one bench prompt through the REAL canvas turn,
 * `runCreationCanvasAi` → `buildCanvasBrainRequest` → the shared `startRun`, with only the model port replaced by the bench's
 * (`BenchModel.decorateStream`, through the request's `stream` seam; every product caller leaves it unset). The board is a guest
 * (local) board, empty, and its tools are the canvas's PRODUCTION inline vocabulary (`canvasInlineActions` over the board's real
 * proposal stage, `createBoardStage`, narrowed as a guest board narrows it: no account-only tool), through the canvas's own
 * catalog loader. A prompt that seeds `memory` reaches the turn through the canvas's own project-memory port (`evermind`), as
 * the kit's in-memory recall of those facts (`benchMemoryRecall`). A Stop ends the turn as stopped, never as a failure. The spans are read from the run's own cell (`getRunWorkflow`) by the ONE reader (D6), and the calls from the run's own event
 * stream (`decorateEvents`, the request's seam; every product caller leaves it unset). Measurement only.
 *
 * Still the bench's, and why: the canvas's server-bound lists (builds, founder ops, equity, hiring, data room, documents, legal,
 * signatures, sell motion, prompt library, app actions) are left out, as they are bound to a signed-in project's API; the board's
 * UI edges (dock panel, account gate prompts, the social feed reader, diagram conversion) are inert, as nobody is looking at a
 * board here. Attached fixtures use the shared read-only tools. The suite still excludes file edits here.
 */

import { dropRun, getRunDeliveredTrace, getRunWorkflow, stopRun, type BrainAction, type BrainStreamFn } from '@seanhogg/builderforce-brain-embedded';
import { canvasToolRequiresAccount } from '@builderforce/creation-canvas-contract';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import type { BenchDriver } from '@builderforce/pipeline-bench/contract';
import { prepareBrowserWorkspace, nextBenchKey, runBenchDriver } from '@builderforce/pipeline-bench/driver-kit';
import { CanvasRunAbortedError } from '@/lib/canvasAiErrors';
import { canvasInlineActions } from '@/components/creation-canvas/actions';
import { createCanvasActionContext, type CanvasActionLive, type CanvasActionStable } from '@/components/creation-canvas/actions/context';
import type { CreationFlowNode } from '@/components/creation-canvas/CreationNode';
import { createBoardStage } from '@/components/creation-canvas/hooks/useCanvasBoardModel';
import { DEFAULT_CANVAS_LAYOUT_WIDTH, type CanvasLayoutViewport } from '@/lib/canvasGridFit';
import { canvasNoticesFrom } from '@/lib/canvasNotices';
import { runCreationCanvasAi } from '@/lib/creationCanvasAi';
import { formatterFor } from '@/i18n/format';

/** Notices and tool copy by their catalog key: the bench reads outcomes, never the viewer's copy. */
const byKey = ((key: string) => key) as unknown;
const NOTICE_KEYS = canvasNoticesFrom(byKey as Parameters<typeof canvasNoticesFrom>[0]);
const BENCH_VIEWPORT: CanvasLayoutViewport = { width: DEFAULT_CANVAS_LAYOUT_WIDTH, narrow: false } as CanvasLayoutViewport;

/** A guest board's production vocabulary, over an empty board. */
function guestBoardActions(sessionId: string): BrainAction[] {
  const nodesRef = { current: [] as CreationFlowNode[] };
  const edgesRef = { current: [] as Edge[] };
  const layoutViewportRef = { current: () => BENCH_VIEWPORT };
  const stage = createBoardStage(nodesRef, edgesRef, { current: byKey } as never, layoutViewportRef);
  const refused = (tool: string) => ({ requiresAccount: true as const, tool, error: 'This board has no account.' });
  const liveRef = {
    current: {
      nodes: nodesRef.current,
      scopedNodeIds: new Set<string>(),
      resolvedScopeMode: 'canvas',
      effectiveSelectedIds: [],
      requireAccount: () => undefined,
      openAccountGate: (tool: string) => refused(tool),
      socialAccountGate: (tool: string) => refused(tool),
      buildSocialFeedNode: async () => ({ ok: false as const, error: 'This board has no account.' }),
      convertObjectToDiagram: async () => ({ ok: false, error: 'Nothing to convert on an empty board.' }),
      localizedTourDefaults: () => ({}),
      recentJournalEvidence: () => [],
      hasApp: () => false,
    } satisfies CanvasActionLive,
  };
  const stable: CanvasActionStable = {
    sessionId,
    persistence: 'local',
    canEdit: true,
    t: byKey as CanvasActionStable['t'],
    tSocial: byKey as CanvasActionStable['tSocial'],
    fmt: formatterFor(),
    stage,
    setDockPanel: () => undefined,
    inFlightRequestRef: { current: '' },
    turnScopeRef: { current: null },
    layoutViewportRef: layoutViewportRef as unknown as CanvasActionStable['layoutViewportRef'],
    inFlightUseCaseIdRef: { current: null },
    turnToolCallsRef: { current: new Set<string>() },
  };
  // As `useCanvasBrainVocabulary` narrows a local board: no tool that needs an account.
  return canvasInlineActions(createCanvasActionContext(stable, liveRef)).filter((action) => !canvasToolRequiresAccount(action.name));
}

export const canvasBenchDriver: BenchDriver = {
  surface: 'canvas',
  start: (prompt, model, signal) => runBenchDriver('canvas', prompt, signal, ({ recorder, prepared: { memory, workspaceFiles } }) => {
    const key = nextBenchKey();
    const runKey = `canvas:bench:${-key}`;
    const canvasActions: BrainAction[] = guestBoardActions(`bench${key}`);
    return {
      stop: () => stopRun(runKey),
      async run() {
        try {
          return {
            outcomeText: await runCreationCanvasAi({
              prompt: prompt.prompt,
              runKey,
              canvasSnapshot: '',
              persistence: 'local',
              canvasActions, workspaceFiles,
              notices: NOTICE_KEYS,
              effort: 'balanced',
              thinking: false,
              autoApprove: () => true,
              stream: recorder.brainStream<BrainStreamFn>(model),
              // The calls are recorded off the run's own event stream, each blocked from its own result.
              decorateEvents: (events) => recorder.events(events),
              // The prompt's memory, through the canvas turn's own project-memory port (seeded off the clock, in `prepare`).
              ...(memory ? { evermind: memory } : {}),
            }),
          };
        } catch (error) {
          // A stopped turn rejects as stopped (`CanvasRunAbortedError`): the run was cancelled, not failed.
          if (error instanceof CanvasRunAbortedError) return { outcomeText: '' };
          throw error;
        }
      },
      readSpans: () => {
        // The cell's spans, and the kernel's settled trace for the efficiency rules.
        recorder.readBrainRun({ workflow: getRunWorkflow(runKey), trace: getRunDeliveredTrace(runKey) });
      },
      dispose: () => { dropRun(runKey); },
    };
  }, { prepare: prepareBrowserWorkspace, workdir: true }),
};
