/**
 * THE engineering standards every code-capable agent run is held to (D8, `docs/specs/engineering-standards.md` §2.1). DATA: one row
 * per standard, each pass/fail. This list is the ONE registry of the repo (the run-context package's former string list was folded
 * into these rows), the single source for four things, and no other copy of the text exists:
 *   - the prompt section a code run reads (`standardsSection`, beside this file) — its owner/child seams, and the run-context
 *     envelope's `governance:standards` block (`@builderforce/run-context` `standardsBlock`), render the same text;
 *   - the reviewer's rubric (run-guards `reviewPrompt` lists the `review` / `rules+review` rows);
 *   - the PASS/FAIL ledger the pipeline builds before a run hands back (run-delta `buildStandardsLedger`).
 * A repository's committed `.builderforce/standards.md` replaces the PROMPT text (`standardsSection(override)`); the rubric and the
 * ledger always judge against these rows.
 *
 * `decidedBy` says how a row is decided: by run-delta rule ids (a fresh, actionable finding of one is a FAIL), by the reviewer's
 * verdict, or by both. A run-delta test holds every rule id named here to a registered rule, so a renamed rule fails the build.
 *
 * Zero imports (served alone as `@builderforce/agent-tools/standards`, Worker-safe). run-delta does not import it: the hosts hand
 * `ENGINEERING_STANDARDS` in to run-delta's ledger and fix prompt.
 */

/** Where a standard sits in the list the model reads; the order of {@link STANDARD_SECTIONS} is the reading order. */
export type StandardSection = "before" | "structure" | "correctness" | "ui" | "tests" | "finish";

/** How a standard is decided: rules (deterministic), the reviewer (judgement), or both. */
export type StandardDecider =
  | { kind: "rules"; ruleIds: readonly string[] }
  | { kind: "review" }
  | { kind: "rules+review"; ruleIds: readonly string[] };

export interface EngineeringStandard {
  /** Stable, kebab-case; the ledger, the rubric and the fix prompt all key on it. */
  id: string;
  section: StandardSection;
  /** The one-line rule the model reads. */
  text: string;
  decidedBy: StandardDecider;
  /** `ui`: decided only when the run changed a UI file; otherwise `n/a`. */
  appliesTo?: "ui";
}

/** The sections in reading order. */
export const STANDARD_SECTIONS: readonly StandardSection[] = ["before", "structure", "correctness", "ui", "tests", "finish"];

/** Each section's heading in the rendered block. Model-facing prompt text, not UI. */
export const STANDARD_SECTION_TITLES: Readonly<Record<StandardSection, string>> = {
  before: "Before writing anything",
  structure: "Structure",
  correctness: "Correctness",
  ui: "UI",
  tests: "Tests",
  finish: "Finish",
};

const DUPLICATION_RULES = ["duplicate-implementation", "clone-group"] as const;

export const ENGINEERING_STANDARDS: readonly EngineeringStandard[] = [
  {
    id: "search-first",
    section: "before",
    text: "Search first: extend or reuse the existing registry, primitive, hook, client, component, helper, query or type that already does this job; a second one is a fail. Name what you reused. No new pattern without a second use.",
    decidedBy: { kind: "rules+review", ruleIds: DUPLICATION_RULES },
  },
  {
    id: "neighbour-pattern",
    section: "before",
    text: "Copy the established pattern of this kind of thing's neighbours exactly; where two neighbours disagree, follow the one that meets these standards and name the other as a defect.",
    decidedBy: { kind: "review" },
  },
  {
    id: "end-state-first",
    section: "before",
    text: "Design the end state first (files, contracts, registry entries) and code toward it; never leave a half-migrated seam.",
    decidedBy: { kind: "review" },
  },
  {
    id: "one-reason",
    section: "structure",
    text: "One unit, one reason to change; a file over ~400 lines, or one that fetches, transforms, orchestrates and renders, is split into presentational component, container, hook and typed client. Depend on interfaces and injected services, not construction inside logic; keep interfaces small; more than 4 parameters become a value object.",
    decidedBy: { kind: "rules+review", ruleIds: ["god-file-growth"] },
  },
  {
    id: "registry-as-data",
    section: "structure",
    text: "Pluggable kinds are DATA: one entry in ONE registry and one implementation per file; never a switch or if-chain on a kind, never a second registry for the same kinds.",
    decidedBy: { kind: "rules+review", ruleIds: ["kind-switch"] },
  },
  {
    id: "presentational-pure",
    section: "structure",
    text: "A presentational unit takes a narrow typed props contract and reads no context, store, network or global; an adapter reads them and passes props.",
    decidedBy: { kind: "rules", ruleIds: ["presentational-impure"] },
  },
  {
    id: "one-system",
    section: "structure",
    text: "Cross-cutting concerns (labels, interaction handles, errors, persistence, i18n) go through the ONE existing system for that concern, never a local one. Each domain concept has one owner too: names match the domain language already in the code; a business rule lives in the domain or service that owns its concept, never in UI or controllers; entities guard their own invariants; domain concepts are types, not bare primitives; another domain is reached through its service, by id.",
    decidedBy: { kind: "review" },
  },
  {
    id: "layers",
    section: "structure",
    text: "Layers run presentation → application → domain → infrastructure: UI renders only (no HTTP client, no business rules in templates), controllers validate, delegate and return, data access lives only in services/repositories, and no layer calls past its neighbour.",
    decidedBy: { kind: "rules", ruleIds: ["layer-boundary"] },
  },
  {
    id: "dry",
    section: "structure",
    text: "One source of truth per rule, constant, label, gate or derivation (no magic string or number repeated); extract what appears twice and migrate EVERY copy in the same change.",
    decidedBy: { kind: "rules", ruleIds: DUPLICATION_RULES },
  },
  {
    id: "catch-reports",
    section: "correctness",
    text: "Every catch reports durably (logger, telemetry or the user); an empty catch or a catch that only logs locally is a fail; a deliberately silent catch says why: `// error-logging: <reason>`.",
    decidedBy: { kind: "rules", ruleIds: ["catch-swallowed", "catch-all-added", "error-handling-removed"] },
  },
  {
    id: "no-io-in-loops",
    section: "correctness",
    text: "No I/O (HTTP, query, file read) in loops: batch (bulk query, eager load, Promise.all), paginate, cache read-heavy paths through the shared cache, no unbounded fetch-then-filter in memory; keep async to real I/O boundaries and slow work (over ~2 s) off the request path.",
    decidedBy: { kind: "rules", ruleIds: ["io-in-loop", "unbounded-query", "cache-bypass"] },
  },
  {
    // The measured criteria and target classes behind this line: `docs/specs/pipeline-bench.md` §5.
    id: "complexity",
    section: "correctness",
    text: "Lowest practical complexity per operation: keyed lookup and membership through a Map/Set, never a scan; one pass per collection; sort once, outside loops; no recomputation of unchanged state; bounded results and memory; remove the work entirely where possible.",
    decidedBy: { kind: "rules+review", ruleIds: ["nested-iteration", "superlinear-in-loop"] },
  },
  {
    id: "dead-code",
    section: "correctness",
    text: "Delete anything left with zero references in the same change, after checking every package; no commented-out code.",
    decidedBy: { kind: "rules", ruleIds: ["unused-export", "unused-file", "unused-dependency"] },
  },
  {
    id: "security",
    section: "correctness",
    text: "Input reaches SQL, shells, file paths, HTML and URLs only through bound parameters, argument arrays (execFile/spawn, never a built command string), a path checked against its allowed root, or framework escaping (no innerHTML/bypassSecurityTrust*, no eval/new Function); every new route, endpoint, job, command or tool checks authorization against the authenticated user, never a client-sent id, role or tenant; mass assignment only through an allow-list; validation on the server; no secret hard-coded, committed, logged, put in a URL or returned; outbound requests only to allow-listed hosts (SSRF); uploads type- and size-checked and never at a guessable public path; no weak crypto (md5/sha1 passwords, Math.random tokens, TLS verification off); CORS, CSRF and cookie flags never loosened; no stack traces shown to users; new dependencies pinned from the project's registry.",
    decidedBy: {
      kind: "rules",
      ruleIds: ["taint-path", "new-untrusted-input", "secret-added", "entry-added", "guard-removed", "guard-weakened", "tls-verify-disabled", "weak-crypto"],
    },
  },
  {
    id: "i18n",
    section: "ui",
    text: "Every user-facing string goes through the i18n system, in every locale catalog, with real translations.",
    decidedBy: { kind: "rules", ruleIds: ["hardcoded-ui-string"] },
    appliesTo: "ui",
  },
  {
    id: "theme-tokens",
    section: "ui",
    text: "Colours come only from theme tokens, legible in light and dark; layouts are fluid at 360 px with reachable tap targets.",
    decidedBy: { kind: "rules+review", ruleIds: ["hardcoded-colour"] },
    appliesTo: "ui",
  },
  {
    id: "tests-added",
    section: "tests",
    text: "Every new helper has a unit test; every changed behaviour has a test named `regression: <behaviour>`.",
    decidedBy: { kind: "rules", ruleIds: ["untested-change", "regression-test-missing"] },
  },
  {
    id: "tests-unchanged",
    section: "tests",
    text: "Existing tests stay unchanged unless the behaviour they assert was deliberately removed; say which and why.",
    decidedBy: {
      kind: "rules",
      ruleIds: ["test-deleted", "test-skipped", "assertions-reduced", "matcher-weakened", "assertion-edited-with-impl", "snapshot-updated-with-impl"],
    },
  },
  {
    id: "whole-scope",
    section: "finish",
    text: "Complete the whole requested scope: logic, wiring and the consumer that makes it live; nothing half-wired, nothing deferred that can be done now.",
    decidedBy: { kind: "review" },
  },
];

/** The run-delta rule ids that decide a standard (none for a review-only one). */
export function standardRuleIds(standard: EngineeringStandard): readonly string[] {
  return standard.decidedBy.kind === "review" ? [] : standard.decidedBy.ruleIds;
}

/** Whether the reviewer answers for this standard (`review` or `rules+review`): the rows the review rubric lists. */
export function isReviewedStandard(standard: EngineeringStandard): boolean {
  return standard.decidedBy.kind !== "rules";
}
