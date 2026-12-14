/**
 * DETERMINISTIC FINISH — the run's close-out as PURE HOST ACTIONS, with ZERO model turns.
 *
 * When a run has SHIPPED (its change is on the base branch) AND a linked ticket exists, the
 * runtime performs the close-out itself instead of asking the model to: record the self-review,
 * set the linked ticket to done, and write the learned fact. Each is a host action dispatched
 * through the same `req.runTool` executor the model would have reached — never through the
 * model — so a run that already shipped is not re-woken for bookkeeping it can do deterministically.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────
 * `selfReviewShip.ts` tells the model to review, commit, push, then close the ticket. A model
 * that ran out of patience said "close it out next run" instead, and the person had to send
 * ANOTHER message — that follow-up run started with an EMPTY ask and spent three model turns on
 * `builtin_reviews_record`, `builtin_tasks_update(done)` and `remember_fact` (chat #60338).
 *
 * The empty-ask continuation suppressor reads {@link finishConditionMet}: once a run shipped,
 * is verified, has no outstanding placeholder, and holds a linked ticket, there is no
 * bookkeeping left that needs a model turn, so an empty ask must NOT auto-continue the run.
 *
 * Best-effort throughout: every action is a durable step through `runTool`, and none throws past
 * the tool runner's own failures.
 */

import type { CloseOutMode, PolicyContext } from '@builderforce/agent-run';
import { canListChatTickets, linkedTicketsToComplete, linkedTicketsReviewedComplete, linkedTicketsToAdvanceFor } from '../chatWorkLinking';
import { recordCodeChangeTicket, retitleShippedDeltaTicket, settleView, updateLinkedTickets, updateRunLocalTickets } from './runBackstops';
import { recordShipReview, verificationOf, type CloseOutInput } from '../run/brainCloseOut';
import type { BrainRunContext } from './brainRunContext';
import type { BrainRunRequest } from './runTypes';
import type { BrainTraceEvent } from '../brainTriage';
import { emit, nowIso, pushTrace, runTrace } from './runCells';
import { budget, continuationLimits, within } from './deadline';
import { ticketsReviewedInPreview } from '../previewReview';
import { forgetChatTicketListing, listChatTickets, localTicketsFiledInRun, runOwnedTicketRefs, type ListingScope } from './chatTickets';
import { errorMessage } from '../pageEngines/types';
import { onBaseBranch, shippedToBaseBranch } from '../shipVerification';
import { runReviewGate } from './shipReviewGate';
import { approvedReviewFor } from './shipReviews';
import { shippedChangeReviewed, shippedReviewHeld } from './shippedReview';

/**
 * Whether the run's finish condition is met — the gate that stops an empty-ask continuation.
 * True only when the run SHIPPED, its change is verified, no placeholder is outstanding, AND it
 * has a linked ticket to close. Once this holds, an empty ask must NOT auto-continue the run:
 * there is no bookkeeping left that needs a model turn.
 */
export function finishConditionMet(input: { shipped: boolean; verified: boolean; openPlaceholders: number; hasTicket: boolean }): boolean {
  return input.shipped && input.verified && input.openPlaceholders === 0 && input.hasTicket;
}

export interface DeterministicFinishResult {
  finished: boolean;
  reviewRecorded: boolean;
  ticketClosed: boolean;
  factWritten: boolean;
}

/**
 * Run the deterministic close-out: the host records the review on the run's ticket, moves the
 * linked ticket to done, and writes the learned fact — all as HOST ACTIONS through `req.runTool`,
 * with ZERO model turns. Idempotent: a review the run already recorded is not re-recorded, and a
 * ticket the chat no longer lists as completable is not re-moved.
 *
 * Called once per run, by the kernel's finish policy (`closeOutPort`): the ticket upkeep (attach/mint, the in_progress advance), the hold notes
 * and the preview close run whatever the gate says; only the review and the move to done wait on
 * {@link finishConditionMet}, which is what `finished` reports.
 */
export async function deterministicFinish(
  input: CloseOutInput & { verified: boolean; hasTicket: boolean },
  run: BrainRunContext,
): Promise<DeterministicFinishResult> {
  const result: DeterministicFinishResult = { finished: false, reviewRecorded: false, ticketClosed: false, factWritten: false };
  // The finish gate: ONLY the review and the move to done wait on it. The settle's ticket upkeep
  // (step 0's attach/mint and the in_progress advance), the hold notes and the preview close run
  // on every settle, gate or not.
  const finishing = finishConditionMet(input);
  // The tool runner is read from the CLOSE-OUT INPUT's req (the run's request), not the caller's
  // run context — the deterministic close-out is dispatched over the same `req.runTool` the model
  // would have reached, and tests drive it through a fake runner carried on the input.
  const req = input.req;
  if (req.projectId == null || !req.runTool) return result;

  const { view, needsTicket, shipped, reviewedInPreview } = input;
  const fullReq = req as BrainRunRequest;
  // The ONE review rule both done-gates share (`shippedChangeReviewed`): a shipped, verified change with no independent review of
  // the diff that shipped is HELD, not closed. `finished` still reports `finishing` (below), so the continuation suppressor does
  // not re-wake the model for a review loop; only the move to done waits on the review.
  const reviewHeld = finishing && shipped && shippedReviewHeld(run, { outgoingDiffHash: input.reviewedDiffHash });
  const mayClose = finishing && !reviewHeld;

  // 0. The ticket itself was opened on the run's first edit; this pass ATTACHES whatever was
  // touched afterwards to the same ticket — and still mints one in the case the opening call
  // failed. Runs on EVERY settle (independent of the finish gate), as the original close-out did.
  if (needsTicket && (!view.ticketRecorded || view.deltaTicketId != null)) {
    await recordCodeChangeTicket(input.serverChatId, view, fullReq, 'settle');
  }
  // Keep the board honest about STATUS: advance the linked tasks this run worked that still sit in a not-started lane to
  // in_progress (`linkedTicketsToAdvanceFor`) — after the mint, so a freshly minted review-status ticket is never touched.
  if (needsTicket) {
    const owned = runOwnedTicketRefs(input.trace, view.deltaTicketId);
    await updateLinkedTickets(input.serverChatId, view, fullReq, (l) => linkedTicketsToAdvanceFor(l, owned), 'in_progress', 'worked-ticket-off-backlog', 'selected');
    // …and the tickets this run filed on the device, which the account's listing cannot see yet.
    await updateRunLocalTickets(input.trace, view, fullReq, 'in_progress', 'worked-ticket-off-backlog');
  }

  // 1. Shipped: re-title the delta ticket (PRD 45 §4.7 B9), then close it out. The acceptance the
  // completion guard holds a model's `done` to holds the host's too: a placeholder left in the code
  // keeps the ticket open, and the step says so instead of closing it. Shipping is not verification:
  // with no passing evidence for the change, nobody reviewed it — the host records no review, moves
  // nothing to done, and says why. These holds are exactly where `finishing` is false for a shipped
  // run, so the hold note is what tells the trace WHY the review and the move to done did not happen.
  if (shipped && req.projectId != null) {
    await retitleShippedDeltaTicket(view, fullReq);
    if (input.openPlaceholders > 0) {
      view.note?.({
        ts: nowIso(), category: 'message', label: 'run.close_out_held',
        args: { reason: 'placeholders', open: input.openPlaceholders },
        result: 'The change shipped, but this run left placeholders in the code: its ticket stays open until they are finished.',
      });
    } else {
      const verification = verificationOf(input.evidence, view.touchedFiles);
      if (!verification.verified) {
        view.note?.({
          ts: nowIso(), category: 'message', label: 'run.close_out_held',
          args: { reason: 'unverified', detail: verification.reason },
          result: `The change shipped, but this run holds no passing verification for it (${verification.reason}): no review was recorded and its ticket stays in review.`,
        });
      } else if (reviewHeld) {
        view.note?.({
          ts: nowIso(), category: 'message', label: 'run.close_out_held',
          args: { reason: 'unreviewed' },
          result: 'The change shipped and its checks passed, but no independent review approved it: its ticket stays in review.',
        });
      } else if (finishing && shippedChangeReviewed(run, { outgoingDiffHash: input.reviewedDiffHash }).capped) {
        // The push passed the review gate only after the review-round cap demoted the reviewer's findings: the ticket
        // closes (below), and the trace says it shipped that way. No review is recorded — there was no genuine approval to name.
        view.note?.({
          ts: nowIso(), category: 'message', label: 'run.close_out_capped',
          args: { reason: 'review-round-cap' },
          result: 'The change shipped after the review-round cap: the reviewer still raised findings that no round resolved, so its ticket was closed without a recorded approval.',
        });
      } else if (finishing && view.deltaTicketId != null) {
        // Record the close-out review ONLY when the host holds an APPROVED independent review of
        // the shipped diff to name as its reviewer. After a review-gated push the very next settle
        // reads the SAME successful push from the trace and lands here again; a review recorded now
        // would double-book the review the push gate already ran, and the review gate would refuse
        // it (no NEW independent review) — deadlocking the finish and leaving the ticket at
        // `in_review` forever (chat #230). With no approved review in hand the host records nothing
        // here; the run is left for the model to review, never a rubber stamp.
        const approved = input.reviewedDiffHash ? approvedReviewFor(run, input.reviewedDiffHash) : null;
        if (approved) {
          await recordShipReview(input, view.deltaTicketId, verification.checks, approved);
          result.reviewRecorded = true;
        }
      }
    }
  }

  // 2. Move the linked ticket(s) to done — only when the finish gate holds, and only those the chat
  // still lists as completable. The review (step 1) ran first; this closes the linked ticket(s).
  // An unbound chat (no server chat) has no listing to read: its tickets close in the pass below.
  // The tool receives only `{ id, status }`; the recorded step carries why (`auto`, the reason), so a
  // ticket that closed itself is never an unexplained status change in the board's history.
  if (mayClose && (await updateLinkedTickets(run.serverChatId, view, req, linkedTicketsToComplete, 'done', 'shipped-to-base-branch', runOwnedTicketRefs(input.trace, view.deltaTicketId))) > 0) result.ticketClosed = true;
  // The run's OWN tickets close on the same finish: the hand-off's local filings, read from its own
  // record — and its delta ticket when no listing can carry it (an unbound chat, or a host whose catalog has no listing).
  const unlistedDelta = run.serverChatId == null || !canListChatTickets(fullReq.tools) ? view.deltaTicketId : null;
  if (mayClose && (await updateRunLocalTickets(input.trace, view, fullReq, 'done', 'shipped-to-base-branch', unlistedDelta)) > 0) result.ticketClosed = true;

  // 3. The Studio's equivalent of a verified push: a "complete" review after a passing preview
  // inspection of THIS run's last change. Closes exactly the tickets that were reviewed — on its own
  // evidence, independent of the ship gate.
  if (reviewedInPreview.length && req.projectId != null) {
    await updateLinkedTickets(input.serverChatId, view, fullReq, (l) => linkedTicketsReviewedComplete(l, reviewedInPreview), 'done', 'reviewed-in-preview', 'selected');
  }

  // The learned fact is written by the host's learn reconcile alongside this close-out (host-side,
  // not a runTool call), so `factWritten` stays false. `finished` is the gate: the close-out ran.
  result.finished = finishing;
  return result;
}

/** Did this run SHIP its change (commit pushed to a base branch)? */
async function shippedOf(run: BrainRunContext): Promise<boolean> {
  if (shippedToBaseBranch(runTrace(run.c), { touchedFiles: run.c.touchedFiles })) return true;
  // The change reached the base branch WITHOUT this run pushing it (another session's commit
  // swept it, a later run pushed it, the user pushed): the run's own push never counts it,
  // so read the live repo — the same GitPort the push gate uses, never a new git helper.
  return onBaseBranch(run.req.git, run.c.touchedFiles, run.c.deltaTicketId);
}

/**
 * THE "holds a ticket to close" read, used by the close-out below:
 * a ticket the run filed on the device, or one the account's chat listing still shows as completable
 * that THIS run owns (`runOwnedTicketRefs`: a delta it recorded, a ticket it moved) — another
 * conversation's review linked to the same chat is not the run's to close.
 */
export async function holdsLinkedTicket(
  trace: Parameters<typeof localTicketsFiledInRun>[0],
  serverChatId: number | null,
  req: Pick<BrainRunRequest, 'runTool' | 'tools'>,
  opts: { deltaTicketId?: number | null; note?: (ev: BrainTraceEvent) => void; listing?: ListingScope } = {},
): Promise<boolean> {
  if (!req.runTool) return false;
  if (localTicketsFiledInRun(trace).length > 0) return true;
  // With no listing to read (an unbound chat, or a catalog that declares none), the run's own delta ticket is the ticket it
  // closes — the close-out moves it directly (`unlistedDelta`).
  if (serverChatId == null || !canListChatTickets(req.tools)) return opts.deltaTicketId != null;
  const listed = await listChatTickets(req, serverChatId, { note: opts.note, label: 'ticket.links_unreadable', consequence: 'the run holds no linked ticket to close.' }, opts.listing);
  if (listed == null) return false;
  const owned = runOwnedTicketRefs(trace, opts.deltaTicketId ?? null);
  return linkedTicketsToComplete(listed).some((t) => owned.has(t.ref));
}

/**
 * The review a change that landed WITHOUT this run's push still needs (W4), and the hash of the diff it was reviewed against
 * (null when no diff can be computed). Returns the hash `approvedReviewFor` matches the run's remembered `shipReviews` to, so the
 * close-out records its review only over a review that approved THESE bytes (chat #230).
 */
async function reviewLandedChange(run: BrainRunContext): Promise<string | null> {
  // W4: when the ship signal is "already on the base branch" (not this run's push), there is no
  // push — and the review sub-run has only ever been triggered by the push gate. Run it HERE, at
  // settle, over the same ports and the same reviewGate the push gate uses — a change that landed
  // without this run's push is never left unreviewed and its ticket uncloseable (chat #6539).
  const reviewer = run.req.reviewer;
  if (reviewer && run.req.git) {
    try {
      const out = await run.req.git.outgoing('');
      if (!out.unavailable) {
        const reviewed = await runReviewGate(run, out.diffHash, { repo: '', diff: out.diff ?? '', tool: 'settle-close-out' });
        if (!reviewed.verdict.ok) {
          pushTrace(run.c, {
            ts: nowIso(), category: 'message', label: 'finish.review_gate',
            result: `The independent review did not approve (the change landed without this run pushing it): ${reviewed.verdict.reason}`,
          });
        }
      }
    } catch (e) {
      // The close-out is best-effort; the finish gate below is the authority — but the
      // reason the settle review could not run is recorded on the run trace.
      pushTrace(run.c, {
        ts: nowIso(), category: 'message', label: 'finish.review_gate',
        result: `The settle-time review could not run: ${errorMessage(e)}`,
      });
    }
  }
  // Best-effort: an uncomputable diff simply means no review in hand.
  return (await run.req.git?.outgoing('').catch((e: unknown) => {
    pushTrace(run.c, { ts: nowIso(), category: 'message', label: 'finish.review_diff', result: `The reviewed diff could not be computed: ${errorMessage(e)}` });
    return null;
  }))?.diffHash ?? null;
}

/**
 * THE run's close-out, run ONCE per run by the kernel's finish policy (the `closeOut` port below): the ticket's last attach,
 * the backlog advance, and - when the run shipped - the host's review and the move to done, held by the same acceptance a
 * model's `done` is held to. The settle (`run/brainSettle.ts`, `startRun`) never closes out: it reads the verdict this leaves on
 * the cell (`c.closeOutFinished`). Skipped on a Stop and for a run that changed no code.
 *
 * Bounded by `settleMs`: the chat is held while the finish waits, so a hung ticket call must not leave it live forever. Late
 * work finishes in the background on the snapshot, writing nothing into a later run; a failure is traced, never unhandled.
 */
async function finishCloseOut(run: BrainRunContext, mode: CloseOutMode): Promise<void> {
  const { c } = run;
  const signal = c.abort?.signal;
  const runTool = run.req.runTool;
  if (run.req.projectId == null || !runTool || signal?.aborted || !c.codeChanged) return;
  const req: BrainRunRequest = { ...run.req, runTool: (...args) => {
    signal?.throwIfAborted();
    return runTool(...args);
  } };
  // Post-run work is still work: minting and advancing tickets are real calls that take real time, so the surface says so.
  c.activity = { phase: 'finishing', startedAt: Date.now(), step: 0 };
  emit(c);
  const left = budget(continuationLimits.settleMs);
  const view = settleView(c, c.runId);
  await within(left(), async () => {
    const trace = runTrace(c);
    // `settled`: the run ended without passing the finish gate, so ONLY the upkeep runs (attach/mint, the in_progress advance):
    // no ship read, no review, no preview close, no move to done.
    const settledOnly = mode === 'settled';
    const shipped = settledOnly ? false : await shippedOf(run);
    if (signal?.aborted) return;
    const reviewedDiffHash = shipped ? await reviewLandedChange(run) : null;
    const openPlaceholders = run.placeholderLedger.outstanding().length;
    // Verified from the run's own evidence: a finish with no passing check must not move its tickets to done.
    const verified = verificationOf(run.evidence, view.touchedFiles).verified;
    // The run's ticket: the delta it minted on the account, or one it filed on the device (`ticket-create`).
    let hasTicket = view.deltaTicketId != null || localTicketsFiledInRun(trace).length > 0;
    // A ticket the chat links (its delta id never read back, or linked by hand) is the run's ticket too: read the listing only
    // when it is the one thing the finish gate still lacks.
    if (!hasTicket && finishConditionMet({ shipped, verified, openPlaceholders, hasTicket: true })) {
      hasTicket = await holdsLinkedTicket(trace, run.serverChatId, req, { deltaTicketId: view.deltaTicketId, note: view.note, listing: view.listing });
    }
    const input: CloseOutInput & { verified: boolean; hasTicket: boolean } = {
      serverChatId: run.serverChatId, view, req, needsTicket: true, shipped,
      reviewedInPreview: settledOnly ? [] : ticketsReviewedInPreview(trace), openPlaceholders, trace, evidence: run.evidence,
      reviewedDiffHash, verified, hasTicket,
    };
    if (signal?.aborted) return;
    const result = await deterministicFinish(input, run);
    // A settled (unfinished) run never reports a finish: only the finish-mode close-out sets the verdict.
    if (!settledOnly) c.closeOutFinished = result.finished;
  }, () => view.note?.({
    ts: nowIso(),
    category: 'message',
    label: 'run.backstop_timeout',
    args: { waitedMs: continuationLimits.settleMs },
    result: 'The run\'s ticket bookkeeping did not finish in time; the run is settled without waiting for it.',
  }), (e) => view.note?.({
    ts: nowIso(),
    category: 'message',
    label: 'run.backstop_failed',
    args: { error: errorMessage(e) },
    result: 'The run\'s ticket bookkeeping failed; the run is settled without it.',
  }));
  // The run's ticket reads are done: its memoised listing goes with it.
  forgetChatTicketListing(c);
}

/**
 * The close-out as the surface's `closeOut` port (`SurfacePorts.closeOut`): the agent awaits it at the finish, before the
 * finish gate decides, so the actions complete before the run settles. It NEVER refuses a finish: `openRun` reports a throw
 * as the `finish.close_out_error` step and the finish goes on (the one trace - nothing here catches).
 */
export function closeOutPort(run: BrainRunContext): (ctx: PolicyContext, mode: CloseOutMode) => Promise<void> {
  return (_ctx, mode) => finishCloseOut(run, mode);
}
