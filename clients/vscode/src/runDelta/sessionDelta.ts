/**
 * "What did MY session make worse?" (PRD 41, the run delta engine over a SESSION): the delta of a repository's working tree
 * versus a baseline, projected to the findings the session introduced in the files it touched (`@builderforce/agent-tools/run-delta`
 * `sessionReport`). The baseline is a git ref (default HEAD) or a run's own captured baseline (dirty-at-start files compare
 * against their pre-image).
 *
 * ONE preparation path with run finalization (`prepareRepoDelta.ts`); the file rows come from `sessionWorkingTree.ts` (the
 * same fingerprints and `attributeRunChanges` finalization uses); the analyzers run through the L3 gate and as phase 2 of a run
 * does (`queuedAnalyze.ts`, `sessionMeasure.ts`). A session delta is never stored, posted or held on: it is a read.
 *
 * Paths in the report are relative to the REPOSITORY root (`report.repoRoot`), which can be above the `root` asked for.
 */

import { resolve } from "node:path";
import { sessionReport, type ConsolidationIntent, type SessionDeltaReport } from "@builderforce/agent-tools/run-delta";
import { hostLog } from "../host/hostLog";
import { gitLine, type ChangeSetRepoBaseline } from "../run/runChangeBaseline";
import { computeInWorker } from "./deltaWorkerHost";
import type { RepoHostSources } from "./deltaHostSources";
import { repoGit } from "./gitSide";
import { prepareRepoDelta, type PreparedBaseline } from "./prepareRepoDelta";
import { withDuplicates } from "./analyzers/duplicatesPort";
import { queuedAnalyze } from "./queuedAnalyze";
import { measureSession, type SessionMeasureDeps } from "./sessionMeasure";
import { sessionScope } from "./sessionPaths";
import type { PreimageReader } from "./sideTexts";
import { rowsAgainstBaseline, rowsAgainstCommit } from "./sessionWorkingTree";

export interface SessionDeltaOptions {
  /** Git ref to compare against (default "HEAD"). Ignored when `baseline` is given. */
  base?: string;
  /**
   * Root-relative or absolute paths the session touched: only these count as the session's (others changed since base are
   * `outside-run`); the report keeps findings touching them. Absent: every changed file under `root` counts (the whole
   * repository when `root` is its top level).
   */
  paths?: readonly string[];
  /** A run's own captured baseline (with its pre-images), instead of a git ref: dirty-at-start files compare against their pre-image. */
  baseline?: { repo: ChangeSetRepoBaseline; preimages?: PreimageReader; runId: string };
  /** Run the L3 analyzers (import-graph, jscpd, knip, typescript, ...) too. Default true. */
  analyzers?: boolean;
  signal?: AbortSignal;
  /** What the run's task is (`consolidationIntent`): a consolidation measures the packages it names too, and its named groups are reported. */
  intent?: ConsolidationIntent;
  /** Default SESSION_DELTA_BUDGET_MS = 120_000; past it, analyzers still running are reported not measured and the static tier stands. */
  budgetMs?: number;
  /**
   * What the repository offers the delta (knowledge facts, pre-images). The editor passes `editorDeltaSources(...)`
   * (`editorSessionDelta.ts`); absent, only git is offered (the facts of each side are then built without the knowledge store).
   */
  sources?: (root: string) => Promise<RepoHostSources>;
}

const reportError = (what: string) => (error: unknown): void => {
  hostLog(`[session-delta] ${what}: ${error instanceof Error ? error.message : String(error)}`);
};

/** A base that git could read as an option, or as anything but a revision, is refused before it reaches git. */
export function checkedBase(base: string): string {
  if (!base || base.startsWith("-") || /[\0\r\n]/.test(base)) throw new Error("session delta: base must be a git revision");
  return base;
}

/** The repository's root and, per baseline kind, what the delta compares against. */
export async function resolveBaseline(
  root: string, opts: Pick<SessionDeltaOptions, "base" | "baseline">,
): Promise<{ repoRoot: string; base: PreparedBaseline; runId: string }> {
  const top = await gitLine(root, ["rev-parse", "--show-toplevel"]);
  if (!top) throw new Error("session delta: not inside a git repository");
  const repoRoot = resolve(top);
  if (opts.baseline) {
    const { repo, runId } = opts.baseline;
    return { repoRoot, base: { ...repo, root: repoRoot }, runId };
  }
  const commit = await gitLine(repoRoot, ["rev-parse", "--verify", `${checkedBase(opts.base ?? "HEAD")}^{commit}`]);
  if (!commit) throw new Error(`session delta: cannot resolve base ${opts.base ?? "HEAD"}`);
  return { repoRoot, base: { root: repoRoot, baseCommit: commit, files: {} }, runId: `session:${commit.slice(0, 8)}:${Date.now()}` };
}

async function analyzerPort(opts: SessionDeltaOptions): Promise<SessionMeasureDeps["analyze"]> {
  if (opts.analyzers === false) return undefined;
  // Lazy, like `editorRunDelta`: the delta host's module graph loads on the first session delta, not at registration.
  // The duplicates measurement runs BESIDE the queued tools, never behind the L3 gate or a slow tool's budget (`duplicatesPort.ts`).
  return withDuplicates(queuedAnalyze((await import("./runDeltaHost")).deltaToolsL3, opts.intent), reportError("analyzers"), opts.intent);
}

export async function computeSessionDelta(root: string, opts: SessionDeltaOptions = {}): Promise<SessionDeltaReport> {
  const { signal } = opts;
  const onError = reportError("delta");
  signal?.throwIfAborted();
  const { repoRoot, base, runId } = await resolveBaseline(root, opts);
  signal?.throwIfAborted();
  const scope = await sessionScope(root, repoRoot, opts.paths);
  const files = opts.baseline
    ? await rowsAgainstBaseline(repoRoot, base, scope, signal)
    : await rowsAgainstCommit(repoRoot, base.baseCommit!, scope, signal);
  const offered: Partial<RepoHostSources> = (await opts.sources?.(repoRoot).catch((error: unknown): Partial<RepoHostSources> => (reportError("sources")(error), {}))) ?? {};
  const sources: RepoHostSources = {
    ...offered,
    git: offered.git ?? repoGit(repoRoot),
    ...(opts.baseline?.preimages ? { preimages: { read: opts.baseline.preimages } } : {}),
  };
  signal?.throwIfAborted();
  const { prepared } = await prepareRepoDelta({
    root: repoRoot, base, sources, files, runId,
    // Never stored or posted: the mode only makes `blockingCodes` report what WOULD hold an autonomous run.
    mode: "autonomous",
    pastScores: async () => [], onError, ...(signal ? { signal } : {}),
  });
  const analyze = await analyzerPort(opts).catch((error: unknown) => (onError(error), undefined));
  const delta = await measureSession(repoRoot, prepared, { compute: computeInWorker, ...(analyze ? { analyze } : {}), onError }, {
    ...(signal ? { signal } : {}), ...(opts.budgetMs !== undefined ? { budgetMs: opts.budgetMs } : {}),
  });
  return sessionReport(delta, {
    repoRoot, ...(scope.paths ? { paths: scope.paths } : {}), ...(base.baseCommit ? { baseCommit: base.baseCommit } : {}),
    ...(opts.intent ? { named: opts.intent.named } : {}),
  });
}
