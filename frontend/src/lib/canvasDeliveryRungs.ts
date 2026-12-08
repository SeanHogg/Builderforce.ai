import type { BrainDeliveryRungs } from '@seanhogg/builderforce-brain-embedded';
import type { DeliveryTurn, LadderRung } from '@builderforce/agent-run';
import { WORDS_PER_DRAFT_PAGE, incompleteDocumentAnswer, isExecutiveTeammateRequest } from '@/lib/canvasTurnOutcome';
import type { CanvasTurnState } from '@/lib/canvasTurnState';

/**
 * What a canvas turn still OWES when its model stops calling tools, as RUNGS the shared stall ladder walks (PRD 51).
 *
 * The canvas supplies these as DATA on `BrainRunRequest.deliveryRungs`; the shared `brainDeliveryLedger` appends them to its own
 * (stop hook, ship, review, delegation, restated reply) and owns every mechanic: re-state, count, hand the turn to a model that
 * already acted, fall through. An interrupted turn (truncated, or a call the provider could not parse), an empty or echoed reply
 * and a provider failure are the SHARED kernel's and ladder's (`run.retry`), so none of them is a rung here. Pure over the turn's
 * facts ({@link CanvasTurnState}); nothing here iterates.
 */

/** The delivery rung that arms the reserved authoring phase. */
export const MUTATION_RUNG = 'canvas.mutation';
export const BUILD_RUNG = 'canvas.build';
export const EXECUTIVE_RUNG = 'canvas.executive';
export const SHORTFALL_RUNG = 'canvas.shortfall';

/** Act-now escalations before the turn stops asking a stalled model to author. */
export const MAX_MUTATION_RECOVERIES = 2;

/** A turn that provisioned a workspace (`canvas_create_build`) and then tried to end without writing a file. The directive says what the template IS - a placeholder the user can see in the preview - and names the calls that turn it into the app. */
export const BUILD_NOT_AUTHORED_DIRECTIVE = 'You provisioned the workspace but have not written any of the app yet: it still holds only the starter template, and the live preview shows its placeholder page, not what the user asked for. Building the app IS the request. Call canvas_list_build_files, then canvas_read_build_file and canvas_edit_build_file on the starter files (canvas_write_build_file only for genuinely new files) until the app the user described is implemented. Do not reply in prose until those files are written, and do not call canvas_create_build again.';

/** Hand-off wording for a model that provisioned a workspace and never wrote the app. */
export const BUILD_HANDOFF_DIRECTIVE = `The prior model provisioned the workspace and stopped without writing the app. ${BUILD_NOT_AUTHORED_DIRECTIVE}`;

/** Said once, with the first act-now re-statement: the research phase is over, and the tools that served it are withdrawn from the menu. */
export const AUTHORING_PHASE_DIRECTIVE = 'The research phase is over. Use the remaining turns only to create or update the requested Canvas artifacts with canvas_* tools. Build from what you already have — you have the board snapshot and do not need to read it again — state any evidence gap inside the artifact, and do not make another search or fetch call.';

/** The first act-now re-statement for a model that discussed an imperative canvas request. */
export const MUTATION_ACT_NOW_DIRECTIVE = 'Your prior response described or discussed an imperative Canvas request without executing it. Act now with the available canvas_add_object or canvas_update_object tool. If a non-Chat object is selected, update that exact object unless the user explicitly requested another one. For a Website/WYSIWYG change, send the complete authored fields.pages structure and websiteTheme; do not ask another optional question and do not rely on renderer defaults.';

/** The second re-statement runs with research and board re-reads already withdrawn, so repeating "act now" adds nothing: it says why prose is not the artifact and names the one call left. */
export const MUTATION_PROSE_IS_NOT_ARTIFACT_DIRECTIVE = 'You have now answered twice in prose without creating anything. Prose in a reply is NOT a canvas artifact and the user cannot keep, edit or export it — only a canvas_add_object call puts it on their board. Make that call now, passing the full text you just wrote as the new object\'s authored content, and write nothing else in this response.';

/** Hand-off wording when the model that would not act is replaced by one that did. */
export const MUTATION_HANDOFF_DIRECTIVE = 'The prior model did not execute the Canvas command after a retry and has been disabled for this session. Stop researching and use canvas_add_object or canvas_update_object now to complete the user\'s requested artifact.';

/** A C-suite teammate request answered without adding the Agent or its deliverable. */
export const EXECUTIVE_ACT_NOW_DIRECTIVE = 'Your prior response did not execute the requested teammate action. Act now: add the named executive Agent, add the fully authored requested deliverable, and connect them with the available Canvas tools. A new canvas is sufficient context; put assumptions and open questions in the deliverable instead of asking a follow-up question.';

/** The hand-off sentence: why the model was replaced, then who continues and why them. */
const continueOn = (directive: string) => (to: string): string =>
  `${directive} Continue on ${to}, which already emitted valid tool calls in this turn.`;

/** The page-count notice for a document turn that authored fewer words than the pages it was asked for, or null. */
export function documentShortfallAnswer(state: Pick<CanvasTurnState, 'notices' | 'requestedPages' | 'documentWords' | 'documentWordCountExact'>): string | null {
  const { notices, requestedPages, documentWords, documentWordCountExact } = state;
  if (requestedPages == null || documentWords == null) return null;
  if (documentWords >= requestedPages * WORDS_PER_DRAFT_PAGE) return null;
  return incompleteDocumentAnswer(notices, requestedPages, documentWords, documentWordCountExact);
}

/** The canvas's rungs for one turn, read live from the turn's facts. */
export function canvasDeliveryRungs(state: CanvasTurnState): BrainDeliveryRungs {
  return {
    rungs: (turn: DeliveryTurn): readonly LadderRung[] => {
      const shortfall = documentShortfallAnswer(state);
      const canvasTools = state.byName.has('canvas_add_object') || state.byName.has('canvas_update_object');
      const authored = !state.participant;
      return [
        // A build turn that PROVISIONED a workspace and is ending without writing a file of the app. `canvasChanged` is true, so the
        // act-now rung below never fires; when every rung is spent, say what the board holds.
        {
          id: BUILD_RUNG,
          applies: authored && state.buildTurn && !state.buildAuthored,
          restate: [BUILD_NOT_AUTHORED_DIRECTIVE, BUILD_NOT_AUTHORED_DIRECTIVE],
          handoff: continueOn(BUILD_HANDOFF_DIRECTIVE),
          quote: true,
          spent: { settle: state.notices.buildNotAuthored },
        },
        // ESCALATION LADDER for a model that discussed an imperative canvas request instead of executing it: re-state the command;
        // hand the turn to a model that already emitted valid tool calls; re-state once more, now with research and board re-reads
        // withdrawn and the reason prose is not an artifact; stop.
        {
          id: MUTATION_RUNG,
          applies: authored && !state.canvasChanged && state.mutationRequested && canvasTools,
          restate: Array.from({ length: MAX_MUTATION_RECOVERIES }, (_, index) => (index === 0 ? MUTATION_ACT_NOW_DIRECTIVE : MUTATION_PROSE_IS_NOT_ARTIFACT_DIRECTIVE)),
          handoff: continueOn(MUTATION_HANDOFF_DIRECTIVE),
          quote: true,
          once: AUTHORING_PHASE_DIRECTIVE,
          spent: 'fail',
          // The reserved authoring phase is armed once the model has IGNORED the first act-now directive: the tool port then
          // withdraws research and board re-reads (`canvasToolPort.ts`).
          onRestate: () => { state.authoringArmed = true; },
        },
        {
          id: EXECUTIVE_RUNG,
          applies: authored && !state.canvasChanged && isExecutiveTeammateRequest(state.prompt) && state.byName.has('canvas_add_object'),
          restate: [EXECUTIVE_ACT_NOW_DIRECTIVE],
          quote: true,
          spent: 'fall',
        },
        { id: SHORTFALL_RUNG, applies: shortfall !== null, restate: [], spent: { settle: shortfall ?? '' } },
      ];
    },
    // The executive request is offered once per turn, whichever model answers it.
    sticky: [EXECUTIVE_RUNG],
  };
}
