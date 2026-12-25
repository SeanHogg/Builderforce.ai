import { isBrainActionMutating, type BrainAction, type BrainToolSpec } from '@seanhogg/builderforce-brain-embedded';
import {
  NON_AUTHORING_TOOL_NAMES,
  authoredDocumentWords,
  isNarrowSearchResult,
  toolOutcomeChangedCanvas,
} from '@/lib/canvasTurnOutcome';
import { CANVAS_BUILD_FILE_WRITE_TOOLS, CANVAS_BUILD_TOOLS, CANVAS_BUILD_WORKSPACE_WRITE_TOOLS, workspacePathArg } from '@/lib/canvasBuildTools';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import { MAX_NARROW_SEARCHES, type CanvasTurnState } from '@/lib/canvasTurnState';

/**
 * The canvas's tools as the shared run's PORTS (PRD 51): `tools` (the catalog the shared selector chooses from), `runTool` (one
 * call, gated by the board's own rules and recorded on the turn's facts) and `needsConfirm` (the shared approval gate, which the
 * surface's ToolConfirmBar answers). The canvas supplies the catalog and the rules; the run's loop, the selection of which tools
 * the model is shown each turn, the approval card, the trace and the activity row are the shared run's.
 */

/** The model-facing specs of the turn's actions. */
export function canvasToolSpecs(actions: readonly BrainAction[]): BrainToolSpec[] {
  return actions.map((action) => ({
    type: 'function',
    function: { name: action.name, description: action.description, parameters: action.parameters },
  }));
}

/** What the tool port reads of the host. */
export interface CanvasToolPortDeps {
  state: CanvasTurnState;
  /** Mutating tenant tools run without an in-app confirmation (the shared auto-approve mode); read live, so a mid-run toggle is honoured. */
  autoApprove: () => boolean;
  /** The board journals every call beside the user's own actions. */
  onToolDone?: (call: { name: string; outcome: unknown; durationMs: number; isError: boolean }) => void;
}

/** A mutating TENANT tool asks first (the board's own `canvas_*` tools stage proposals and never need it), unless Auto is on. */
export function canvasNeedsConfirm(deps: Pick<CanvasToolPortDeps, 'state' | 'autoApprove'>) {
  return ({ name, args }: { name: string; args: unknown }): boolean => {
    if (name.startsWith('canvas_') || deps.autoApprove()) return false;
    const action = deps.state.byName.get(name);
    return !!action && isBrainActionMutating(action, args);
  };
}

/** The reserved authoring phase: armed once the model ignored the first act-now directive, it withdraws research and board re-reads. */
const authoringOnly = (state: CanvasTurnState): boolean => state.mutationRequested && !state.canvasChanged && state.authoringArmed;

/** `runTool` for the shared run: gate one call by the turn's phase, run it, and record what it did to the board on the turn's facts. */
export function canvasRunTool(deps: CanvasToolPortDeps) {
  const { state } = deps;
  return async (name: string, args: unknown): Promise<unknown> => {
    const startedAt = Date.now();
    if (!state.workspaceTurn && CANVAS_BUILD_TOOLS.has(name)) state.workspaceTurn = true;
    const words = name === 'canvas_add_object' ? authoredDocumentWords(args) : null;
    if (words != null) {
      state.documentWords = Math.max(state.documentWords ?? 0, words);
      state.documentWordCountExact = true;
    }
    const searching = authoringOnly(state);
    const outcome = await gated(name, args, searching, state);
    if (name === 'builtin_web_search' && isNarrowSearchResult(outcome)) state.narrowSearches += 1;
    if (toolOutcomeChangedCanvas(outcome)) {
      state.canvasChanged = true;
      if (name === 'canvas_add_object') {
        const item = args as { kind?: string; title?: string; fields?: { markdown?: string } };
        if (item?.kind === 'slides' && typeof item.fields?.markdown === 'string' && item.fields.markdown.trim()) {
          state.authoredSlides = { title: item.title || state.prompt, markdown: item.fields.markdown };
        }
      }
      if (CANVAS_BUILD_WORKSPACE_WRITE_TOOLS.has(name)) state.buildTurn = true;
      if (CANVAS_BUILD_FILE_WRITE_TOOLS.has(name)) {
        state.buildAuthored = true;
        const path = workspacePathArg((args as { path?: unknown } | null)?.path);
        if (path) state.changedFiles.add(path);
      }
    }
    const result = outcome && typeof outcome === 'object' ? (outcome as { error?: unknown }) : null;
    if (typeof result?.error === 'string' && result.error.trim()
      && !(NON_AUTHORING_TOOL_NAMES.has(name) && (searching || state.narrowSearches >= MAX_NARROW_SEARCHES))) {
      state.lastToolError = result.error.trim();
    }
    deps.onToolDone?.({ name, outcome, durationMs: Math.max(0, Date.now() - startedAt), isError: !!result && 'error' in result });
    return outcome;
  };

  async function gated(name: string, args: unknown, searching: boolean, turn: CanvasTurnState): Promise<unknown> {
    if (searching && NON_AUTHORING_TOOL_NAMES.has(name)) {
      return { error: 'The bounded research phase has ended. Create the requested Canvas artifacts from the evidence already gathered and the board snapshot you already have.' };
    }
    if (name === 'builtin_web_search' && turn.narrowSearches >= MAX_NARROW_SEARCHES) {
      return { error: 'Search stopped after two encyclopedic results. Fetch a known official URL directly or create the requested Canvas artifacts with the evidence already gathered.' };
    }
    const action = turn.byName.get(name);
    if (!action) return { error: `Unknown tool: ${name}` };
    try { return await action.run(args); } catch (error) { return { error: toolErrorMessage(error, 'Tool failed') }; }
  }
}
