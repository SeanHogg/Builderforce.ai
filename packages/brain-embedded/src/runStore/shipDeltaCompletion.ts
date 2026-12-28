/**
 * SHIP DELTA COMPLETION — the ticket-completion refusals of the ship gates, run in the PREFLIGHT
 * so the ticket is not yet done when the model reads why: the outgoing-gate condition for any
 * ticket ({@link completionGateRefusal}) and the stricter rule for the run's OWN delta ticket
 * ({@link deltaTicketCompletionRefusal}), which reads the same review rule the host close-out does.
 */

import { fileIsUnchecked, outgoingGate, type GateVerdict } from '@builderforce/agent-tools/run-guards';
import { parseSyncId } from '@builderforce/local-first';
import { stripLeadingDotSlash, toPosixPath } from '@builderforce/code/walk';
import { completionBlockedAdvisory } from '../completionGuard';
import { verificationOf } from '../run/brainCloseOut';
import type { BrainRunContext } from './brainRunContext';
import { finishConditionMet } from '@builderforce/agent-run';
import { nowIso, pushTrace } from './runCells';
import { settleView } from './runBackstops';
import { outgoingUpToDate, policyOf, repoArgOf, verifyPaths, wroteThisRun, type Refusal } from './shipEvidence';
import { shippedReviewHeld } from './shippedReview';

/** The completion check's whole budget: it answers within this or records "unavailable" (never minutes). */
export const COMPLETION_GATE_BUDGET_MS = 20_000;

/**
 * The ticket-completion half of the outgoing gate (PRD §4.3), run in the PREFLIGHT so the
 * ticket is not yet done when the model reads the refusal. Applies only when this run
 * changed code, and only to the outgoing files THIS run wrote — a shared working tree's
 * other commits never block it. The evidence ledger is read first; any check still missing
 * runs under {@link COMPLETION_GATE_BUDGET_MS} total, never waited on beyond it.
 *
 * FAILS CLOSED, like `shipGatePreflight`: a git / verifier error, the budget running
 * out, or an outgoing change the host could not compute each REFUSE the update, naming
 * why. The one exception is an uncomputable change on the BASE branch: the port tracks an
 * upstream there, so the only thing it cannot compute is an empty set — the run's work has
 * already landed, which is exactly what done means. Every non-pass outcome is traced
 * (`tools.completion_gate`). Null ⇒ the update proceeds.
 */
export async function completionGateRefusal(run: BrainRunContext): Promise<Refusal | null> {
  const git = run.req.git;
  if (!git || !run.c.codeChanged || !run.c.touchedFiles?.length) return null;
  // A run whose files are all outside every policy check (docs, copy, images) has NOTHING
  // the evidence gate could ever fail — the identical files pass with zero checks once an
  // upstream exists, so refusing for an uncomputable outgoing set is a false negative (#6630).
  const policy = policyOf(run);
  if (run.c.touchedFiles.every((f) => fileIsUnchecked({ absPath: f, isNew: false }, policy))) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const budget = new Promise<{ kind: 'timeout' }>((resolve) => {
    timer = setTimeout(() => resolve({ kind: 'timeout' }), COMPLETION_GATE_BUDGET_MS);
  });
  type Outcome = { kind: 'verdict'; verdict: GateVerdict } | { kind: 'clear'; why: string } | { kind: 'unavailable'; why: string } | { kind: 'error'; why: string };
  const check = async (): Promise<Outcome> => {
    try {
      const out = await git.outgoing('');
      // Outcome-wise redundant with the base-branch clause below (the port sets `unavailable`
      // alongside `upToDate`); it only makes the trace name the sha and upstream instead of
      // "no outgoing commits".
      const landed = outgoingUpToDate(out);
      if (landed && out.baseBranch) return { kind: 'clear', why: `HEAD ${landed.head.slice(0, 7)} is already on ${landed.upstream}` };
      if (out.unavailable) {
        // Fails closed EXCEPT on the base branch (the run's work already landed — done means
        // exactly that) or when the run touched only files no check could ever fail (above).
        return out.baseBranch ? { kind: 'clear', why: out.unavailable } : { kind: 'unavailable', why: out.unavailable };
      }
      const mine = out.files.filter((f) => wroteThisRun(f.absPath, run.c.touchedFiles));
      if (!mine.length) return { kind: 'clear', why: 'none of the outgoing files were written by this run' };
      await verifyPaths(run, mine, { budgetMs: COMPLETION_GATE_BUDGET_MS - 2_000 });
      return { kind: 'verdict', verdict: outgoingGate(mine, run.evidence, policyOf(run)) };
    } catch (e) {
      return { kind: 'error', why: e instanceof Error ? e.message : String(e) };
    }
  };
  let outcome: Outcome | { kind: 'timeout' };
  try {
    outcome = await Promise.race([check(), budget]);
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (outcome.kind === 'verdict' && outcome.verdict.ok) return null;
  const refusal: Refusal | null =
    outcome.kind === 'verdict' ? { ok: false, error: completionBlockedAdvisory(outcome.verdict) }
    : outcome.kind === 'clear' ? null
    : { ok: false, error: completionBlockedAdvisory({ ok: false, reason: completionUncheckedReason(outcome) }) };
  pushTrace(run.c, {
    ts: nowIso(),
    category: 'message',
    label: 'tools.completion_gate',
    args: { outcome: outcome.kind, ...('why' in outcome ? { why: outcome.why } : {}) },
    result: refusal ? refusal.error : 'allowed',
  });
  return refusal;
}

/** Why the completion check could not verify the run's outgoing change. */
function completionUncheckedReason(outcome: { kind: 'timeout' } | { kind: 'unavailable' | 'error'; why: string }): string {
  if (outcome.kind === 'timeout') return `the check did not finish within ${COMPLETION_GATE_BUDGET_MS / 1000}s, so the change is not verified.`;
  if (outcome.kind === 'unavailable') return `the outgoing change could not be computed (${outcome.why}), so it is not verified.`;
  return `the ship gate could not read or verify the outgoing change (${outcome.why}). Fix the repository state and retry.`;
}

/** Does the ledger hold a FAILING check against any of the run's files? */
function anyFailingEvidence(run: BrainRunContext): boolean {
  const failing = new Set(run.evidence.snapshot().flatMap((e) => e.checks.some((c) => c.outcome === 'fail') ? [e.path] : []));
  if (!failing.size) return false;
  return (run.c.touchedFiles ?? []).some((f) => {
    const rel = stripLeadingDotSlash(toPosixPath(f)).toLowerCase();
    for (const p of failing) if (p === rel || p.endsWith(`/${rel}`)) return true;
    return false;
  });
}

/**
 * W5 — a model-initiated `done` on the RUN'S OWN DELTA TICKET holds the SAME evidence
 * rule the host close-out uses: the change must be verified ({@link verificationOf}) and
 * carry no outstanding placeholder ({@link finishConditionMet} reads both). Non-delta
 * tickets keep current behaviour (the {@link completionGateRefusal} path). A non-local id
 * can never be the run's own delta, so it is not gated here.
 */
export async function deltaTicketCompletionRefusal(run: BrainRunContext, args: unknown): Promise<Refusal | null> {
  const id = parseSyncId((args as { id?: unknown } | null | undefined)?.id);
  const deltaId = run.c.deltaTicketId;
  if (id == null || deltaId == null || id !== deltaId) return null;
  const touched = run.c.touchedFiles ?? [];
  const policy = policyOf(run);
  // A docs/copy-only run's delta ticket: no check could ever fail these files, so there is
  // nothing to verify and nothing to review — the same files pass the outgoing gate with
  // zero checks once an upstream exists (#6630).
  if (touched.length && touched.every((f) => fileIsUnchecked({ absPath: f, isNew: false }, policy))) {
    if (run.placeholderLedger.outstanding().length === 0 && !anyFailingEvidence(run)) return null;
  }
  const view = settleView(run.c, run.c.runId);
  const verification = verificationOf(run.evidence, view.touchedFiles);
  const open = run.placeholderLedger.outstanding().length;
  // ONE rule with the host close-out (`shippedReviewHeld`): a change THIS RUN shipped through a gated push
  // that is verified but unreviewed is not done. Reviewed means a review of the diff that SHIPPED (remembered at
  // the successful push — the outgoing diff is empty afterwards) or of the current outgoing diff. A change that
  // landed outside this run was never gated here and is not held.
  const outgoing = await run.req.git?.outgoing(repoArgOf(args));
  const diffHash = outgoing && !('unavailable' in outgoing && outgoing.unavailable) ? outgoing.diffHash : null;
  const reviewHeld = shippedReviewHeld(run, { outgoingDiffHash: diffHash });
  if (finishConditionMet({ shipped: true, verified: verification.verified && !reviewHeld, openPlaceholders: open, hasTicket: true })) return null;
  const reason = !verification.verified
    ? `the run holds no passing verification for its change (${verification.reason})`
    : reviewHeld
      ? 'no reviewGate-approved review of the current diff or of the change that shipped'
      : open > 0
        ? `${open} placeholder(s) are still outstanding`
        : 'the run is not verified to have shipped';
  return { ok: false, error: `CANNOT MARK DONE — this is the run's own delta ticket (#${deltaId}): ${reason}. Finish the work and let the host close it out, or leave it in review.` };
}
