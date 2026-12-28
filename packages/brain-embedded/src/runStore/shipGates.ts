/**
 * SHIP GATES (PRD 45 §4.5) — the orchestration the preflight and the runner call.
 *
 * This is the HOST half of the deterministic run gates: it wires the PURE gates in
 * `@builderforce/agent-tools/run-guards` (`outgoingGate`, `reviewGate`, `shellPublishHint`) to the
 * host ports (`VerifierPort`, `GitPort`, `ReviewerPort` — defined in `runTypes.ts`,
 * bound by the VSIX under `clients/vscode/src/verify/`). Every gate is INERT unless its
 * port is bound: the web Brain and the parity harness bind none and are unchanged.
 *
 * Two faces, one module:
 *   - {@link shipGatePreflight} — what `callPreflight` calls BEFORE the human confirm gate.
 *     A base-branch `git_push`, an `open_pull_request`, and a `builtin_reviews_record`
 *     `complete` run the evidence + review gates and return `{ ok:false, error }` on
 *     refusal — WITHOUT asking the human. A refusal is ordinary tool feedback the model
 *     reads and acts on; a pass hands the approval prompt its evidence line. A ticket
 *     marked done is refused here too (`shipDeltaCompletion`), so the ticket is never
 *     already done when the model reads why.
 *   - {@link shipGateAdvisory} — what `callRunner` attaches to the result the model
 *     reads. `run_command` gets the shell-publish hint; `git_commit` runs the full tier
 *     EARLY on the committed paths (so the push is fast) and returns failures as an
 *     advisory (commits are local and reversible; the push is the act that leaves the
 *     machine). Never a refusal here.
 *   - {@link outgoingEvidenceVerdict} — the evidence half of the outgoing gate, which a
 *     commit's advisory reads.
 *
 * The evidence ledger lives on the run context (`BrainRunContext.evidence`, PRD §4.2):
 * one per run, keyed by the bytes on disk, fed ONLY by the host verifier — the model's
 * prose can never write to it.
 *
 * The shared pieces live in their own modules: `shipEvidence` (policy, verifier plumbing),
 * `shipReviews` (review storage), `shipReviewGate` (one review round), `shipDeltaCompletion`
 * (the ticket-done refusals).
 */

import { outgoingGate, shellPublishHint, type GateVerdict } from '@builderforce/agent-tools/run-guards';
import { isTicketCompletion } from '../completionGuard';
import type { BrainRunContext } from './brainRunContext';
import { completionGateRefusal, deltaTicketCompletionRefusal } from './shipDeltaCompletion';
import { evidenceSummary, outgoingUpToDate, policyOf, repoArgOf, verifyPaths, wroteThisRun, type Refusal, type UpToDate } from './shipEvidence';
import { runReviewGate } from './shipReviewGate';
import { approvedReviewFor, noteChangeShipped, noteGatedPublish } from './shipReviews';

// Kept importable from here: the modules the gates were split into (tests, the parity harness and `callPreflight` read these).
export { COMPLETION_GATE_BUDGET_MS } from './shipDeltaCompletion';
export { evidenceSummary, outgoingUpToDate, policyOf, repoArgOf, type Refusal } from './shipEvidence';
export { runReviewGate, type ReviewGateResult, type ReviewRound } from './shipReviewGate';
export { approvedReviewFor, authorModelsOf, noteAuthorModel } from './shipReviews';

/**
 * What the model reads for a publish whose ref is already on the upstream. A pull request has
 * nothing to open, and touched files still uncommitted mean nothing was committed to push —
 * both REFUSE so the model acts (commit first). Otherwise the push is a no-op pass, and only a
 * clean working tree is called "shipped".
 */
function upToDateOutcome(run: BrainRunContext, tool: string, landed: UpToDate): { refusal: string } | { note: string } {
  const sha = landed.head.slice(0, 7);
  const on = landed.upstream || 'the upstream';
  if (tool === 'open_pull_request') {
    return { refusal: `${tool} refused: HEAD ${sha} is already in ${on}; there is nothing to open a PR for. Commit the change on the ticket branch (git_commit with a \`branch\`) first.` };
  }
  const mine = landed.uncommitted.filter((p) => wroteThisRun(p, run.c.touchedFiles ?? []));
  if (mine.length) {
    const shown = mine.slice(0, 5).join(', ') + (mine.length > 5 ? ', …' : '');
    return { refusal: `${tool} refused: nothing committed to push — ${mine.length} touched file${mine.length === 1 ? ' is' : 's are'} uncommitted (${shown}); HEAD ${sha} is already on ${on}. Commit them (git_commit), then push.` };
  }
  return landed.uncommitted.length
    ? { note: `${tool}: nothing to push — HEAD ${sha} is already on ${on}, so the push is a no-op (the working tree has ${landed.uncommitted.length} uncommitted change${landed.uncommitted.length === 1 ? '' : 's'} this run did not make). Do not retry.` }
    : { note: `${tool}: nothing to publish — HEAD ${sha} is already on ${on}, so the push is a no-op. The change has shipped; do not retry.` };
}

/**
 * The push / pull-request gate — the real done gate (PRD §4.5). Reads the host's real
 * commits (`GitPort.outgoing`), hashes the bytes, runs the full verifier tier on any
 * file lacking fresh evidence, then asks the PURE `outgoingGate`. Pure with respect to
 * the ports: given the same port results it always reaches the same verdict.
 *
 * When `reviewer` is bound (OD-1), an approved independent review is also required;
 * the reviewer is handed the diff and the evidence summary ONLY.
 *
 * A pull request is compared against the merge-base with ITS base branch (`args.base`,
 * else origin's default) — after the branch was pushed, `@{u}` is the branch itself and
 * the set would be empty. When the host cannot compute the outgoing change at all (no
 * upstream, no PR base, no outgoing commits), the gate REFUSES naming why — the port's
 * contract (`runTypes` `GitPort.outgoing.unavailable`) is "never a pass", and a publish
 * with nothing verifiable has nothing to publish. No review is spent on an empty diff.
 * (A single CHECK that could not run is different: OD-3 passes it and reports it.)
 */
export async function runOutgoingGate(
  run: BrainRunContext,
  repo: string,
  tool = 'git_push',
  args?: unknown,
): Promise<{ verdict: GateVerdict; diffHash: string | null; gated: boolean; advisories?: readonly string[]; upToDate?: string }> {
  const git = run.req.git;
  if (!git) return { verdict: { ok: true, unavailable: [] }, diffHash: null, gated: false };
  const pullRequest = tool === 'open_pull_request';
  const { base, branch } = (args ?? {}) as { base?: unknown; branch?: unknown };
  // The TARGET ref: a `branch` arg publishes that branch by ref, whatever the checkout is —
  // so its outgoing change (and whether it is the base branch) is computed for IT, never HEAD.
  const ref = typeof branch === 'string' && branch.trim() ? branch.trim() : undefined;
  const opts = {
    ...(pullRequest ? { pullRequest: typeof base === 'string' && base.trim() ? { base: base.trim() } : {} } : {}),
    ...(ref ? { ref } : {}),
  };
  const out = await git.outgoing(repo, Object.keys(opts).length ? opts : undefined);
  const { files, diffHash, baseBranch, diff } = out;
  // A push to a non-base branch is not gated — it cannot land on main without a pull
  // request, and the PR itself is gated (PRD §4.5). `baseBranch` describes the TARGET ref.
  if (!baseBranch && !pullRequest) return { verdict: { ok: true, unavailable: [] }, diffHash, gated: false };
  // EMPTY vs UNCOMPUTABLE are different outcomes and must not share a refusal:
  //   · uncomputable (`out.unavailable` — no upstream, no PR base) → refuse, never a pass (OD-3);
  //   · empty but computable (files.length 0 / blank diff on an UP-TO-DATE base branch)
  //     means the run's commits already reached the base branch — there is NOTHING left to
  //     verify or review. Passing here is what lets a change that was pushed by another
  //     session (or a retry after a successful push) settle instead of dead-ending on a
  //     stale "no outgoing change" refusal (#6632). A still-ahead branch never hits this:
  //     the port returns its real files/diff, so the full evidence + review gate runs below.
  //   · already on the upstream (`outgoingUpToDate` for THIS ref; the port also sets
  //     `unavailable` for it) → checked FIRST so the model is told exactly why there is nothing
  //     to publish ({@link upToDateOutcome}) instead of a "not verified" refusal it retries.
  const landed = outgoingUpToDate(out, ref ?? 'HEAD');
  if (landed) {
    const outcome = upToDateOutcome(run, tool, landed);
    return 'refusal' in outcome
      ? { verdict: { ok: false, reason: outcome.refusal }, diffHash, gated: true }
      : { verdict: { ok: true, unavailable: [] }, diffHash, gated: true, upToDate: outcome.note };
  }
  if (out.unavailable) {
    return { verdict: { ok: false, reason: `${tool} refused: not verified — ${out.unavailable}. Commit the change on a branch with an upstream (or name the pull request base) and retry.` }, diffHash, gated: true };
  }
  if (out.diffFailed) {
    // `git diff` itself failed (non-zero exit): the diff is unknown, never a pass.
    return { verdict: { ok: false, reason: `${tool} refused: not verified — the diff could not be computed (${out.diffFailed}) for ${files.length} outgoing file${files.length === 1 ? '' : 's'}. Retry once git is healthy.` }, diffHash, gated: true };
  }
  if (files.length > 0 && diff !== undefined && !diff.trim()) {
    // Commits exist but their net diff is empty (a commit and its revert): nothing to check or review.
    return {
      verdict: { ok: true, unavailable: [] },
      diffHash,
      gated: true,
      upToDate: `${tool}: nothing to check — the ${files.length} outgoing file${files.length === 1 ? '' : 's'} cancel out (the net diff is empty), so no checks ran. Do not retry.`,
    };
  }
  if (files.length === 0) {
    // Nothing was checked, so never report "checks passed": say there is nothing to check or push.
    return {
      verdict: { ok: true, unavailable: [] },
      diffHash,
      gated: true,
      upToDate: `${tool}: nothing to check or push — no outgoing commits against the comparison ref, so no checks ran. Do not retry.`,
    };
  }
  // Full tier for exactly the files whose bytes changed under it since the last check.
  await verifyPaths(run, files);
  const verdict = outgoingGate(files, run.evidence, policyOf(run));
  // Failing evidence refuses on its own — no reviewer sub-run is spent on a change that cannot ship.
  if (!verdict.ok) return { verdict, diffHash, gated: true };
  const reviewed = await runReviewGate(run, diffHash, { repo, diff: diff ?? '', tool });
  if (!reviewed.verdict.ok) return { verdict: reviewed.verdict, diffHash, gated: true };
  // The actual publish (push/PR) may still fail after this gate passes — this repo's review
  // rounds reset only when the publish SUCCEEDS, in `shipGateAdvisory` (the one place that
  // sees the real publish result), never here at gate-pass time.
  return { verdict, diffHash, gated: true, advisories: reviewed.advisories };
}

// ── Preflight entry point ───────────────────────────────────────────────────

const isBaseBranchPush = (name: string, args: unknown): boolean =>
  name === 'git_push' && (args as { allowBaseBranch?: unknown } | null)?.allowBaseBranch === true;

function isCompleteReviewRecord(name: string, args: unknown): boolean {
  if (name !== 'builtin_reviews_record') return false;
  return (args as { verdict?: unknown } | null)?.verdict === 'complete';
}

/** What the preflight does with a call: refuse it, or let it through (with what the approval prompt shows). */
export type ShipPreflight = { refusal: Refusal } | { evidence?: string };

/**
 * THE call `callPreflight` makes, after routing and BEFORE the human confirm gate.
 * Returns a refusal the model reads and acts on (no human prompt), or the evidence
 * line the confirm prompt carries (PRD §4.5 "Approval prompt"). INERT unless the host
 * bound a git port — no port, no gate, `{}`: the call proceeds exactly as before.
 */
export async function shipGatePreflight(run: BrainRunContext, name: string, args: unknown): Promise<ShipPreflight> {
  if (!run.req.git) return {};
  // Ticket → done: refused BEFORE the update runs, so "CANNOT MARK DONE" is true when the model reads it.
  if (isTicketCompletion(name, args)) {
    const deltaRefusal = await deltaTicketCompletionRefusal(run, args);
    if (deltaRefusal) return { refusal: deltaRefusal };
    const refusal = await completionGateRefusal(run);
    return refusal ? { refusal } : {};
  }
  // EVERY git_push starts with no pending gated hash: only a push this call gates below may leave one, so a
  // later successful push (gated or not) can never record a stale hash from an earlier, abandoned gate pass.
  if (name === 'git_push') noteGatedPublish(run, null);
  const publish = isBaseBranchPush(name, args) || name === 'open_pull_request';
  if (!publish && !isCompleteReviewRecord(name, args)) return {};
  try {
    if (publish) {
      // git_push (base branch) and open_pull_request: the outgoing + review gates hold.
      const { verdict, diffHash, gated, advisories, upToDate } = await runOutgoingGate(run, repoArgOf(args), name, args);
      if (!verdict.ok) return { refusal: { ok: false, error: verdict.reason } };
      if (upToDate) return { evidence: upToDate };
      // A base-branch push that passed its gate: remember the diff it passed on until the push result is known.
      if (gated && name === 'git_push') noteGatedPublish(run, diffHash);
      return gated ? { evidence: approvalEvidence(run, verdict.unavailable, diffHash, advisories) } : {};
    }
    // A complete review record requires a genuine approval for this diff.
    const repo = repoArgOf(args);
    const out = await run.req.git.outgoing(repo);
    let approved = out.diffHash ? approvedReviewFor(run, out.diffHash) : null;
    if (!approved && run.req.reviewer && !out.unavailable && out.diffHash && (out.diff ?? '').trim()) {
      const reviewed = await runReviewGate(run, out.diffHash, { repo, diff: out.diff ?? '', tool: name });
      if (!reviewed.verdict.ok) return { refusal: { ok: false, error: reviewed.verdict.reason } };
      approved = approvedReviewFor(run, out.diffHash);
    }
    if (!approved) {
      return { refusal: { ok: false, error: `${name} refused: no independently approved review exists for the current diff.` } };
    }
    (args as Record<string, unknown>).reviewerRef = approved.reviewerModel;
    (args as Record<string, unknown>).evidence = evidenceSummary(run);
    return {};
  } catch (e) {
    // The gate could not read the change (git / verifier / reviewer threw). A gated act
    // never proceeds unverified — and never breaks the run: the model reads why.
    const why = e instanceof Error ? e.message : String(e);
    return { refusal: { ok: false, error: `${name} refused: the ship gate could not read the outgoing change (${why}). Fix the repository state and retry.` } };
  }
}

/**
 * The line the approval prompt shows for a gated publish that passed (PRD §4.5, OD-3):
 * what the checks proved, what could not run (never reported as verified), and who reviewed.
 * (A change nothing could be checked on never reaches here: {@link runOutgoingGate} refuses it.)
 */
function approvalEvidence(run: BrainRunContext, unavailable: readonly string[], diffHash: string | null, advisories?: readonly string[]): string {
  const checks = unavailable.length
    ? `checks passed · ${unavailable.length} check${unavailable.length === 1 ? '' : 's'} could not run here (not verified)`
    : 'checks passed';
  const reviewer = diffHash ? approvedReviewFor(run, diffHash)?.reviewerModel : undefined;
  const head = reviewer ? `${checks} · reviewed by ${reviewer}` : checks;
  if (!advisories?.length) return head;
  return `${head} · ${advisories.length} advisory note${advisories.length === 1 ? '' : 's'} (never blocking): ${advisories.join('; ')}`;
}

// ── Runner advisory entry point ─────────────────────────────────────────────

/**
 * What `callRunner` attaches to the result the model reads. ADVISORY ONLY — the
 * refusals live in the preflight. Returns null while nothing applies.
 */
export async function shipGateAdvisory(run: BrainRunContext, name: string, args: unknown, out: unknown): Promise<string | null> {
  // INERT without the host's git port: a host that binds no ports reads exactly what it did before.
  if (!run.req.git) return null;
  // run_command (incl. background): publishing straight from the shell is pointed at
  // the gated tools. Not a refusal — the outgoing gate catches shell commits at push
  // because it reads the real commits.
  if (name === 'run_command') {
    const command = (args as { command?: unknown } | null)?.command;
    if (typeof command === 'string') return shellPublishHint(command);
    return null;
  }
  // A publish that actually SUCCEEDED (this is the only place that sees the real publish
  // result): the repo's review rounds reset — they counted toward THIS change only. Runs
  // whether the approval was fresh or reused, so a prior cycle's rounds never leak into the
  // next change for the same repo. On a failed publish the rounds stay (finding #3: a
  // gate-pass must not wipe the round history when the push never left the machine).
  const publishSucceeded =
    (name === 'git_push' || name === 'open_pull_request') && !isFailed(out);
  if (publishSucceeded) {
    const repo = repoArgOf(args);
    run.c.shipReviewRounds = run.c.shipReviewRounds.filter((r) => r.repo !== repo);
  }
  // The diff a gated base-branch push passed on becomes the SHIPPED diff only when the push succeeded.
  if (name === 'git_push') noteChangeShipped(run, publishSucceeded);
  // git_commit: NO refusal — run the full tier EARLY on the committed paths so the push
  // is fast, and return failures as an advisory. Commits are local and reversible.
  if (name === 'git_commit' && run.req.verifier && !isFailed(out)) {
    const verdict = await outgoingEvidenceVerdict(run, repoArgOf(args));
    return verdict && !verdict.ok ? `ADVISORY (commit not refused): ${verdict.reason}` : null;
  }
  // Ticket → done is NOT gated here: the outgoing-gate condition (PRD §4.3) is refused in
  // the PREFLIGHT ({@link shipGatePreflight}), before the ticket update runs.
  return null;
}

/**
 * The outgoing changes against their evidence (PRD §4.3) — the host's real commits
 * (`GitPort.outgoing`), the full verifier tier on any file lacking fresh evidence, then the
 * PURE `outgoingGate`. No review and no base-branch exemption: this is the evidence half,
 * what a commit's advisory and ticket completion read. Undefined ONLY when no git port is
 * bound (the caller behaves exactly as a host without one). A bound port that throws FAILS
 * CLOSED — a refusing verdict naming the error — because a gated act never proceeds
 * unverified (the same rule {@link shipGatePreflight} keeps). It never throws: the run reads why.
 */
export async function outgoingEvidenceVerdict(run: BrainRunContext, repo: string): Promise<GateVerdict | undefined> {
  const git = run.req.git;
  if (!git) return undefined;
  try {
    const { files } = await git.outgoing(repo);
    await verifyPaths(run, files);
    return outgoingGate(files, run.evidence, policyOf(run));
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    return { ok: false, reason: `the ship gate could not read or verify the outgoing change (${why}). Fix the repository state and retry.` };
  }
}

function isFailed(out: unknown): boolean {
  const o = out as { ok?: unknown } | null;
  return o != null && typeof o === 'object' && o.ok === false;
}
