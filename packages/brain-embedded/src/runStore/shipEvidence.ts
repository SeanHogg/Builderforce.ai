/**
 * SHIP EVIDENCE — the shared plumbing the ship gates read: the evidence policy, running the verifier
 * on the files that lack fresh evidence, the "already on the upstream" reading of an outgoing result,
 * and the small argument/path helpers. Split out of `shipGates` so the gates, the review gate and the
 * ticket-completion refusal share ONE copy.
 */

import { DEFAULT_EVIDENCE_POLICY, type CheckRecord, type EvidencePolicy } from '@builderforce/agent-tools/run-guards';
import { stripLeadingDotSlash, toPosixPath } from '@builderforce/code/walk';
import type { BrainRunContext } from './brainRunContext';

/** What a refusal call returns to the model (ordinary tool result, `ok:false`). */
export interface Refusal {
  ok: false;
  error: string;
}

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
export async function verifyPaths(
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

export type OutgoingChange = Awaited<ReturnType<NonNullable<BrainRunContext['req']['git']>['outgoing']>>;

export type UpToDate = NonNullable<OutgoingChange['upToDate']>;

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

/** Does an outgoing file's path name one of the paths this run wrote (workspace-relative or absolute)? */
export function wroteThisRun(absPath: string, touched: readonly string[]): boolean {
  const norm = (p: string): string => stripLeadingDotSlash(toPosixPath(p)).toLowerCase();
  const target = norm(absPath);
  return touched.some((t) => {
    const p = norm(t);
    return !!p && (target === p || target.endsWith(`/${p}`));
  });
}

/** The `repo` argument a git tool carries (empty string when unnamed). */
export function repoArgOf(args: unknown): string {
  const r = (args as { repo?: unknown } | null)?.repo;
  return typeof r === 'string' ? r : '';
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
