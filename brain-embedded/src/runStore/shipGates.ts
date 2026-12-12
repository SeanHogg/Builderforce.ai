/**
 * SHIP GATES (PRD 45 §4.5) — the orchestration the preflight and the runner call.
 *
 * This is the HOST half of the deterministic run gates: it wires the PURE gates in
 * `@builderforce/run-guards` (`outgoingGate`, `reviewGate`, `shellPublishHint`) to the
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
 *     marked done is refused here too (bounded, this run's own outgoing files only), so the
 *     ticket is never already done when the model reads why.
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
 */

import {
  DEFAULT_EVIDENCE_POLICY,
  fileIsUnchecked,
  MAX_BLOCKING_REVIEW_ROUNDS,
  applyReviewRoundCap,
  outgoingGate,
  reviewGate,
  shellPublishHint,
  type CheckRecord,
  type EvidencePolicy,
  type GateVerdict,
  type ReviewVerdict,
} from '@builderforce/run-guards';
import { completionBlockedAdvisory, isTicketCompletion } from '../completionGuard';
import type { BrainRunContext } from './brainRunContext';
import { nowIso, pushTrace } from './runCells';
import { parseSyncId } from '@builderforce/local-first';
import { settleView } from './runBackstops';
import { verificationOf } from '../run/brainCloseOut';
import { finishConditionMet } from './deterministicFinish';
import { noteChangeShipped, noteGatedPublish, shippedChangeReviewed } from './shippedReview';
import { stripLeadingDotSlash, toPosixPath } from '@builderforce/code/walk';

/** What a refusal call returns to the model (ordinary tool result, `ok:false`). */
export interface Refusal {
  ok: false;
  error: string;
}

// ── Author models (OD-1) ────────────────────────────────────────────────────

/** Remember which model wrote this run's code — the review gate refuses a reviewer on an author model. */
export function noteAuthorModel(run: BrainRunContext, model: string | null | undefined): void {
  if (model) run.c.authorModels.add(model);
}

/** The models that authored this run's changes (deduped, insertion order). */
export function authorModelsOf(run: BrainRunContext): readonly string[] {
  return [...run.c.authorModels];
}

// ── Verifier plumbing ───────────────────────────────────────────────────────

/** The run's evidence policy — policy is data (PRD §4.3), defaulting to the VSIX policy. */
export function policyOf(run: BrainRunContext): EvidencePolicy {
  return run.req.evidencePolicy ?? DEFAULT_EVIDENCE_POLICY;
}

/** The file's extension as the policy keys it (`.ts`), lower-cased; '' when none. */
function extensionOf(path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}

/**
 * Does this outgoing file lack FRESH evidence — a check kind its policy requires with no
 * record for its current hash? A deleted file has no bytes to check and never lacks any.
 */
function lacksEvidence(
  file: { absPath: string; hash: string; deleted?: boolean },
  ledger: BrainRunContext['evidence'],
  policy: EvidencePolicy,
): boolean {
  if (file.deleted) return false;
  const required: readonly CheckRecord['kind'][] = policy.required[extensionOf(file.absPath)] ?? [];
  const checks = ledger.for(file.absPath, file.hash);
  return required.some((kind) => {
    const records = checks.filter((r) => r.kind === kind);
    if (records.length === 0) return true;
    // A check whose LATEST record failed is re-run, not treated as evidenced: a
    // transient failure must be re-verifiable on retry, never a permanent refusal
    // the gate can never clear (verifyPaths only re-runs checks that lack records).
    return records.reduce((a, b) => (b.at >= a.at ? b : a)).outcome === "fail";
  });
}

/**
 * Run `verifier.full` on exactly the outgoing files that EXIST and lack fresh evidence
 * (deleted files and files already checked at their current hash are skipped), and record
 * every returned check against the file's current hash.
 */
async function verifyPaths(
  run: BrainRunContext,
  files: readonly { absPath: string; hash: string; deleted?: boolean; unavailable?: string }[],
  opts?: { budgetMs?: number },
): Promise<void> {
  const verifier = run.req.verifier;
  if (!verifier) return;
  const policy = policyOf(run);
  // A file the host marked `unavailable` (its working-tree bytes are not the pushed bytes) is never checked on disk.
  const pending = files.filter((f) => !f.unavailable && lacksEvidence(f, run.evidence, policy));
  if (!pending.length) return;
  const byPath = new Map(pending.map((f) => [f.absPath, f.hash]));
  const records = await verifier.full(pending.map((f) => f.absPath), opts);
  const now = Date.now();
  for (const [absPath, hash] of byPath) {
    for (const check of records.get(absPath) ?? []) {
      run.evidence.record(absPath, hash, { ...check, at: check.at || now });
    }
  }
}

// ── Outgoing gate (push / PR / commit) ──────────────────────────────────────

type OutgoingChange = Awaited<ReturnType<NonNullable<BrainRunContext['req']['git']>['outgoing']>>;

type UpToDate = NonNullable<OutgoingChange['upToDate']>;

/**
 * THE "already on the upstream" reading of an outgoing result: the port COMPUTED an empty set
 * because `ref` (the tool's `branch`, else "HEAD") is already on the comparison ref. Null
 * otherwise — a real "cannot compute" (no upstream, git error), or an `upToDate` computed for a
 * DIFFERENT ref (never pass a publish on another branch's emptiness). The push gate and the
 * ticket-done check share it.
 */
export function outgoingUpToDate(out: OutgoingChange, ref = 'HEAD'): UpToDate | null {
  return out.upToDate?.head && out.upToDate.ref === ref ? out.upToDate : null;
}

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

// ── Review gate (OD-1) ──────────────────────────────────────────────────────

/** One recorded review-gate round — the {@link RunCell.shipReviewRounds} entry shape. */
export interface ReviewRound {
  repo: string;
  round: number;
  verdict: ReviewVerdict;
}

/** What a review sub-run decided: the ok/refusal gate verdict plus the deduped advisories. */
export interface ReviewGateResult {
  verdict: GateVerdict;
  /** True when THIS call ran a review sub-run (false when a standing approval was reused). */
  reviewed: boolean;
  /** The recorded (cap-applied) verdict of the sub-run — null when no sub-run ran. */
  review: ReviewVerdict | null;
  advisories: readonly string[];
}

/** The latest review-gate-approved verdict, or null while none satisfies the gate. */
export function approvedReviewFor(run: BrainRunContext, currentDiffHash: string): ReviewVerdict | null {
  for (const review of run.c.shipReviews) {
    if (reviewGate(review, authorModelsOf(run), currentDiffHash).ok) return review;
  }
  return null;
}

/** The rounds recorded for one repo, oldest first. */
function roundsFor(run: BrainRunContext, repo: string): ReviewRound[] {
  return run.c.shipReviewRounds.filter((r) => r.repo === repo);
}

/**
 * The repo's next review round: 1 + EVERY round already recorded for it — approved and
 * changes_requested alike. Counting only changes_requested lets the counter stall (a
 * cap-demoted approval is not changes_requested) and regress, so the resolution-only cap
 * could be dodged; every recorded round advances the sequence.
 */
function nextRoundOf(run: BrainRunContext, repo: string): number {
  return roundsFor(run, repo).length + 1;
}

/** The cap's check list: the deduped UNION of ALL the repo's earlier rounds' blocking findings. */
function priorBlockingOf(repoRounds: readonly ReviewRound[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of repoRounds) {
    for (const f of r.verdict.findings) {
      const key = f.toLowerCase().replace(/\s+/g, ' ').trim();
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(f);
      }
    }
  }
  return out;
}

/** The advisories deduped across ALL of the repo's recorded rounds (oldest first). */
function advisoriesFor(repoRounds: readonly ReviewRound[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of repoRounds) {
    for (const a of r.verdict.advisories ?? []) {
      if (!seen.has(a)) {
        seen.add(a);
        out.push(a);
      }
    }
  }
  return out;
}

/**
 * Ask the reviewer port for one independent review round and gate it with the PURE gates:
 * the review runs with this repo's `round` number and the union of its earlier blocking
 * findings; the resolution-only {@link applyReviewRoundCap} demotes a finding that matches
 * no prior blocker from {@link MAX_BLOCKING_REVIEW_ROUNDS} on; then `reviewGate` refuses on
 * no review / an author model / `changes_requested` / a moved diff. The CAPPED verdict is
 * recorded EVERY round (per repo), approved verdicts also land on `shipReviews`, and every
 * round is traced `ship.review_round`.
 */
export async function runReviewGate(
  run: BrainRunContext,
  currentDiffHash: string,
  change: { repo: string; diff: string; tool: string } = { repo: '', diff: '', tool: 'git_push' },
): Promise<ReviewGateResult> {
  const none = (verdict: GateVerdict): ReviewGateResult => ({ verdict, reviewed: false, review: null, advisories: [] });
  const reviewer = run.req.reviewer;
  if (!reviewer) return none({ ok: true, unavailable: [] });
  // An approved review of THIS diff already stands — the same bytes need no second sub-run.
  if (approvedReviewFor(run, currentDiffHash)) return none({ ok: true, unavailable: [] });
  const authors = authorModelsOf(run);
  const evidence = evidenceSummary(run);
  const repoRounds = roundsFor(run, change.repo);
  const round = nextRoundOf(run, change.repo);
  const priorBlocking = priorBlockingOf(repoRounds);
  const res = await reviewer.review({ repo: change.repo, diff: change.diff, evidence, authorModels: authors, priorBlocking, round });
  if ('refused' in res) {
    return none({ ok: false, reason: `${change.tool} refused: ${res.refused}` });
  }
  const capped = applyReviewRoundCap(res, priorBlocking, round);
  const verdict = reviewGate(capped, authors, currentDiffHash);
  // A cap that DEMOTED the verdict approved findings the reviewer still raised: it is not a
  // genuine approval and is never written to `shipReviews` — `approvedReviewFor` must not
  // match a later call to it (a `complete` review-record would then name a reviewer who
  // actually still flagged the diff). The push passes on THIS call's verdict alone.
  const capApproved = capped.verdict === 'approved' && res.verdict !== 'approved';
  run.c.shipReviewRounds.push({ repo: change.repo, round, verdict: capped });
  if (verdict.ok && !capApproved) run.c.shipReviews.push(capped);
  pushTrace(run.c, {
    ts: nowIso(),
    category: 'message',
    label: 'ship.review_round',
    args: {
      repo: change.repo,
      round,
      reviewer: capped.reviewerModel,
      blocking: capped.findings.length,
      advisory: (capped.advisories ?? []).length,
      capped: round >= MAX_BLOCKING_REVIEW_ROUNDS && capped.verdict !== res.verdict,
    },
  });
  return { verdict, reviewed: true, review: capped, advisories: advisoriesFor(roundsFor(run, change.repo)) };
}

/** A short evidence summary handed to the reviewer (and the `complete` gate). */
export function evidenceSummary(run: BrainRunContext): string {
  const lines: string[] = [];
  for (const ev of run.evidence.snapshot()) {
    for (const check of ev.checks) {
      lines.push(`${ev.path} ${check.kind} "${check.name}": ${check.outcome}`);
    }
  }
  return lines.join('\n') || '(no evidence recorded yet)';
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

/** The completion check's whole budget: it answers within this or records "unavailable" (never minutes). */
export const COMPLETION_GATE_BUDGET_MS = 20_000;

/** Does an outgoing file's path name one of the paths this run wrote (workspace-relative or absolute)? */
function wroteThisRun(absPath: string, touched: readonly string[]): boolean {
  const norm = (p: string): string => stripLeadingDotSlash(toPosixPath(p)).toLowerCase();
  const target = norm(absPath);
  return touched.some((t) => {
    const p = norm(t);
    return !!p && (target === p || target.endsWith(`/${p}`));
  });
}

/**
 * The ticket-completion half of the outgoing gate (PRD §4.3), run in the PREFLIGHT so the
 * ticket is not yet done when the model reads the refusal. Applies only when this run
 * changed code, and only to the outgoing files THIS run wrote — a shared working tree's
 * other commits never block it. The evidence ledger is read first; any check still missing
 * runs under {@link COMPLETION_GATE_BUDGET_MS} total, never waited on beyond it.
 *
 * FAILS CLOSED, like {@link shipGatePreflight}: a git / verifier error, the budget running
 * out, or an outgoing change the host could not compute each REFUSE the update, naming
 * why. The one exception is an uncomputable change on the BASE branch: the port tracks an
 * upstream there, so the only thing it cannot compute is an empty set — the run's work has
 * already landed, which is exactly what done means. Every non-pass outcome is traced
 * (`tools.completion_gate`). Null ⇒ the update proceeds.
 */
async function completionGateRefusal(run: BrainRunContext): Promise<Refusal | null> {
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

/** The `repo` argument a git tool carries (empty string when unnamed). */
export function repoArgOf(args: unknown): string {
  const r = (args as { repo?: unknown } | null)?.repo;
  return typeof r === 'string' ? r : '';
}

/**
 * W5 — a model-initiated `done` on the RUN'S OWN DELTA TICKET holds the SAME evidence
 * rule the host close-out uses: the change must be verified ({@link verificationOf}) and
 * carry no outstanding placeholder ({@link finishConditionMet} reads both). Non-delta
 * tickets keep current behaviour (the {@link completionGateRefusal} path). A non-local id
 * can never be the run's own delta, so it is not gated here.
 */
async function deltaTicketCompletionRefusal(run: BrainRunContext, args: unknown): Promise<Refusal | null> {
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
  // ONE rule with the host close-out (`shippedChangeReviewed`): a verified-but-unreviewed change is
  // not done. Reviewed means a reviewGate-approved review of the diff that SHIPPED (remembered at the
  // successful push — the outgoing diff is empty afterwards) or of the current outgoing diff.
  const outgoing = await run.req.git?.outgoing(repoArgOf(args));
  const diffHash = outgoing && !('unavailable' in outgoing && outgoing.unavailable) ? outgoing.diffHash : null;
  const reviewed = shippedChangeReviewed(run, { outgoingDiffHash: diffHash }).reviewed;
  if (finishConditionMet({ shipped: true, verified: verification.verified && reviewed, openPlaceholders: open, hasTicket: true })) return null;
  const reason = !verification.verified
    ? `the run holds no passing verification for its change (${verification.reason})`
    : !reviewed
      ? 'no reviewGate-approved review of the current diff or of the change that shipped'
      : open > 0
        ? `${open} placeholder(s) are still outstanding`
        : 'the run is not verified to have shipped';
  return { ok: false, error: `CANNOT MARK DONE — this is the run's own delta ticket (#${deltaId}): ${reason}. Finish the work and let the host close it out, or leave it in review.` };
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
