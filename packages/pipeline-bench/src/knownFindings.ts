/**
 * The findings ratchet (spec §9): `baseline.json` `knownFindings` lists the consistency findings the Phase 0 baseline already
 * has, each tied to the divergence (`D1`–`D7`) or performance step (`P1`–`P3`) that will close it. The gate fails only on a
 * finding that is NOT known; a known finding that no longer appears is reported as closed, and leaves the baseline only through
 * `--update-baseline`. Pure.
 */

import { VOLATILE_VALUE_FIELDS, type ConsistencyFinding } from "./consistency.js";

const DIVERGENCE_IDS = ["D1", "D2", "D3", "D4", "D5", "D6", "D7", "P1", "P2", "P3"] as const;
export type DivergenceId = (typeof DIVERGENCE_IDS)[number];

export interface KnownFinding {
  /** {@link findingId} of the finding. */
  id: string;
  /** The step that closes it; `""` until the coordinator triages it (written only with `--triage`). */
  divergence: DivergenceId | "";
  note: string;
}

/**
 * A finding's stable id: every field that names it, so a changed value is a new finding, not a known one. `detail` (which
 * repeat left the path) is report text only: it varies run to run, and a known finding must stay known. A field whose values
 * are run-varying by definition (`VOLATILE_VALUE_FIELDS`, e.g. `repeatPath`) is named without them.
 */
export function findingId(f: ConsistencyFinding): string {
  const values = VOLATILE_VALUE_FIELDS.has(f.field) ? [] : [f.expected, f.actual];
  return [f.prompt, f.surface, f.field, ...values].join(" | ");
}

export interface FindingRatchet {
  /** In the baseline: reported, not failing. */
  known: ConsistencyFinding[];
  /** Not in the baseline: these fail the gate. */
  unknown: ConsistencyFinding[];
  /** In the baseline but gone from this run: closed (drop them with `--update-baseline`). */
  closed: KnownFinding[];
}

export function ratchetFindings(findings: readonly ConsistencyFinding[], knownFindings: readonly KnownFinding[] = []): FindingRatchet {
  const knownIds = new Set(knownFindings.map((k) => k.id));
  const seen = new Set(findings.map(findingId));
  return {
    known: findings.filter((f) => knownIds.has(findingId(f))),
    unknown: findings.filter((f) => !knownIds.has(findingId(f))),
    closed: knownFindings.filter((k) => !seen.has(k.id)),
  };
}

/**
 * The `knownFindings` `--update-baseline` writes: this run's findings, each keeping the divergence and note it was triaged
 * with; closed ones drop out. A finding with no divergence id is refused unless `triage` (it is then written with `""`, for the
 * coordinator to fill).
 */
export function updatedKnownFindings(findings: readonly ConsistencyFinding[], prior: readonly KnownFinding[] = [], triage = false): KnownFinding[] {
  const byId = new Map(prior.map((k) => [k.id, k]));
  const next = new Map<string, KnownFinding>();
  for (const f of findings) {
    const id = findingId(f);
    next.set(id, byId.get(id) ?? { id, divergence: "", note: `${f.field} diverges at ${f.divergesAt}` });
  }
  const untriaged = [...next.values()].filter((k) => !DIVERGENCE_IDS.includes(k.divergence as DivergenceId));
  if (untriaged.length && !triage) {
    throw new Error(`pipeline-bench: ${untriaged.length} finding(s) have no divergence id; triage them into baseline.json by hand, or pass --triage to write them with an empty divergence:\n${untriaged.map((k) => `- ${k.id}`).join("\n")}`);
  }
  return [...next.values()].sort((a, b) => a.id.localeCompare(b.id));
}
