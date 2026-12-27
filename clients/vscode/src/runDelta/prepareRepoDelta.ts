/**
 * THE preparation of ONE repository's run delta (PRD 41 §6 steps 1-3): both sides' texts, the attributed change set as the
 * engine reads it, `head-switched`, the registry as of the BASELINE, the plan's paths, and the engine's inputs gathered as
 * plain data ({@link PreparedDelta}). Shared by run finalization (`finalizeRunDelta.ts`) and a session delta
 * (`sessionDelta.ts`): the callers differ only in where the baseline, the attributed files and the plan come from.
 *
 * The registry is the built-in one merged with the repository's `.builderforce/delta.json` AS OF THE BASELINE — its
 * pre-image when it was dirty then, else `git show <baseCommit>` — never the working tree after the run: a run must not be
 * able to weaken its own gate.
 */

import { DEFAULT_REGISTRIES, DELTA_CONFIG_PATH, withOverrides, type DeltaRegistries, type RunChangeSetInput } from "@builderforce/agent-tools/run-delta";
import { fingerprintHash, type ChangeSetRepoBaseline } from "../run/runChangeBaseline";
import type { RepoHostSources } from "./deltaHostSources";
import { headSwitched } from "./gitSide";
import type { PreparedDelta } from "./preparedPorts";
import { plannedPathsFor, type PathKinds } from "./plannedPaths";
import { prepareDelta } from "./runDeltaPorts";
import { SideTexts, type ChangeSetFileView } from "./sideTexts";

/** What of a repository's baseline the preparation reads. */
export type PreparedBaseline = Pick<ChangeSetRepoBaseline, "root" | "baseCommit" | "branch" | "files" | "preimageTooLarge" | "kind">;

/**
 * The repository's `.builderforce/delta.json` as it was at the BASELINE. Undefined when there was none (or its before side
 * cannot be read: the built-in registry applies).
 */
export async function beforeOverrides(base: Pick<ChangeSetRepoBaseline, "files" | "baseCommit" | "kind">, sources: RepoHostSources): Promise<unknown> {
  let text: string | undefined;
  if (DELTA_CONFIG_PATH in base.files) {
    const hash = fingerprintHash(base.files[DELTA_CONFIG_PATH]);
    if (!hash) return undefined; // it did not exist at baseline
    const bytes = sources.preimages ? (await sources.preimages.read([hash])).get(hash) : undefined;
    if (!bytes) throw new Error("unreadable:preimage-missing"); // it existed, but its before bytes are gone
    text = new TextDecoder("utf-8").decode(bytes);
  } else if (base.baseCommit && base.kind !== "folder" && sources.git) {
    const blobs = await sources.git.blobs(base.baseCommit, [DELTA_CONFIG_PATH]);
    if (blobs === undefined) throw new Error("unreadable:git-unavailable");
    const bytes = blobs.get(DELTA_CONFIG_PATH);
    text = bytes ? new TextDecoder("utf-8").decode(bytes) : undefined;
  }
  return text === undefined ? undefined : (JSON.parse(text) as unknown);
}

export async function registriesOf(
  base: Pick<ChangeSetRepoBaseline, "files" | "baseCommit" | "kind">, sources: RepoHostSources,
): Promise<{ registries: DeltaRegistries; dropped: string[]; raw?: unknown }> {
  let raw: unknown;
  try {
    raw = await beforeOverrides(base, sources);
  } catch (error) {
    const unreadable = error instanceof Error && error.message.startsWith("unreadable:");
    return { registries: DEFAULT_REGISTRIES, dropped: [unreadable ? error.message : "invalid:json"] };
  }
  // `raw` (the baseline's file) also carries the dynamic tier's policy (`benchmarks`, `dynamic`).
  return { ...withOverrides(DEFAULT_REGISTRIES, raw), raw };
}

export interface PrepareRepoDeltaArgs {
  root: string;
  base: PreparedBaseline;
  sources: RepoHostSources;
  /** The change set's files, ATTRIBUTED (the caller's rule: a run's write evidence, or a session's paths). */
  files: readonly ChangeSetFileView[];
  runId: string;
  mode: RunChangeSetInput["mode"];
  /** The run's plan texts (C8.3 planned paths, kept only when they resolve in this repository). Absent or empty: no plan. */
  plan?: { texts: readonly string[]; pathKinds?: PathKinds };
  pastScores(): Promise<number[]>;
  onError(error: unknown): void;
  /** An aborted measurement stops between the steps (it rejects with the signal's reason). */
  signal?: AbortSignal;
}

export interface RepoDeltaPreparation {
  prepared: PreparedDelta;
  /** Overrides of the baseline's `delta.json` that were dropped, as codes. */
  dropped: string[];
  /** The baseline's raw `delta.json` (the dynamic tier's policy rides in it). */
  overrides: unknown;
}

export async function prepareRepoDelta(args: PrepareRepoDeltaArgs): Promise<RepoDeltaPreparation> {
  const { root, base, sources, signal } = args;
  const texts = new SideTexts(base, sources.git, sources.preimages?.read);
  const files = await texts.inputs(args.files);
  signal?.throwIfAborted();
  const switched = sources.git && base.kind !== "folder" ? await headSwitched(sources.git, base) : false;
  const { registries, dropped, raw: overrides } = await registriesOf(base, sources);
  signal?.throwIfAborted();
  const plannedPaths = !args.plan || args.plan.texts.length === 0 ? undefined : await plannedPathsFor({
    texts: args.plan.texts, root, changed: files.filter((f) => f.afterHash !== undefined).map((f) => f.path),
    ...(args.plan.pathKinds ? { pathKinds: args.plan.pathKinds } : {}),
  });
  signal?.throwIfAborted();
  const prepared = await prepareDelta({
    root, texts, registries,
    input: {
      runId: args.runId, mode: args.mode, ...(base.baseCommit ? { baseCommit: base.baseCommit } : {}), ...(switched ? { headSwitched: true } : {}),
      ...(plannedPaths ? { plannedPaths } : {}), files,
    },
    ...(sources.knowledge ? { knowledge: sources.knowledge } : {}), ...(sources.git ? { git: sources.git } : {}),
    pastScores: args.pastScores,
    onError: args.onError,
  });
  return { prepared, dropped, overrides };
}
