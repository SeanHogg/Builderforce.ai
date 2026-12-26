/**
 * The unification check (spec §6): fingerprints of the SAME prompt on different surfaces are compared, and anything that
 * differs is a finding unless `surfaceProfile.json` allows it (a surface's own steps and helpers). The reference for each field is what most surfaces did (ties
 * go to the surface listed first), so one surface that skips a step, runs its own copy or falls back is the one named.
 * Every finding names where the surface diverges: the step's or helper's registered owner. Pure.
 */

import { stableStringify } from "@builderforce/agent-tools";
import type { BenchRun, Fingerprint, ToolRecording } from "./contract.js";
import { orderedSpans, ownerStoreKeepsNothing } from "./fingerprint.js";
import { stepBoundaries } from "./stepBoundaries.js";

/**
 * `surfaceProfile.json`: each surface's OWN steps (`stage` or `stage:operation`), the helpers it may report differently, the
 * name it gives each canonical tool when that differs (`toolNames`: canonical → surface name), the tool vocabulary its cassette
 * turns are keyed by (`vocabulary`, default `canonical`), where its tool calls are recorded (`recording`, default `events`),
 * whether its owner run's store is durable (`durable`, no default: undeclared is not judged, and the shipped profile's test
 * requires every surface to declare it; it also says how the surface crosses its steps, {@link stepBoundaryFindings}), and the file
 * owning each own step.
 */
export interface SurfaceProfile {
  surfaces: Record<string, { ownOperations: string[]; allowedHelpers: string[]; toolNames?: Record<string, string>; vocabulary?: string; recording?: ToolRecording; durable?: boolean }>;
  owners: Record<string, string>;
  /** Vocabulary → the one surface that records that vocabulary's cassettes; the vocabulary's other surfaces replay them (`vocabulary.ts`). */
  reference?: Record<string, string>;
}

/** `stepOwners.json`: the shared pipeline's owners and the helpers every surface must report alike. */
export interface StepOwners {
  comparedHelpers: string[];
  owners: Record<string, string>;
}

/** Both data files, read as one rule set. */
export interface ConsistencyRules {
  surfaces: SurfaceProfile["surfaces"];
  /** Owners of surface-own steps (`surfaceProfile.json`). */
  surfaceOwners: Record<string, string>;
  comparedHelpers: string[];
  /** Owners of shared steps and helpers (`stepOwners.json`). */
  owners: Record<string, string>;
}

export function consistencyRules(profile: SurfaceProfile, stepOwners: StepOwners): ConsistencyRules {
  return { surfaces: profile.surfaces, surfaceOwners: profile.owners, comparedHelpers: stepOwners.comparedHelpers, owners: stepOwners.owners };
}

export interface ConsistencyFinding {
  surface: string;
  prompt: string;
  /** What differs: `path`, `helpers.<name>`, `toolSequence`, `modelTurns`, `accepted`, `toolNaming`, `durableSave`, `durableStore`, `stepBoundary`, `repeatPath`, `missing` or `recording`. */
  field: string;
  expected: string;
  actual: string;
  divergesAt: string;
  /** Human-readable context the report shows beside `actual` (which repeat left the path). Never part of the finding's id. */
  detail?: string;
}

/**
 * The finding fields whose `expected` / `actual` are run-varying by definition, so a finding's id leaves them out
 * (`knownFindings.ts` `findingId`). `repeatPath` names the first step where two repeats of one cell diverge, and that step is
 * itself the nondeterminism being reported (D5: an injectable `random`, Stop timing), so it moves run to run while the finding
 * stays the same one.
 */
export const VOLATILE_VALUE_FIELDS: ReadonlySet<string> = new Set(["repeatPath"]);

/** The same registered operation is used at every depth. */
const operationKey = (step: string): string => step.replace(/^child:\d+\//, "");

/** The path with the surface's own (allowed) operations removed, consecutive repeats collapsed again. */
export function comparablePath(fp: Fingerprint, profile: ConsistencyRules): string[] {
  const own = new Set(profile.surfaces[fp.surface]?.ownOperations ?? []);
  const out: string[] = [];
  for (const step of fp.path) if (!own.has(operationKey(step)) && out[out.length - 1] !== step) out.push(step);
  return out;
}

/** The value most entries share; ties go to the earliest. */
export function majority(values: readonly string[]): string | undefined {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | undefined;
  for (const v of values) if (best === undefined || counts.get(v)! > counts.get(best)!) best = v;
  return best;
}

/** The owner of a step or field: a surface-own step's owner, else the shared owner of `stage:operation`, then of its `stage`. */
export function ownerOf(key: string, profile: ConsistencyRules): string {
  key = operationKey(key);
  const stage = key.split(":")[0]!;
  return profile.surfaceOwners[key] ?? profile.owners[key] ?? profile.owners[stage] ?? "unregistered owner";
}

/** The first step where `actual` leaves `expected`, as (expected step, actual step). */
function firstDivergence(expected: readonly string[], actual: readonly string[]): { expected: string; actual: string } | undefined {
  for (let i = 0; i < Math.max(expected.length, actual.length); i += 1) {
    if (expected[i] !== actual[i]) return { expected: expected[i] ?? "(end)", actual: actual[i] ?? "(end)" };
  }
  return undefined;
}

/**
 * How one field's values (one per surface, in surface order) are judged: for each surface, the `expected` / `actual` it is
 * named with, or `undefined` when it agrees.
 */
export type FieldComparator = (values: readonly unknown[]) => ({ expected: string; actual: string } | undefined)[];

/** The default: the whole value, against the value most surfaces reported. */
export const wholeValueComparator: FieldComparator = (values) => {
  const keys = values.map((v) => stableStringify(v));
  const reference = majority(keys);
  return keys.map((key) => key === reference ? undefined : { expected: reference ?? "", actual: key });
};

/**
 * A per-key map (`samplingByRole`: role → temperature) judged key by key, over the keys a surface itself reported: each key's
 * reference is the value most surfaces that reported that key gave. A key only some surfaces report is not a divergence here
 * (which roles a surface ran is `modelTurns`' finding); a key reported with a different value is. A finding names the surface's
 * own keys: the reference for each, and what the surface reported. A surface that reports no map (or an empty one) while
 * another surface reports one is a finding against every key's reference.
 */
export const sharedKeysComparator: FieldComparator = (values) => {
  const maps = values.map((v) => (v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {}));
  const referenceOf = new Map<string, unknown>();
  for (const key of new Set(maps.flatMap((m) => Object.keys(m)))) {
    const reported = maps.filter((m) => key in m).map((m) => m[key]);
    const reference = majority(reported.map((v) => stableStringify(v)));
    referenceOf.set(key, reported.find((v) => stableStringify(v) === reference));
  }
  const anyReported = referenceOf.size > 0;
  return maps.map((m, i) => {
    const keys = Object.keys(m);
    // A surface that reports no map while others do is a divergence (D4: every transport sends sampling).
    if (keys.length === 0) {
      return anyReported ? { expected: stableStringify(Object.fromEntries(referenceOf)), actual: stableStringify(values[i]) } : undefined;
    }
    if (keys.every((key) => stableStringify(m[key]) === stableStringify(referenceOf.get(key)))) return undefined;
    return { expected: stableStringify(Object.fromEntries(keys.map((key) => [key, referenceOf.get(key)]))), actual: stableStringify(m) };
  });
};

/** Helpers judged other than by whole value (data, not inline cases); every other compared helper uses {@link wholeValueComparator}. */
export const HELPER_COMPARATORS: Readonly<Record<string, FieldComparator>> = {
  samplingByRole: sharedKeysComparator,
};

function compareField(
  fingerprints: readonly Fingerprint[], field: string, valueOf: (fp: Fingerprint) => unknown, owner: string,
  skip: (fp: Fingerprint) => boolean = () => false, comparator: FieldComparator = wholeValueComparator,
): ConsistencyFinding[] {
  const considered = fingerprints.filter((fp) => !skip(fp));
  const verdicts = comparator(considered.map(valueOf));
  return considered.flatMap((fp, i) => {
    const verdict = verdicts[i];
    return verdict ? [{ surface: fp.surface, prompt: fp.promptId, field, expected: verdict.expected, actual: verdict.actual, divergesAt: owner }] : [];
  });
}

/** The surface's renamed tools: `[canonical, its own name]` for every non-identity `toolNames` entry. */
export function renamedTools(surface: string, profile: Pick<ConsistencyRules, "surfaces">): [string, string][] {
  return Object.entries(profile.surfaces[surface]?.toolNames ?? {}).filter(([canonical, own]) => canonical !== own);
}

/** A surface that calls a canonical tool by another name: a real divergence (one catalog, D2), named once per tool per prompt it used. */
export function toolNamingFindings(fp: Fingerprint, profile: ConsistencyRules): ConsistencyFinding[] {
  return renamedTools(fp.surface, profile).filter(([canonical]) => fp.toolSequence.some((name) => name === canonical || name.endsWith(`/${canonical}`))).map(([canonical, own]) => ({
    surface: fp.surface, prompt: fp.promptId, field: "toolNaming", expected: canonical, actual: own, divergesAt: ownerOf("toolNaming", profile),
  }));
}

/**
 * The repeats of ONE (prompt, surface) must take one path (D5): the first repeat whose path leaves repeat 0's is named, at the
 * step where it leaves. At most one finding per cell.
 */
export function repeatPathFindings(repeats: readonly Fingerprint[], profile: ConsistencyRules): ConsistencyFinding[] {
  const [first, ...rest] = repeats;
  if (!first) return [];
  for (const [i, fp] of rest.entries()) {
    const route = firstDivergence(first.routes ?? [], fp.routes ?? []);
    if (route) return [{ surface: fp.surface, prompt: fp.promptId, field: "repeatRoute", expected: route.expected, actual: route.actual, divergesAt: ownerOf("routingSource", profile), detail: `repeat ${i + 1}` }];
    const at = firstDivergence(first.path, fp.path);
    if (!at) continue;
    const step = at.expected !== "(end)" ? at.expected : at.actual;
    return [{ surface: fp.surface, prompt: fp.promptId, field: "repeatPath", expected: at.expected, actual: at.actual, divergesAt: ownerOf(step, profile), detail: `repeat ${i + 1}` }];
  }
  return [];
}

/**
 * A durable store's non-terminal settle with no completed checkpoint save (`Fingerprint.missingDurableSaves`): the compared path
 * leaves tick saves out, so a durable host that lost them is named here, once per (prompt, surface) fingerprint, against the save's
 * owner. A store that says it is NOT durable is judged by {@link durableStoreFindings}.
 */
export function durableSaveFindings(fp: Fingerprint, profile: ConsistencyRules): ConsistencyFinding[] {
  if (!fp.missingDurableSaves) return [];
  return [{
    surface: fp.surface, prompt: fp.promptId, field: "durableSave", expected: "a store_save at every settle of a durable store",
    actual: `${fp.missingDurableSaves} non-terminal settle(s) without one`, divergesAt: ownerOf("settle:store_save", profile),
  }];
}

/** A selected surface the prompt runs on that produced no fingerprint for it: the cell is missing, never silently skipped. */
export function missingSurfaceFindings(fingerprints: readonly Fingerprint[], expected: Readonly<Record<string, readonly string[]>>): ConsistencyFinding[] {
  const present = new Set(fingerprints.map((fp) => `${fp.promptId}\u0000${fp.surface}`));
  return Object.entries(expected).flatMap(([prompt, surfaces]) => surfaces.filter((surface) => !present.has(`${prompt}\u0000${surface}`)).map((surface) => ({
    surface, prompt, field: "missing", expected: "a run", actual: "no record", divergesAt: `the ${surface} bench suite (src/benchTargets.json)`,
  })));
}

/** One finding per run, kept once per (prompt, surface, actual value) across a cell's repeats, in the order first seen. */
function oncePerCell(runs: readonly BenchRun[], findingOf: (run: BenchRun) => ConsistencyFinding | undefined): ConsistencyFinding[] {
  const findings = new Map<string, ConsistencyFinding>();
  for (const run of runs) {
    const finding = findingOf(run);
    if (!finding) continue;
    const key = `${finding.prompt}\u0000${finding.surface}\u0000${finding.actual}`;
    if (!findings.has(key)) findings.set(key, finding);
  }
  return [...findings.values()];
}

/** The recording point a surface declares when its profile names none: the run's own event stream. */
const DEFAULT_RECORDING: ToolRecording = "events";

/**
 * A run whose tool calls were recorded somewhere other than its surface declares (`surfaceProfile.json` `recording`): its tool
 * sequence was not read where the profile says, so it is named once per (prompt, surface, point). A run that carries no
 * `recording` is not checked.
 */
export function recordingFindings(runs: readonly BenchRun[], profile: Pick<ConsistencyRules, "surfaces">): ConsistencyFinding[] {
  return oncePerCell(runs, (run) => {
    const declared = profile.surfaces[run.surface]?.recording ?? DEFAULT_RECORDING;
    if (run.recording === undefined || run.recording === declared) return undefined;
    return {
      surface: run.surface, prompt: run.promptId, field: "recording", expected: declared, actual: run.recording,
      divergesAt: `src/surfaceProfile.json ${run.surface}.recording, or the ${run.surface} bench driver`,
    };
  });
}

/**
 * A run of a surface declared durable (`surfaceProfile.json` `durable`) whose own store says it keeps nothing: the kernel then
 * skips its tick saves, so a resume would break. Named once per (prompt, surface), whichever repeat showed it, against
 * the declaration or the host's store: the kernel only does what the store says. Sub-agents' stores are not judged, nor is a run whose settles carry no durability. One direction only: a
 * surface declared `false` whose store says it is durable is not reported (it saves more than it declares and loses nothing).
 */
export function durableStoreFindings(runs: readonly BenchRun[], profile: Pick<ConsistencyRules, "surfaces">): ConsistencyFinding[] {
  return oncePerCell(runs, (run) => {
    if (profile.surfaces[run.surface]?.durable !== true || !ownerStoreKeepsNothing(run.workflow)) return undefined;
    return {
      surface: run.surface, prompt: run.promptId, field: "durableStore", expected: "a durable store, as src/surfaceProfile.json declares",
      actual: "a store that keeps nothing (`durable: false`)",
      divergesAt: `src/surfaceProfile.json ${run.surface}.durable, or the ${run.surface} host's RunStore`,
    };
  });
}

/**
 * A run that crossed its steps the wrong way for its store. A surface declared durable must settle at every step boundary, or a resume
 * restarts further back, and settle once per step, not again with no model request in between; one declared not durable must stay in one
 * kernel loop, since a settle there saves nothing. The compared path
 * leaves the durable crossing out (`stepCheckpointSpans`), so this is where either mistake shows. The owner run is held to the
 * surface's declaration, and a sub-agent to what its own store says. A run with neither is not judged.
 */
export function stepBoundaryFindings(runs: readonly BenchRun[], profile: ConsistencyRules): ConsistencyFinding[] {
  return oncePerCell(runs, (run) => {
    for (const lane of stepBoundaries(orderedSpans(run.workflow), run.workflow)) {
      const durable = (lane.child ? undefined : profile.surfaces[run.surface]?.durable) ?? lane.durable;
      if (durable === undefined) continue;
      const wrong = durable ? lane.unsettled || lane.idle : lane.reopened;
      if (!wrong) continue;
      const who = lane.child ? "a sub-agent" : "the run";
      const did = !durable ? "settled and reopened the kernel between steps"
        : lane.unsettled ? "entered a step with no settle before it" : "settled and reopened the kernel with no model request in between";
      return {
        surface: run.surface, prompt: run.promptId, field: "stepBoundary",
        expected: durable ? "one settle at every step boundary (durable store)" : "one kernel loop across the steps (a store that keeps nothing)",
        actual: `${who} ${did}`,
        divergesAt: ownerOf("stepBoundary", profile), detail: `${wrong} boundary(ies)`,
      };
    }
    return undefined;
  });
}

/** Every divergence among one prompt's fingerprints (one per surface). */
export function compareFingerprints(fingerprints: readonly Fingerprint[], profile: ConsistencyRules): ConsistencyFinding[] {
  const findings: ConsistencyFinding[] = [];
  for (const fp of fingerprints) {
    if (!fp.accepted) findings.push({ surface: fp.surface, prompt: fp.promptId, field: "accepted", expected: "true", actual: "false", divergesAt: ownerOf("accepted", profile) });
    findings.push(...toolNamingFindings(fp, profile), ...durableSaveFindings(fp, profile));
  }
  if (fingerprints.length < 2) return findings;

  const paths = fingerprints.map((fp) => comparablePath(fp, profile));
  const reference = majority(paths.map((p) => JSON.stringify(p)));
  const expected = reference ? (JSON.parse(reference) as string[]) : [];
  fingerprints.forEach((fp, i) => {
    const at = firstDivergence(expected, paths[i]!);
    if (!at) return;
    const step = at.expected !== "(end)" ? at.expected : at.actual;
    findings.push({ surface: fp.surface, prompt: fp.promptId, field: "path", expected: at.expected, actual: at.actual, divergesAt: ownerOf(step, profile) });
  });

  for (const helper of profile.comparedHelpers) {
    findings.push(...compareField(
      fingerprints, `helpers.${helper}`, (fp) => (fp.helpers as Record<string, unknown>)[helper] ?? null, ownerOf(helper, profile),
      (fp) => profile.surfaces[fp.surface]?.allowedHelpers.includes(helper) ?? false,
      HELPER_COMPARATORS[helper],
    ));
  }
  findings.push(...compareField(fingerprints, "toolSequence", (fp) => fp.toolSequence, ownerOf("toolSequence", profile)));
  findings.push(...compareField(fingerprints, "modelTurns", (fp) => fp.modelTurns, ownerOf("modelTurns", profile)));
  return findings;
}

/** Group fingerprints by prompt and compare each group. */
export function consistencyFindings(fingerprints: readonly Fingerprint[], profile: ConsistencyRules): ConsistencyFinding[] {
  const byPrompt = new Map<string, Fingerprint[]>();
  for (const fp of fingerprints) byPrompt.set(fp.promptId, [...(byPrompt.get(fp.promptId) ?? []), fp]);
  return [...byPrompt.values()].flatMap((group) => compareFingerprints(group, profile));
}
