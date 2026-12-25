import type {
  BrainAction,
  BrainRunPersistence,
  BrainRunSettled,
  BrainStreamFn,
  ChatMode,
  EvermindRunHooks,
  RunKey,
  RunWindowSources,
} from '@seanhogg/builderforce-brain-embedded';
import type { ChildLineage, EventSink, RecallSource, RunRef } from '@builderforce/agent-run';
import type { PrefetchPort } from '@builderforce/prefetch';
import type { BrainEffort } from '@/lib/brain';
import type { CanvasNotices } from '@/lib/canvasNotices';
import type { CanvasPhase } from '@/lib/canvasPhases';
import type { CanvasToolPortDeps } from '@/lib/canvasToolPort';
import type { CanvasTurnState } from '@/lib/canvasTurnState';

/**
 * What a surface hands ONE canvas turn (`runCreationCanvasAi`, PRD 51). Everything here is DATA or a PORT: the turn itself is the
 * shared `startRun`, so nothing about the model, its failover, the ceilings, the ladder, the activity row or the diagnostics is
 * decided by these options.
 */
export type CanvasAiOptions = {
  prompt: string;
  /** The run cell this turn lives in: the canvas session's key, so Stop, approvals and the live snapshot are the session's. */
  runKey: RunKey;
  runId?: RunRef;
  childLineage?: ChildLineage;
  /**
   * A `code` / `review` clone child's engineering standards block, as THE child seam decided it (`spawnChild` → `prepareChildStart`
   * `standards`). Opens the run's system block; the clone's own standing (the block) is unchanged. Absent for every other turn.
   */
  childStandards?: string;
  canvasSnapshot: string;
  persistence: 'local' | 'server';
  canvasActions: BrainAction[];
  /**
   * Every sentence this turn can return that the MODEL did not write, already in the viewer's language. Required, not defaulted: an
   * English fallback here would be a second source for text the catalogs own.
   */
  notices: CanvasNotices;
  model?: string;
  modelStrict?: boolean;
  routingMode?: 'auto' | 'byo_pool';
  /** Models the gateway routes AROUND for this run (a hint): an Agent Flow reviewer avoids the models that wrote the change. */
  excludeModels?: readonly string[];
  /** The exclusion is BINDING (a reviewer): a failover never lands on an excluded model, and a turn one served is told to `onExcludedModelServed`. */
  excludeModelsBinding?: boolean;
  onExcludedModelServed?: (model: string) => void;
  /** The Agent Flow directive of a Work turn (who executes, who reviews), appended to the system block. Absent ⇒ no roles are named. */
  agentFlow?: string;
  /** The session's chosen phase - the arc stage the gateway nudges its role/cost ordering by. */
  arcStage?: CanvasPhase;
  /** The shared, persisted run shaping: Balanced, thinking off by default. */
  effort: BrainEffort;
  thinking: boolean;
  webBrowsing?: boolean;
  /** Mutating tenant tools run without an in-app confirmation (the shared Auto mode); read live. */
  autoApprove?: () => boolean;
  /** The shared recall, memory-first answer and learn hooks. */
  evermind?: EvermindRunHooks;
  /** The shared PreFetch port. */
  prefetch?: PrefetchPort;
  /** The project's knowledge recall (`webKnowledgeRecallSource`), read into the run's context pack once, before turn 1 - the web chat's own. */
  recall?: RecallSource;
  /** Where the run's window fit learns a model's window (`browserRunWindowSources`) - the web chat's own port. */
  windowSources?: RunWindowSources;
  /** The shared failover selector (`webPickFallbackModel`) - the web chat's own: without it a hand-off rung can never hand off. */
  pickFallbackModel?: (tried: readonly string[]) => string | undefined;
  /** Session-owned transcript: seeded the first time the session's run cell is touched. */
  conversation?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  /** An invited Canvas agent: the turn is authored from this specialist's perspective instead of the coordinating Brain's. */
  participant?: { ref: string; name: string; instructions?: string };
  /** The session's MODE: `chat` (author on the canvas and answer) or `work` (turn the conclusion into a tracked, dispatched ticket). */
  mode?: ChatMode;
  /** The canonical project this session is bound to, when it has one. */
  projectId?: number | null;
  /** Where this turn's rows are stored. Absent: the turn keeps only its reply (an agent test). */
  runPersistence?: BrainRunPersistence;
  /** Every call, as it returns - the board journals them beside the user's own actions. */
  onToolDone?: CanvasToolPortDeps['onToolDone'];
  /** The canvas's own tail, after the shared settle: what the turn did to the board (`settleCanvasTurn.ts`). */
  afterSettle?: (settled: BrainRunSettled, state: CanvasTurnState) => void | Promise<void>;
  /** The model port, replaced ONLY by the pipeline bench's driver (`components/creation-canvas/bench/benchDriver.ts`). Absent ⇒ the config's stream. */
  stream?: BrainStreamFn;
  workspaceFiles?: ReadonlyMap<string, string>;
  /** The run's event-sink seam (`BrainRunRequest.decorateEvents`), set ONLY by the pipeline bench's driver. Absent ⇒ the run's sink as it is. */
  decorateEvents?: (events: EventSink) => EventSink;
};

/** The composer's Effort and Thinking, as the canvas composer holds them (the shared run shaping, PRD 51 D2). */
export interface CanvasRunShaping {
  effort: BrainEffort;
  thinking: boolean;
  webBrowsing?: boolean;
}
