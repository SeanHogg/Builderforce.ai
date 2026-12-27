/**
 * Untaken tool call — detection + recovery, shared by every agent loop.
 *
 * This file is a THIN BARREL: every export lives in a named module, and consumers keep one
 * import. Recovery has two halves — the re-prompt budget with its user-facing notices
 * (`stallRecovery.ts`) and MODEL FAILOVER (`modelFailover.ts`). They were split across two
 * packages once — the selector lived in a React package — and the server reply loop, unable
 * to import it, hand-rolled its own and shipped a failover branch that could not run. See
 * `chooseStallFailover`.
 *
 * The failure it fixes: a turn ends with `stopReason: stop` and ZERO tool calls while
 * tools were available, and a loop that treats "no tool calls" as "done" hands the user
 * words instead of a result. It wears five faces, all of them observed in production and
 * all of them a model-behaviour class rather than a vendor bug:
 *
 *   1. the PROMISE — `"I'll search the codebase for the handler."`
 *   2. the PSEUDO-CALL — `"run tool builtin_chats_list_tickets with chatId is 85"`
 *   3. the MISSING-DATA CLAIM — `"The required tools have not returned results yet."`
 *   4. the BLANK TURN — nothing at all: no call, no words.
 *   5. the HANDOFF — `"Now run `pnpm type-check`, then commit and push."` (`handoff.ts`)
 *   6. the PERMISSION MENU — `"Would you like me to: open PRs? cancel the tickets?"`
 *      (`permissionMenu.ts`)
 *
 * The third is the one that reads like an answer, and it is why the manager's
 * accountability chat shipped "I have no data" to a person asking it to account for a
 * dead board (project 11 / chat 86, 2026-07-28: 7 turns, 102 tools, 0 calls). The
 * fourth is the one that reads like a blip, and it is why the same chat answered a
 * 400 saying "this usually clears on a retry" four days running (2026-07-31). The
 * fifth is the one that reads like a FINISHED answer — it is well written, correct,
 * and complete except for the part where somebody has to do it — and it is the shape
 * a coding agent in the user's own workspace fails with most: it edits the files, then
 * writes out the verification and the commit for the user to run. Every other detector
 * here is first-person by construction and scores it a clean finish.
 *
 * The sixth is the one that reads like GOOD MANNERS. It does the reading, writes a
 * correct report, and closes by offering to do the work — so the user, who asked for
 * that work one message earlier, spends a turn granting permission that was implicit in
 * the request. It defeats every detector above at once: too long to be empty, too
 * deferential to be a promise, too well-sourced to be a missing-data claim, and it names
 * platform actions rather than shell commands so the handoff gate's "is a command within
 * reach" test never fires.
 *
 * Deliberately zero-dependency, framework-free and free of Node builtins: the Brain
 * run loop imports this into a BROWSER bundle (VS Code webview / Next.js client)
 * while the on-prem + cloud agent loop imports it into Node and the Worker.
 */

// Shapes 1-3 (promise, pseudo-call, missing-data claim) and the tool-name matchers the
// per-turn tool selector shares.
export {
  toolNamesMentionedIn,
  announcesUntakenAction,
  catalogToolNamesMentionedIn,
  claimsMissingToolData,
} from './stallDetectors.js';

// The stall gate, its recovery wording and the user-facing notices.
export {
  MAX_ANNOUNCEMENT_RECOVERIES,
  stallRecoveryNudge,
  isEmptyTurn,
  stallShape,
  shouldRecoverStalledTurn,
  isExhaustedStall,
  modelFailoverNotice,
  stallExhaustedNotice,
  stallRecoveryToolChoice,
  type StalledTurnInput,
  type StallShape,
  type StallShapeArg,
} from './stallRecovery.js';

// MODEL FAILOVER — which model takes over once the recovery budget is spent.
export {
  nextFallbackModel,
  chooseStallFailover,
  MAX_MODEL_FAILOVERS,
  type ModelFallbackSurface,
  type StallFailoverInput,
} from './modelFailover.js';

// What a turn is ASKING FOR, and what a turn PROMISED — the predicates the answer
// cache, the run loop and the run diagnostics must all agree on.
export {
  asksForChange,
  promisesUnfinishedWork,
  isContinuationDirective,
  continuationDirective,
  asksAboutCurrentState,
  memoryReplayable,
} from './requestIntent.js';

// THE one request-intent classifier (fix brief W2): the ask/pasted-context split and
// the question/change decision every host scores on — pipeline-route's questionOnly,
// workload's action classifier and the Brain run preamble all read this, never their
// own verb lists.
export {
  type RequestContext,
  classifyRequest,
  isReadOnlyWorkspacePlan,
  hasExplicitQuestionIntent,
  splitAskAndContext,
  isContinuationText,
  isAffirmationText,
  type RequestIntent,
  type RequestSignals,
  type RequestClassification,
} from './classifyRequest.js';

// The ONE derivation of a request's context (does the reply above it offer work?) from the conversation.
export { type ChatTurnLike, requestContextAfter, requestContextAt, requestContextOfAsk } from './requestContext.js';

// What a bare continuation refers to — the person's own earlier ask — and THE one
// continuation decision every surface shares (`resolveContinuation`).
export {
  anchorContinuation,
  resolveContinuation,
  type ContinuationAnchor,
  type ContinuationInput,
  type ContinuationKind,
  type ContinuationResolution,
} from './continuationAnchor.js';

// The HANDOFF shape — the turn that ends by assigning the user the commands it holds
// the tools to run; `stallShape` folds it into the shared gate.
export {
  canExecuteCommands,
  handsWorkToUser,
  delegatesExecutableWork,
  handoffRecoveryNudge,
  EXECUTION_TOOLS,
  type HandoffContext,
} from './handoff.js';

// The PERMISSION-MENU shape — the turn that ends by asking whether to do the work it was
// asked to do; `stallShape` folds it into the shared gate.
export {
  offersMenuInsteadOfActing,
  pausesOnUsersOwnChoice,
  asksPermissionForRequestedWork,
  permissionRecoveryNudge,
  askUserAdvertised,
  ASK_USER_TOOL_NAME,
  type PermissionMenuContext,
} from './permissionMenu.js';
