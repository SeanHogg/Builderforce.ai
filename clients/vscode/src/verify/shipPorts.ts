/**
 * The PRD 45 ship-gate ports as ONE editor run binds them (PRD 46 §3.6): `verifier`, `git` and
 * `reviewer`, spread onto the Brain host request next to `needsConfirm` by both editor surfaces
 * — the panel's run host (`brainRunHost.ts`) and the native participant (`participantRun.ts`, through the same host).
 *
 * The verifier and git ports are built ONCE per workspace root and reused by every run there,
 * so the verifier's in-process cache spans runs (a re-check of unchanged bytes costs nothing).
 * The reviewer is built per run: it reads the run's own stream and the review stage pin as they
 * are NOW (a settings change applies to the next run).
 *
 * No runtime `vscode` import — the live module arrives as `VscodeLike` (tested with a fake).
 */

import type { BrainRunRequest, BrainStreamFn } from "@seanhogg/builderforce-brain-embedded";
import { createHash } from "crypto";
import { readReviewStandards, standardFailsAsBlocking } from "@builderforce/agent-tools/run-guards";
import { runsOnDevice, servedIdentity } from "@seanhogg/builderforce-local-inference";
import type { EditorRunSettings } from "../models/stageModels";
import type { VscodeLike } from "./pathDiagnostics";
import type { GitRunner } from "./gitPort";
import { createGit, createReviewer, createVerifierPort, type VerifyHostDeps } from "./index";
import type { ReviewerDeps, ReviewSubRunResult } from "./reviewerPort";
// Type-only: gateway.ts has a runtime `import * as vscode`, and this module must stay loadable
// under a fake (the port header's "no runtime vscode" rule). The live catalog read is INJECTED
// via `ShipPortsDeps.getCatalog` (wired in `editorShipPorts.ts`), never imported here.
import type { ModelChoices } from "../gateway/gateway";

export type ShipPorts = Required<Pick<BrainRunRequest, "verifier" | "git">> & Pick<BrainRunRequest, "reviewer">;

/** What one run hands over: where it works, how it calls a model, its stage settings. */
export interface ShipPortsRun {
  root: string;
  stream: BrainStreamFn;
  settings?: EditorRunSettings;
  specificModel?: string;
  localOnly?: boolean;
}

export interface ShipPortsDeps {
  vscode: VscodeLike;
  git: GitRunner;
  readText?: VerifyHostDeps["readText"];
  log?: VerifyHostDeps["log"];
  /** Read the account's model catalog (BYO + plan pool + premium + configured). Optional —
   *  the editor binding supplies `getModels(secrets)`; a failure yields `undefined`, which
   *  just means no auto-switch (the reviewer falls back to its refusal). */
  getCatalog?: () => Promise<ModelChoices | undefined>;
  getLocalCatalog?: () => Promise<readonly string[]>;
}

/**
 * The review sub-run's JSON verdict, or a failure note when the reply is not one.
 * A reply that is not parseable JSON is a REVIEWER FAILURE, not a real "changes requested"
 * verdict — returning that here would promote a transient model glitch into a blocking
 * `changes_requested` that wedges the push gate (the reviewer-glitch bug). Instead it maps
 * to `{ failed }`, and `createReviewerPort` retries on the next non-author model so the
 * gate never records a bogus blocking verdict for a transient malfunction.
 */
export function parseReviewReply(text: string, rubric: { uiChanged?: boolean } = {}): ReviewSubRunResult | { failed: string } {
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  try {
    const parsed = JSON.parse(json ?? "") as {
      verdict?: unknown;
      findings?: unknown;
      blocking?: unknown;
      advisory?: unknown;
      advisories?: unknown;
      unresolved?: unknown;
      unresolvedPrior?: unknown;
      standards?: unknown;
    };
    const strings = (v: unknown): string[] =>
      Array.isArray(v) ? v.filter((f): f is string => typeof f === "string") : [];
    // The structured resolution answer (1-based indices into the prior blocking list the
    // reviewer was shown). Either key is accepted; integers ONLY — a 1-based index can
    // never be fractional or below 1 — out-of-range/duplicate entries are dropped later
    // by `priorsNamed` in the round cap.
    const indices = (v: unknown): number[] | undefined =>
      Array.isArray(v) ? v.filter((i): i is number => typeof i === "number" && Number.isInteger(i) && i >= 1) : undefined;
    const unresolved = indices(parsed.unresolved) ?? indices(parsed.unresolvedPrior);
    // The new shape names its lists. A legacy `{verdict, findings}` reply maps findings to
    // blocking. Either way the verdict is computed from the blocking list — a model that
    // says "approved" while listing a defect, or "changes_requested" with nothing blocking,
    // does not get to decide.
    // A reply that answers only the standards rubric is a verdict too: its fails must block, never read as a reviewer failure.
    const hasNew = Array.isArray(parsed.blocking) || Array.isArray(parsed.advisory) || Array.isArray(parsed.advisories) || Array.isArray(parsed.standards);
    const hasLegacy = parsed.verdict === "approved" || parsed.verdict === "changes_requested" || Array.isArray(parsed.findings);
    if (hasNew || hasLegacy) {
      // The standards rubric (engineering-standards §2.3), read against the rubric the prompt asked: a fail is folded into
      // blocking so the existing review gate holds the run; an answer for a standard outside it (rules-decided, or UI with no
      // UI file changed) or a malformed entry is reported as an advisory, never dropped.
      const { standards, ignored } = readReviewStandards(parsed.standards, rubric);
      // A standards fail that repeats a line the reviewer already wrote in `blocking` is listed once.
      const written = hasNew ? strings(parsed.blocking) : strings(parsed.findings);
      const blocking = [...written, ...standardFailsAsBlocking(standards).filter((line) => !written.includes(line))];
      const advisories = [
        ...strings(parsed.advisory),
        ...strings(parsed.advisories),
        ...ignored.map((reason) => `(reviewer standards entry ignored: ${reason})`),
      ];
      return {
        verdict: blocking.length > 0 ? "changes_requested" : "approved",
        findings: blocking,
        ...(advisories.length ? { advisories } : {}),
        ...(unresolved ? { unresolvedPrior: unresolved } : {}),
        ...(standards.length ? { standards } : {}),
      };
    }
  } catch {
    /* not JSON — falls through to the reviewer-failure note below */
  }
  return { failed: "The reviewer did not return a JSON verdict; review again." };
}

/**
 * The reviewer's dependencies for one run: its stream, the review pin, the other stage pins,
 * and the account catalog (for the OD-1 auto-switch recovery). The catalog read is ASYNC and
 * per run (the reviewer is built per run), so it is read lazily inside the port's `review` —
 * the port is created synchronously, the catalog is awaited only when the gate actually runs.
 */
function reviewerDeps(run: ShipPortsRun, deps: ShipPortsDeps): ReviewerDeps {
  const phase = run.settings?.phaseModels;
  // `verify` is the review stage's legacy name (`RunStageModels`).
  const reviewPin = phase?.review || phase?.verify;
  const available = [phase?.code, phase?.plan, run.settings?.subagentModel, run.settings?.pipeline?.quickModel]
    .filter((m): m is string => typeof m === "string" && !!m);
  const getCatalogModels = run.localOnly ? deps.getLocalCatalog : async () => {
    const choices = await deps.getCatalog?.();
    return choices ? catalogModelIds(choices) : undefined;
  };
  return {
    ...(reviewPin ? { verifyStagePin: reviewPin } : {}),
    availableModels: available,
    getCatalogModels,
    ...(run.localOnly ? { canReviewModel: runsOnDevice } : {}),
    runReviewSubRun: async ({ model, prompt, signal, uiChanged }) => {
      const result = await run.stream({ messages: [{ role: "user", content: prompt }], model, modelStrict: true, role: "review", signal });
      const reply = parseReviewReply(result.text, { uiChanged });
      if ("failed" in reply) return reply;
      const reviewerModel = servedIdentity(result, model).name;
      return reviewerModel ? { ...reply, reviewerModel } : { failed: "The reviewer response did not identify the serving model." };
    },
    hashDiff: (diff) => createHash("sha256").update(diff, "utf8").digest("hex"),
  };
}

/**
 * The full set of models the user's account can reach, de-duplicated and ORDERED for the
 * reviewer auto-switch: BYO (the tenant's own connected-provider models, cheapest) first,
 * then the plan pool, then premium, then any configured models.
 */
export function catalogModelIds(choices: ModelChoices): string[] {
  return [
    ...choices.byo.models.map((m) => m.id),
    ...choices.models,
    ...choices.premiumModels,
    ...choices.configuredModels.map((c) => c.ref),
  ].filter((id): id is string => typeof id === "string" && !!id)
    .filter((id, i, all) => all.indexOf(id) === i);
}

/** One editor's ship-gate ports: call it per run; the verifier and git port are per workspace root. */
export function createShipPorts(deps: ShipPortsDeps): (run: ShipPortsRun) => ShipPorts {
  const byRoot = new Map<string, Pick<ShipPorts, "verifier" | "git">>();
  return (run) => {
    let bound = byRoot.get(run.root);
    if (!bound) {
      const host: VerifyHostDeps = {
        root: run.root,
        vscode: deps.vscode,
        git: deps.git,
        ...(deps.readText ? { readText: deps.readText } : {}),
        ...(deps.log ? { log: deps.log } : {}),
      };
      bound = { verifier: createVerifierPort(host), git: createGit(host) };
      byRoot.set(run.root, bound);
    }
    const policy = run.settings?.independentReview ?? "auto";
    const pinned = run.specificModel && (!run.localOnly || runsOnDevice(run.specificModel));
    const requireReview = policy === "required" || (policy === "auto" && !pinned);
    return requireReview ? { ...bound, reviewer: createReviewer(reviewerDeps(run, deps)) } : bound;
  };
}
