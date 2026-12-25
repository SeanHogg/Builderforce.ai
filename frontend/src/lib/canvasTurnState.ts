import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import type { CanvasNotices } from '@/lib/canvasNotices';
import { conversationSpeakerLabels } from '@/lib/canvasTranscript';
import { documentWordsInSnapshot, requestedPagesForTurn, requestsCanvasMutation, snapshotHasTabularRows } from '@/lib/canvasTurnOutcome';

/**
 * The FACTS one canvas turn gathers about the board while the shared run (`startRun`) drives it (PRD 51).
 *
 * The canvas no longer owns a runner, so nothing here iterates: the canvas's tool port WRITES these facts as each call returns
 * (`canvasToolPort.ts`), its delivery rungs READ them (`canvasDeliveryRungs.ts`), and its `afterSettle` port reads them to
 * stage the board's changes. One object per turn, so a counter or a flag can never exist twice.
 */

/** Two encyclopedic search results are enough evidence that more differently worded searches will not find the open-web sources asked for. */
export const MAX_NARROW_SEARCHES = 2;

export interface CanvasTurnState {
  /** The user's request for this turn, as the rungs judge it. */
  prompt: string;
  /** Every sentence this turn can say that the MODEL did not write, already in the viewer's language. */
  notices: CanvasNotices;
  /** The turn's tools by name. */
  byName: ReadonlyMap<string, BrainAction>;
  /** An invited specialist is answering: the authoring rungs do not apply to it. */
  participant: boolean;
  /** The user asked Canvas to create or update something (`requestsCanvasMutation`). */
  mutationRequested: boolean;
  /** Pages the request asked for, when it named a length. */
  requestedPages: number | null;
  /** Labels the session transcript uses, so a copied `Brain: ` prefix is recognised. */
  speakerLabels: string[];
  /** The board's snapshot carries tabular rows (the unverified-claim check reads it). */
  hasTabularData: boolean;

  /** A tool STAGED (`proposed`) or COMMITTED (`applied`) a canvas change - see `toolOutcomeChangedCanvas`. */
  canvasChanged: boolean;
  authoredSlides?: { title: string; markdown: string };
  /** The reserved authoring phase is armed: research and board re-reads are withdrawn (set by the mutation rung's first re-statement). */
  authoringArmed: boolean;
  narrowSearches: number;
  lastToolError: string;
  documentWords: number | null;
  documentWordCountExact: boolean;
  /** The turn called any build tool: it is working inside an app. */
  workspaceTurn: boolean;
  /** A workspace write committed: the turn has BUILT something. */
  buildTurn: boolean;
  /** A file of the app itself was written. */
  buildAuthored: boolean;
  /** The app files this turn wrote. */
  changedFiles: Set<string>;
}

/** What a fresh turn state is built from. */
export interface CanvasTurnStateInput {
  prompt: string;
  notices: CanvasNotices;
  actions: readonly BrainAction[];
  canvasSnapshot: string;
  conversation?: Array<{ role: 'user' | 'assistant' | 'system'; content: string }>;
  participant?: { name: string };
}

/** A turn's opening facts. */
export function newCanvasTurnState(input: CanvasTurnStateInput): CanvasTurnState {
  const participant = !!input.participant;
  const requestedPages = requestedPagesForTurn({ prompt: input.prompt, ...(input.conversation ? { conversation: input.conversation } : {}) });
  return {
    prompt: input.prompt,
    notices: input.notices,
    byName: new Map(input.actions.map((action) => [action.name, action])),
    participant,
    mutationRequested: !participant && requestsCanvasMutation(input.prompt),
    requestedPages,
    speakerLabels: conversationSpeakerLabels(input.conversation, [input.participant?.name]),
    hasTabularData: snapshotHasTabularRows(input.canvasSnapshot),
    canvasChanged: false,
    authoringArmed: false,
    narrowSearches: 0,
    lastToolError: '',
    documentWords: requestedPages == null ? null : documentWordsInSnapshot(input.canvasSnapshot),
    documentWordCountExact: false,
    workspaceTurn: false,
    buildTurn: false,
    buildAuthored: false,
    changedFiles: new Set<string>(),
  };
}
