/**
 * `shipGatePreflight` — the ONE call `callPreflight` makes before the human confirm gate
 * (PRD 45 §4.5). Inert without a git port; refuses a gated publish on failing evidence or
 * no independent review; hands the approval prompt its evidence line on a pass.
 */
import { describe, expect, it, vi } from 'vitest';
import { createEvidenceLedger, type CheckRecord } from '@builderforce/agent-tools/run-guards';
import { COMPLETION_GATE_BUDGET_MS, shipGateAdvisory, shipGatePreflight } from './shipGates';
import type { BrainRunContext } from './brainRunContext';
import type { GitPort, ReviewerPort, VerifierPort } from './runTypes';

const FILE = '/repo/src/a.ts';

const git = (over: Partial<Awaited<ReturnType<GitPort['outgoing']>>> = {}): GitPort => ({
  outgoing: async () => ({ files: [{ absPath: FILE, hash: 'h1', isNew: false, deleted: false }], diffHash: 'diff-1', baseBranch: true, diff: 'DIFF TEXT', ...over }),
});

const verifier = (outcome: CheckRecord['outcome']): VerifierPort => ({
  diagnostics: async () => null,
  full: async (paths) => new Map(paths.map((p) => [p, [{ kind: 'typecheck' as const, name: 'tsc', outcome, exitCode: outcome === 'fail' ? 2 : 0, findings: [], at: 1 }]])),
});

const approving = (model = 'reviewer-model'): ReviewerPort & { review: ReturnType<typeof vi.fn> } => ({
  review: vi.fn(async () => ({ reviewerModel: model, verdict: 'approved' as const, diffHash: 'diff-1', findings: [] })),
});

const runWith = (req: Partial<BrainRunContext['req']>): BrainRunContext =>
  ({ req, evidence: createEvidenceLedger(), c: { authorModels: new Set(['author-model']), shipReviews: [], shipReviewRounds: [], trace: [], runTraceFrom: 0, listeners: new Set() } }) as unknown as BrainRunContext;

const PUSH = { allowBaseBranch: true };

/** A run cell the completion gate can trace onto (`pushTrace` publishes a snapshot). */
const cell = (c: Record<string, unknown>) => ({ authorModels: new Set(), shipReviews: [], shipReviewRounds: [], trace: [], runTraceFrom: 0, listeners: new Set(), ...c });

describe('shipGatePreflight', () => {
  it('is inert without a git port — every call proceeds exactly as before', async () => {
    const run = runWith({ verifier: verifier('fail'), reviewer: approving() });
    expect(await shipGatePreflight(run, 'git_push', PUSH)).toEqual({});
    expect(await shipGatePreflight(run, 'open_pull_request', {})).toEqual({});
    expect(await shipGatePreflight(run, 'builtin_reviews_record', { taskId: 1, verdict: 'complete' })).toEqual({});
    expect(await shipGateAdvisory(run, 'run_command', { command: 'git commit -am x && git push' }, { ok: true })).toBeNull();
  });

  it('does not gate a non-base-branch push or an ungated tool', async () => {
    const run = runWith({ git: git({ baseBranch: false }), verifier: verifier('fail') });
    expect(await shipGatePreflight(run, 'git_push', {})).toEqual({});
    expect(await shipGatePreflight(run, 'git_push', PUSH)).toEqual({});
    expect(await shipGatePreflight(run, 'read_file', { path: FILE })).toEqual({});
  });

  it('refuses a base-branch push on failing evidence without spending a review', async () => {
    const reviewer = approving();
    const gate = await shipGatePreflight(runWith({ git: git(), verifier: verifier('fail'), reviewer }), 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.ok).toBe(false);
    expect(reviewer.review).not.toHaveBeenCalled();
  });

  it('gates open_pull_request even off the base branch', async () => {
    const gate = await shipGatePreflight(runWith({ git: git({ baseBranch: false }), verifier: verifier('fail') }), 'open_pull_request', {});
    expect('refusal' in gate).toBe(true);
  });

  it('hands the reviewer the real diff, and the prompt "checks passed · reviewed by <model>"', async () => {
    const reviewer = approving();
    const run = runWith({ git: git(), verifier: verifier('pass'), reviewer });
    // The fake verifier records typecheck only, so the diagnostics + test checks are reported unavailable (OD-3), never as verified.
    expect(await shipGatePreflight(run, 'git_push', PUSH)).toEqual({ evidence: 'checks passed · 2 checks could not run here (not verified) · reviewed by reviewer-model' });
    expect(reviewer.review).toHaveBeenCalledWith(expect.objectContaining({ diff: 'DIFF TEXT', authorModels: ['author-model'] }));
    // The same diff needs no second review sub-run.
    await shipGatePreflight(run, 'git_push', PUSH);
    expect(reviewer.review).toHaveBeenCalledTimes(1);
  });

  it('refuses a push the reviewer refuses, naming the tool', async () => {
    const reviewer: ReviewerPort = { review: async () => ({ refused: 'add a model' }) };
    const gate = await shipGatePreflight(runWith({ git: git(), verifier: verifier('pass'), reviewer }), 'open_pull_request', {});
    expect(gate).toEqual({ refusal: { ok: false, error: 'open_pull_request refused: add a model' } });
  });

  it('can record a complete independent review even when only one model authored the change', async () => {
    const reviewer = approving();
    const run = runWith({ git: git(), verifier: verifier('pass'), reviewer });
    const record = { taskId: 1, verdict: 'complete' } as Record<string, unknown>;
    expect(await shipGatePreflight(run, 'builtin_reviews_record', record)).toEqual({});
    expect(record.reviewerRef).toBe('reviewer-model');
    await shipGatePreflight(run, 'git_push', PUSH);
    expect(reviewer.review).toHaveBeenCalledTimes(1);
    // A gaps verdict is never gated.
    expect(await shipGatePreflight(runWith({ git: git() }), 'builtin_reviews_record', { taskId: 1, verdict: 'gaps' })).toEqual({});
  });

  it('runs evidence checks with the reviewer disabled and requires a real approval to record a complete review', async () => {
    const run = runWith({ git: git(), verifier: verifier('pass') });
    const published = await shipGatePreflight(run, 'git_push', PUSH);
    expect(published).toEqual({ evidence: 'checks passed · 2 checks could not run here (not verified)' });
    const failed = await shipGatePreflight(runWith({ git: git(), verifier: verifier('fail') }), 'git_push', PUSH);
    expect('refusal' in failed).toBe(true);
    const gate = await shipGatePreflight(run, 'builtin_reviews_record', { taskId: 1, verdict: 'complete' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/no independently approved review/);
  });

  it('regression: an empty computed outgoing set says nothing to check or push, never "checks passed"', async () => {
    const run = runWith({ git: git({ files: [], diff: '' }), verifier: verifier('pass'), reviewer: approving() });
    const gate = await shipGatePreflight(run, 'git_push', PUSH);
    expect('evidence' in gate && gate.evidence).toMatch(/nothing to check or push/);
    expect('evidence' in gate && gate.evidence).not.toMatch(/checks passed/);
  });

  it('regression: a FAILED git diff (diffFailed) refuses, never "nothing to check"', async () => {
    const run = runWith({ git: git({ diff: '', diffFailed: 'git diff exited 128' }), verifier: verifier('pass'), reviewer: approving() });
    const gate = await shipGatePreflight(run, 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.error).toMatch(/diff could not be computed/);
  });

  it('regression: outgoing files whose net diff is empty (a commit and its revert) pass with a "cancel out" note, no checks', async () => {
    const run = runWith({ git: git({ diff: '' }), verifier: verifier('fail'), reviewer: approving() });
    const gate = await shipGatePreflight(run, 'git_push', PUSH);
    expect('evidence' in gate && gate.evidence).toMatch(/cancel out/);
  });

  it('regression: a model cannot mark the run\'s OWN delta ticket done with no review / no verification (#6537)', async () => {
    // `builtin_tasks_update {status:"done"}` succeeded right after the review was refused.
    // The delta ticket holds the SAME evidence rule the host close-out uses.
    // CHANGED: the review is demanded only of a change this run shipped through a gated push (reviewer bound, a shipped hash remembered).
    const run = ({ req: { git: git(), reviewer: approving() }, evidence: createEvidenceLedger(),
      placeholderLedger: { outstanding: () => [] },
      c: { authorModels: new Set(['author-model']), shipReviews: [], shippedDiffHashes: ['diff-1'], deltaTicketId: 77, runId: 'r', touchedFiles: [FILE], deltaRecordedFiles: [], trace: [], listeners: new Set(), codeChanged: true } }) as unknown as BrainRunContext;
    // No verification recorded → refused.
    let gate = await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/no passing verification/);
    // Verification passes but there is no reviewGate-approved review of the current diff → still refused.
    run.evidence.record(FILE, 'h1', { kind: 'typecheck', name: 'tsc', outcome: 'pass', exitCode: 0, findings: [], at: 1 });
    run.evidence.record(FILE, 'h1', { kind: 'diagnostics', name: 'lsp', outcome: 'pass', exitCode: null, findings: [], at: 2 });
    run.evidence.record(FILE, 'h1', { kind: 'test', name: 'vitest', outcome: 'pass', exitCode: 0, findings: [], at: 3 });
    gate = await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/delta ticket/);
    // A NON-delta ticket id keeps current behaviour (not gated by the delta rule).
    expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 1, status: 'done' })).toEqual({});
  });

  it('regression: a DOC-ONLY run can mark its own delta ticket done with no verification and no review (#6630)', async () => {
    // No check the policy could ever fail a .md file, so there is nothing to verify or review —
    // the same files pass the outgoing gate with zero checks once an upstream exists.
    const run = ({ req: { git: git() }, evidence: createEvidenceLedger(),
      placeholderLedger: { outstanding: () => [] },
      c: { authorModels: new Set(['author-model']), shipReviews: [], deltaTicketId: 88, runId: 'r', touchedFiles: ['docs/notes.md'], deltaRecordedFiles: [], trace: [], listeners: new Set(), codeChanged: true } }) as unknown as BrainRunContext;
    expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 88, status: 'done' })).toEqual({});
    // A source file alongside the doc re-imposes the full rule (verification + review).
    (run.c as { touchedFiles: string[] }).touchedFiles = ['docs/notes.md', FILE];
    const gate = await shipGatePreflight(run, 'builtin_tasks_update', { id: 88, status: 'done' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/no passing verification/);
  });

  describe('regression: the model\'s done on its delta ticket reads the diff that SHIPPED, not the (now empty) outgoing diff', () => {
    /** The base branch right AFTER a push: nothing outgoing, so no diff hash. */
    const afterPush = () => git({ files: [], diffHash: null as never, diff: '', unavailable: 'HEAD is already on origin/main' });
    const shippedRun = (shipReviews: unknown[], shippedDiffHashes: string[]) => {
      const run = ({ req: { git: afterPush(), reviewer: approving() }, evidence: createEvidenceLedger(),
        placeholderLedger: { outstanding: () => [] },
        c: cell({ authorModels: new Set(['author-model']), shipReviews, shippedDiffHashes, deltaTicketId: 77, runId: 'r', touchedFiles: [FILE], deltaRecordedFiles: [], codeChanged: true }) }) as unknown as BrainRunContext;
      run.evidence.record(FILE, 'h1', { kind: 'typecheck', name: 'tsc', outcome: 'pass', exitCode: 0, findings: [], at: 1 });
      run.evidence.record(FILE, 'h1', { kind: 'diagnostics', name: 'lsp', outcome: 'pass', exitCode: null, findings: [], at: 2 });
      run.evidence.record(FILE, 'h1', { kind: 'test', name: 'vitest', outcome: 'pass', exitCode: 0, findings: [], at: 3 });
      return run;
    };
    const approvedDiff1 = { reviewerModel: 'reviewer-model', verdict: 'approved', diffHash: 'diff-1', findings: [] };

    it('regression: the model may mark its delta ticket done after a review-approved push to the base branch (outgoing diff is empty)', async () => {
      const run = shippedRun([approvedDiff1], ['diff-1']);
      expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' })).toEqual({});
    });

    it('regression: the model may not mark its delta ticket done after an unreviewed push', async () => {
      const run = shippedRun([], ['diff-1']);
      const gate = await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' });
      expect('refusal' in gate && gate.refusal.error).toMatch(/CANNOT MARK DONE.*no reviewGate-approved review/);
    });

    it('regression: a review of some OTHER diff does not clear a shipped change', async () => {
      const run = shippedRun([{ ...approvedDiff1, diffHash: 'diff-0' }], ['diff-1']);
      const gate = await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' });
      expect('refusal' in gate).toBe(true);
    });

    it('regression: a change that landed outside this run (no gated push here) still closes', async () => {
      const run = shippedRun([], []);
      expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' })).toEqual({});
    });

    it('regression: a host with git but no reviewer port closes as before', async () => {
      const run = shippedRun([], ['diff-1']);
      (run.req as { reviewer?: unknown }).reviewer = undefined;
      expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' })).toEqual({});
    });

    it('regression: a push passed at the review-round cap can be closed', async () => {
      const run = shippedRun([{ ...approvedDiff1, capped: true }], ['diff-1']);
      expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 77, status: 'done' })).toEqual({});
    });

    it('regression: a non-gated push clears a pending gated hash', async () => {
      const run = runWith({ git: git(), verifier: verifier('pass'), reviewer: approving() });
      await shipGatePreflight(run, 'git_push', PUSH);
      expect(run.c.gatedPublishDiffHash).toBe('diff-1');
      await shipGatePreflight(run, 'git_push', {});
      expect(run.c.gatedPublishDiffHash).toBeNull();
      await shipGateAdvisory(run, 'git_push', {}, { ok: true });
      expect(run.c.shippedDiffHashes ?? []).toEqual([]);
    });

    it('regression: a gated push that passes the review only at the round cap stores the review marked capped', async () => {
      const reviewer: ReviewerPort = { review: async () => ({ reviewerModel: 'reviewer-model', verdict: 'changes_requested' as const, diffHash: 'diff-1', findings: ['brand new nit'] }) };
      const run = runWith({ git: git(), verifier: verifier('pass'), reviewer });
      run.c.shipReviewRounds = [1, 2].map((round) => ({ repo: '', round, verdict: { reviewerModel: 'reviewer-model', verdict: 'changes_requested' as const, diffHash: 'diff-0', findings: ['old finding'] } }));
      const gate = await shipGatePreflight(run, 'git_push', PUSH);
      expect('refusal' in gate).toBe(false);
      expect(run.c.shipReviews).toHaveLength(1);
      expect(run.c.shipReviews[0]).toMatchObject({ capped: true, diffHash: 'diff-1' });
    });

    it('regression: a gated base-branch push remembers the shipped diff only when the push SUCCEEDS', async () => {
      const reviewer = approving();
      const ok = runWith({ git: git(), verifier: verifier('pass'), reviewer });
      await shipGatePreflight(ok, 'git_push', PUSH);
      await shipGateAdvisory(ok, 'git_push', PUSH, { ok: true });
      expect(ok.c.shippedDiffHashes).toEqual(['diff-1']);
      const failed = runWith({ git: git(), verifier: verifier('pass'), reviewer: approving() });
      await shipGatePreflight(failed, 'git_push', PUSH);
      await shipGateAdvisory(failed, 'git_push', PUSH, { ok: false, error: 'rejected' });
      expect(failed.c.shippedDiffHashes ?? []).toEqual([]);
    });
  });

  it('regression: a pull request is diffed against its base, and an empty outgoing set is REFUSED as not verified (never a pass), never reviewed', async () => {
    const asked: unknown[] = [];
    const reviewer = approving();
    const port: GitPort = { outgoing: async (_repo, opts) => (asked.push(opts), { files: [], diffHash: 'e', baseBranch: false, diff: '', unavailable: 'no outgoing commits against origin/main' }) };
    const gate = await shipGatePreflight(runWith({ git: port, verifier: verifier('pass'), reviewer }), 'open_pull_request', { title: 't', body: 'b', base: 'develop' });
    expect(asked).toEqual([{ pullRequest: { base: 'develop' } }]);
    expect('refusal' in gate && gate.refusal.error).toMatch(/^open_pull_request refused: not verified — no outgoing commits against origin\/main/);
    expect(reviewer.review).not.toHaveBeenCalled();
  });

  it('regression: a base-branch push whose outgoing change cannot be computed is refused, not passed', async () => {
    const gate = await shipGatePreflight(runWith({ git: git({ files: [], diff: '', unavailable: 'the branch has no upstream' }), verifier: verifier('pass') }), 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.error).toMatch(/not verified — the branch has no upstream/);
  });

  it('regression: an EMPTY but COMPUTABLE base-branch outgoing set (work already landed) passes — never the stale "no outgoing change to check" refusal (#6632)', async () => {
    // Empty + no `unavailable` reason means the port computed a real, up-to-date base branch:
    // the run's commits already reached origin. There is nothing left to verify or review,
    // so refusing would dead-end a change that already shipped (or a retry after a push).
    const gate = await shipGatePreflight(runWith({ git: git({ files: [], diff: '' }), verifier: verifier('pass') }), 'git_push', PUSH);
    // Passes (no refusal), but says nothing was checked rather than "checks passed" (see the "nothing to check or push" test above).
    expect('refusal' in gate).toBe(false);
    expect('evidence' in gate && gate.evidence).toMatch(/nothing to check or push/);
  });

  const upToDate = (over: { ref?: string; uncommitted?: string[] } = {}) =>
    ({ head: 'abc1234def5678', upstream: 'origin/main', ref: 'HEAD', uncommitted: [] as string[], ...over });

  it('regression: a push of a HEAD already on its upstream is NOT refused — the evidence line names the no-op and the sha', async () => {
    const reviewer = approving();
    const landed = git({ files: [], diff: '', unavailable: 'no outgoing commits against @{u}', upToDate: upToDate() });
    const gate = await shipGatePreflight(runWith({ git: landed, verifier: verifier('fail'), reviewer }), 'git_push', PUSH);
    expect('refusal' in gate).toBe(false);
    expect('evidence' in gate && gate.evidence).toMatch(/HEAD abc1234 is already on origin\/main, so the push is a no-op\. The change has shipped/);
    expect(reviewer.review).not.toHaveBeenCalled();
  });

  it('an up-to-date HEAD with this run\'s touched files still uncommitted REFUSES — nothing was committed to push', async () => {
    const landed = git({ files: [], diff: '', unavailable: 'no outgoing commits against @{u}', upToDate: upToDate({ uncommitted: [FILE, '/repo/other.txt'] }) });
    const run = { req: { git: landed, verifier: verifier('pass') }, evidence: createEvidenceLedger(), c: cell({ touchedFiles: ['src/a.ts'] }) } as unknown as BrainRunContext;
    const gate = await shipGatePreflight(run, 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.error).toMatch(/nothing committed to push — 1 touched file is uncommitted \(\/repo\/src\/a\.ts\)/);
    // Someone else's dirt does not block, but the note no longer claims "shipped".
    const theirs = git({ files: [], diff: '', unavailable: 'x', upToDate: upToDate({ uncommitted: ['/repo/other.txt'] }) });
    const passed = await shipGatePreflight({ ...run, req: { git: theirs, verifier: verifier('pass') } } as unknown as BrainRunContext, 'git_push', PUSH);
    expect('evidence' in passed && passed.evidence).toMatch(/no-op \(the working tree has 1 uncommitted change this run did not make\)/);
    expect('evidence' in passed && passed.evidence).not.toMatch(/shipped/);
  });

  it('regression: open_pull_request {branch} computes the outgoing change for THAT branch — HEAD level with origin is never taken as up to date', async () => {
    const asked: unknown[] = [];
    const reviewer = approving();
    // The checkout (HEAD) is level with origin; feat/x has a real, failing change.
    const port: GitPort = {
      outgoing: async (_repo, opts) => {
        asked.push(opts);
        return opts?.ref === 'feat/x'
          ? { files: [{ absPath: FILE, hash: 'h1', isNew: false, deleted: false }], diffHash: 'diff-1', baseBranch: false, diff: 'DIFF TEXT' }
          : { files: [], diffHash: 'e', baseBranch: false, diff: '', unavailable: 'no outgoing commits', upToDate: upToDate() };
      },
    };
    const gate = await shipGatePreflight(runWith({ git: port, verifier: verifier('fail'), reviewer }), 'open_pull_request', { title: 't', body: 'b', branch: 'feat/x' });
    expect(asked).toEqual([{ pullRequest: {}, ref: 'feat/x' }]);
    expect('refusal' in gate && gate.refusal.error).not.toMatch(/already/);
    expect('refusal' in gate).toBe(true);
    expect(reviewer.review).not.toHaveBeenCalled();
  });

  it('an upToDate computed for a different ref is never the pass', async () => {
    const port = git({ files: [], diff: '', unavailable: 'no outgoing commits against origin/main', upToDate: upToDate({ ref: 'HEAD' }) });
    const gate = await shipGatePreflight(runWith({ git: port, verifier: verifier('pass') }), 'git_push', { allowBaseBranch: true, branch: 'main' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/not verified — no outgoing commits/);
  });

  it('open_pull_request whose branch is already in the base REFUSES: nothing to open a PR for', async () => {
    const port = git({ files: [], diff: '', baseBranch: false, unavailable: 'no outgoing commits against origin/main', upToDate: upToDate({ ref: 'feat/x' }) });
    const gate = await shipGatePreflight(runWith({ git: port, verifier: verifier('pass') }), 'open_pull_request', { title: 't', body: 'b', branch: 'feat/x' });
    expect('refusal' in gate && gate.refusal.error).toMatch(/HEAD abc1234 is already in origin\/main; there is nothing to open a PR for/);
  });

  it('regression: git_push {branch:"main", allowBaseBranch} from a feature checkout is GATED — baseBranch comes from the target ref', async () => {
    const asked: unknown[] = [];
    // The port answers for the ref it is asked about: main is the base branch, the checkout is not.
    const port: GitPort = {
      outgoing: async (_repo, opts) => (asked.push(opts), { files: [{ absPath: FILE, hash: 'h1', isNew: false, deleted: false }], diffHash: 'diff-1', baseBranch: opts?.ref === 'main', diff: 'DIFF TEXT' }),
    };
    const gate = await shipGatePreflight(runWith({ git: port, verifier: verifier('fail') }), 'git_push', { allowBaseBranch: true, branch: 'main' });
    expect(asked).toEqual([{ ref: 'main' }]);
    expect('refusal' in gate).toBe(true);
  });

  it('regression: "unavailable" without upToDate (no upstream / git error) still refuses the push', async () => {
    const gate = await shipGatePreflight(runWith({ git: git({ files: [], diff: '', unavailable: 'no outgoing commits against @{u}' }), verifier: verifier('pass') }), 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.error).toMatch(/^git_push refused: not verified — no outgoing commits/);
  });

  it('ticket done on the base branch is clear when the port reports HEAD up to date (the shared predicate)', async () => {
    const run = { req: { git: git({ files: [], diff: '', baseBranch: true, upToDate: upToDate() }), verifier: verifier('fail') }, evidence: createEvidenceLedger(), c: cell({ codeChanged: true, touchedFiles: [FILE] }) } as unknown as BrainRunContext;
    expect(await shipGatePreflight(run, 'builtin_tasks_update', { id: 1, status: 'done' })).toEqual({});
  });

  it('regression: ticket done is refused BEFORE it runs, only for this run\'s own failing outgoing files', async () => {
    const DONE = { id: 1, status: 'done' };
    const files = [{ absPath: FILE, hash: 'h1', isNew: false, deleted: false }];
    const runFor = (c: Record<string, unknown>) =>
      ({ req: { git: git({ files }), verifier: verifier('fail') }, evidence: createEvidenceLedger(), c: cell(c) }) as unknown as BrainRunContext;
    const refused = await shipGatePreflight(runFor({ codeChanged: true, touchedFiles: ['src/a.ts'] }), 'builtin_tasks_update', DONE);
    expect('refusal' in refused && refused.refusal.error).toMatch(/^CANNOT MARK DONE/);
    // A run that wrote no code, or wrote other files, is never blocked by someone else's commit.
    expect(await shipGatePreflight(runFor({ codeChanged: false, touchedFiles: [] }), 'builtin_tasks_update', DONE)).toEqual({});
    expect(await shipGatePreflight(runFor({ codeChanged: true, touchedFiles: ['src/other.ts'] }), 'builtin_tasks_update', DONE)).toEqual({});
  });

  it('regression: the completion check passes the verifier a short budget', async () => {
    const budgets: unknown[] = [];
    const v: VerifierPort = { diagnostics: async () => null, full: async (paths, opts) => (budgets.push(opts), new Map(paths.map((p) => [p, []]))) };
    const run = { req: { git: git(), verifier: v }, evidence: createEvidenceLedger(), c: cell({ codeChanged: true, touchedFiles: [FILE] }) } as unknown as BrainRunContext;
    await shipGatePreflight(run, 'builtin_tasks_update', { id: 1, status: 'done' });
    expect((budgets[0] as { budgetMs: number }).budgetMs).toBeLessThanOrEqual(20_000);
  });

  describe('regression: ticket done FAILS CLOSED (was: any git / verifier error, timeout or unavailability let it through)', () => {
    const DONE = { id: 1, status: 'done' };
    const doneRun = (req: Partial<BrainRunContext['req']>) =>
      ({ req, evidence: createEvidenceLedger(), c: cell({ codeChanged: true, touchedFiles: [FILE] }) }) as unknown as BrainRunContext;
    const traced = (run: BrainRunContext) => (run.c.trace as Array<{ label: string; args?: { outcome?: string } }>).filter((e) => e.label === 'tools.completion_gate');

    it('refuses and traces when the git port throws', async () => {
      const run = doneRun({ git: { outgoing: async () => { throw new Error('index.lock exists'); } }, verifier: verifier('pass') });
      const gate = await shipGatePreflight(run, 'builtin_tasks_update', DONE);
      expect('refusal' in gate && gate.refusal.error).toMatch(/^CANNOT MARK DONE.*index\.lock exists/);
      expect(traced(run).map((e) => e.args?.outcome)).toEqual(['error']);
    });

    it('refuses when the verifier throws', async () => {
      const broken: VerifierPort = { diagnostics: async () => null, full: async () => { throw new Error('tsc crashed'); } };
      const gate = await shipGatePreflight(doneRun({ git: git(), verifier: broken }), 'builtin_tasks_update', DONE);
      expect('refusal' in gate && gate.refusal.error).toMatch(/tsc crashed/);
    });

    it('refuses when the outgoing change cannot be computed off the base branch', async () => {
      const run = doneRun({ git: git({ files: [], baseBranch: false, unavailable: 'the branch has no upstream' }), verifier: verifier('pass') });
      const gate = await shipGatePreflight(run, 'builtin_tasks_update', DONE);
      expect('refusal' in gate && gate.refusal.error).toMatch(/the branch has no upstream/);
      expect(traced(run).map((e) => e.args?.outcome)).toEqual(['unavailable']);
    });

    it('allows (traced) when the base branch has nothing outgoing — the work already landed', async () => {
      const run = doneRun({ git: git({ files: [], baseBranch: true, unavailable: 'no outgoing commits against @{u}' }), verifier: verifier('pass') });
      expect(await shipGatePreflight(run, 'builtin_tasks_update', DONE)).toEqual({});
      expect(traced(run).map((e) => e.args?.outcome)).toEqual(['clear']);
    });

    it('allows a DOC-ONLY run whose outgoing change cannot be computed (#6630) — no check could ever fail it', async () => {
      // touchedFiles are all .md: the evidence policy maps no required check to them, so the
      // gate has nothing to verify — refusing "the branch has no upstream" was a false negative.
      const run = doneRun({ git: git({ files: [], baseBranch: false, unavailable: 'the branch has no upstream' }), verifier: verifier('fail') });
      (run.c as { touchedFiles: string[] }).touchedFiles = ['docs/notes.md', 'clients/vscode/changelog.md'];
      expect(await shipGatePreflight(run, 'builtin_tasks_update', DONE)).toEqual({});
      // …but a run that also touched a source file is still gated and refused.
      (run.c as { touchedFiles: string[] }).touchedFiles = ['docs/notes.md', FILE];
      const gate = await shipGatePreflight(run, 'builtin_tasks_update', DONE);
      expect('refusal' in gate && gate.refusal.error).toMatch(/the branch has no upstream/);
      expect(traced(run).map((e) => e.args?.outcome)).toEqual(['unavailable']);
    });

    it('refuses when the check runs past its budget', async () => {
      vi.useFakeTimers();
      try {
        const hanging: GitPort = { outgoing: () => new Promise(() => undefined) };
        const run = doneRun({ git: hanging, verifier: verifier('pass') });
        const pending = shipGatePreflight(run, 'builtin_tasks_update', DONE);
        await vi.advanceTimersByTimeAsync(COMPLETION_GATE_BUDGET_MS + 1);
        const gate = await pending;
        expect('refusal' in gate && gate.refusal.error).toMatch(/did not finish within 20s/);
        expect(traced(run).map((e) => e.args?.outcome)).toEqual(['timeout']);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('refuses (never throws) when the git port fails on a gated call', async () => {
    const broken: GitPort = { outgoing: async () => { throw new Error('not a git repository'); } };
    const gate = await shipGatePreflight(runWith({ git: broken }), 'git_push', PUSH);
    expect('refusal' in gate && gate.refusal.error).toMatch(/not a git repository/);
  });
});
