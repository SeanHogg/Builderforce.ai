/**
 * The editor's decision point for the tenant's OWN models by role (own-model spec section 4,
 * "Route"; section 4a `own_model.route`): a run's stage (plan / code / review) that nothing
 * else named — no `builderforce.models.*` setting, no operator role pin — runs on a tenant
 * model the tenant opted into that role and whose artifact passed promotion. Eligibility is
 * the ONE shared predicate (`isRoutableTenantModel`, `@builderforce/model-artifact`) the
 * cloud run and the gateway seed call too; the candidates are the tenant rows this editor can
 * run locally (gguf, onnx, LoRA adapters over a local base), in listing order (newest first).
 *
 * Only rows already DOWNLOADED are routed; a run's setup never downloads. A promoted, opted-in
 * model that is not here yet is offered once per session (`tenantModelOffer.ts`) and the stage
 * runs as it would have. A decision that HAD a ready tenant candidate records an
 * `own_model.route` span (after the final decision, with the model actually chosen) on the
 * row's artifact trace, through the host's ONE span poster (installed into `hostBfi/ownModelSpanSink.ts`) —
 * once per session per stage and decision: every run resolves its stages, and the same decision
 * again is not a new routing event. A stage kept on a model this workspace does not own (a local pick
 * outlives a workspace switch) still runs on it, but its span is withheld: it would name that model
 * here. A PICKED tenant model that is only `downloadable` is downloaded before its first decode
 * (`routeTenantPick`), through the host's ONE provisioner and its progress notification — never a second downloader.
 *
 * Unit tested over its injected deps (the defaults bind the installed instances).
 */
import { MODEL_ARCHITECTURE_UNSUPPORTED, isRoutableTenantModel, startStage, type OwnModelSpan } from "@builderforce/model-artifact";
import { TENANT_SPAN_WITHHELD, tenantRowTraceId, type LocalModel, type LocalModelUnfit, type TenantModelOwner } from "@seanhogg/builderforce-local-inference";
import { hostModelProvisioner, type ProvisionOutcome } from "../hostBfi/provision";
import { postOwnModelSpan } from "../hostBfi/ownModelSpanSink";
import { hostLog } from "../host/hostLog";
import type { ModelRoute, RouteRequest } from "./modelRoute";
import { recheckTenantRefusal, tenantModelRefusal } from "./tenantModelRefusal";
import { installedTenantModelRows, tenantLocalModels, tenantTraceId } from "./tenantModelRows";
import type { TenantRoutingEntry } from "./tenantRouting";
import { workspaceModelOwner } from "./workspaceModelOwner";

/** The candidate list attribute, capped so a long list never bloats a span row (as the cloud caps it). */
const MAX_CANDIDATES_ATTRIBUTE = 12;

/** Why the stage ran where it did — the cloud span's vocabulary (`TenantRouteDecision.reason`). */
export type TenantRouteReason = "tenant_model_ranked_first" | "outranked";

export interface TenantRoleDeps {
  /** The tenant rows' routing facts (`TenantModelRows.routing`). */
  entries(): readonly TenantRoutingEntry[];
  /** Whether `ref`'s files are in this machine's store (the row's `state`). Only ready rows are routed. */
  isReady(ref: string): boolean;
  /** Offer to download `ref`, which `role` would run on if it were here. At most once per session; never waits. */
  offer(ref: string, role: string): void;
  postSpan(span: OwnModelSpan): void;
  /** Whose an own-model ref is (undefined: not an own model). Default: asked of the workspace in use. */
  ownerOf?(ref: string): TenantModelOwner | undefined;
  /** Hears why a span was not recorded. */
  report?(line: string): void;
  clock?: () => number;
}

/** Offer through the editor's prompt (loaded on first use: it binds `vscode`). One that runs from disk, or may not run, is named with that. */
function offerInEditor(ref: string, role: string): void {
  const model = tenantLocalModels().find((m) => m.ref === ref);
  const name = model?.label ?? ref;
  Promise.all([import("./tenantModelOfferHost"), import("./localModelLabels")]).then(
    ([host, { nameWithDisk }]) => host.hostTenantModelOffer.offer(ref, nameWithDisk(name, model?.readsFromDisk), role),
    (e: unknown) => hostLog(`[route] cannot offer ${ref}: ${e instanceof Error ? e.message : String(e)}`),
  );
}

/** The ready refs of each model list, built once per list: a refresh answers a NEW list, never edits the last one. */
const readyRefsByList = new WeakMap<readonly LocalModel[], ReadonlySet<string>>();

function readyRefsOf(models: readonly LocalModel[]): ReadonlySet<string> {
  let refs = readyRefsByList.get(models);
  if (!refs) {
    refs = new Set(models.flatMap((m) => (m.state === "ready" ? [m.ref] : [])));
    readyRefsByList.set(models, refs);
  }
  return refs;
}

const defaultDeps: TenantRoleDeps = {
  entries: () => installedTenantModelRows()?.routing() ?? [],
  isReady: (ref) => readyRefsOf(tenantLocalModels()).has(ref),
  offer: offerInEditor,
  postSpan: postOwnModelSpan,
  report: hostLog,
};

/** Stands for a decision whose span was withheld: logged once, and the next own decision is a new one. */
const WITHHELD = "withheld";

/** The decision last recorded per stage, per deps (the defaults: the editor session). */
const recordedDecisions = new WeakMap<TenantRoleDeps, Map<string, string>>();

/** True the first time `decision` is seen for `role` under `deps`, and whenever it changed since. */
function decisionChanged(deps: TenantRoleDeps, role: string, decision: string): boolean {
  let seen = recordedDecisions.get(deps);
  if (!seen) recordedDecisions.set(deps, (seen = new Map()));
  if (seen.get(role) === decision) return false;
  seen.set(role, decision);
  return true;
}

/** The tenant rows `role` may run on, by the shared predicate, in listing order. */
export function tenantCandidatesForRole(entries: readonly TenantRoutingEntry[], role: string): TenantRoutingEntry[] {
  return entries.filter((entry) => isRoutableTenantModel(entry, role));
}

/**
 * The model a stage of `role` asks for: `current` (a setting or an operator pin) when there is
 * one, else the first routable tenant row. Records the route span when a tenant row was a
 * candidate and the decision differs from the last one recorded for the stage. Undefined =
 * nothing named it (the gateway orders it by role, as before).
 */
export function decideTenantStageModel(role: string, current: string | undefined, deps: TenantRoleDeps = defaultDeps): string | undefined {
  const clock = deps.clock ?? Date.now;
  const timer = startStage("route", "", clock);
  const routable = tenantCandidatesForRole(deps.entries(), role);
  // Only rows already on this machine can take the stage; setup never downloads.
  const candidates = routable.filter((entry) => deps.isReady(entry.ref));
  if (candidates.length === 0) {
    // Nothing named the stage and its tenant model is not here yet: offer it (once per session).
    const missing = routable[0];
    if (missing && !current) deps.offer(missing.ref, role);
    return current;
  }
  const best = candidates[0]!;
  const chosen = current ?? best.ref;
  const reason: TenantRouteReason = chosen === best.ref ? "tenant_model_ranked_first" : "outranked";
  const considered = [...(current && current !== best.ref ? [current] : []), ...candidates.map((c) => c.ref)].slice(0, MAX_CANDIDATES_ATTRIBUTE);
  // The span IS the choice, so without a model's name it would say nothing true: withheld whole when any
  // ref it would name is not shown to be this workspace's. The listing's own rows are.
  const foreign = [chosen, ...considered]
    .filter((ref) => !candidates.some((c) => c.ref === ref))
    .map(deps.ownerOf ?? workspaceModelOwner)
    .find((owner) => owner !== undefined && owner !== "own");
  if (foreign !== undefined) {
    if (decisionChanged(deps, role, WITHHELD)) deps.report?.(`[own-model] own_model.route span not recorded: ${TENANT_SPAN_WITHHELD[foreign]}`);
    return chosen;
  }
  const traceId = tenantRowTraceId(
    { source: { kind: "tenant", artifactId: best.artifactId, files: [], ...(best.traceId ? { traceId: best.traceId } : {}) } },
    () => tenantTraceId(best.artifactId),
  );
  // The trace is part of the decision: the same legacy id under another session is a new journey, which needs its own span.
  if (!decisionChanged(deps, role, `${chosen}\u0000${reason}\u0000${best.ref}\u0000${traceId}`)) return chosen;
  const span = timer.finish(
    {
      role,
      candidates: considered.join(","),
      chosen,
      reason,
      decisionMs: 0,
    },
    undefined,
    { model: best.ref },
  );
  deps.postSpan({
    ...span,
    traceId,
    attributes: { ...span.attributes, decisionMs: span.durationMs, host: "vsix" },
  });
  return chosen;
}

export interface TenantReadyDeps {
  /** Whether `ref` is one of the tenant's rows (only those are downloaded on first use). */
  isTenantRef(ref: string): boolean;
  ensureModel(ref: string): Promise<ProvisionOutcome>;
}

const defaultReadyDeps: TenantReadyDeps = {
  isTenantRef: (ref) => (installedTenantModelRows()?.rows() ?? []).some((row) => row.ref === ref),
  ensureModel: (ref) => hostModelProvisioner.ensureModel(ref),
};

/**
 * A tenant model, downloaded before its first decode when it is only `downloadable`. True when
 * `ref` may be served here now (not a tenant ref — nothing to fetch — or the files are here);
 * false when the download failed, was cancelled or cannot run on this host: the caller then
 * drops the pick, exactly as it drops a pin whose runtime is gone.
 */
export async function ensureTenantModelReady(ref: string | undefined, deps: TenantReadyDeps = defaultReadyDeps): Promise<boolean> {
  if (!ref || !deps.isTenantRef(ref)) return true;
  const outcome = await deps.ensureModel(ref);
  return outcome === "cached" || outcome === "downloaded";
}

export interface TenantPickDeps extends TenantReadyDeps {
  log(line: string): void;
  /** The localized reason `ref` cannot run on this machine; undefined = it can, or nobody knows. */
  refusal?(ref: string): Promise<string | undefined>;
  /** The code of that refusal (the fit's); undefined reads as the family's. */
  refusalCode?(ref: string): LocalModelUnfit | undefined;
}

const defaultPickDeps: TenantPickDeps = {
  ...defaultReadyDeps,
  log: hostLog,
  // Loaded on first use: the copy binds `vscode`.
  refusal: async (ref) => {
    const code = tenantModelRefusal(ref);
    return code && (await import("./localModelLabels")).localRowCopy.unsupported(code);
  },
  refusalCode: tenantModelRefusal,
};

/**
 * A PICKED page-runtime model's turn (`modelRouting.resolveChoiceRoute`): a tenant model picked
 * while it was only `downloadable` is fetched before its first decode; a turn never decodes a
 * model that is not on disk. Undefined = the pick may run here (nothing is fetched off a turn).
 * Otherwise, the route taken instead:
 *  - a model that cannot run on this machine (its family, or the memory), turn or not: `refused` (typed) where only the pick may
 *    answer (Specific, a reviewer's own pick), else `pickUnavailable` with the reason, and
 *    another model answers (Hybrid: Auto; Local only: another model on this machine);
 *  - not fetched: Hybrid says "not downloaded" (`pickUnavailable`) and answers with Auto; the
 *    other modes keep the choice as it stands, like a pin whose runtime is gone.
 */
export async function routeTenantPick(choice: ModelRoute, request: RouteRequest, deps: TenantPickDeps = defaultPickDeps): Promise<ModelRoute | undefined> {
  const { model, inferenceMode } = choice;
  if (!model) return undefined;
  // A model that cannot run here is refused before any download is asked for: by what is so now, where a person waits for it.
  if (request.turn || request.exactModel) await recheckTenantRefusal(model);
  let refusal = await deps.refusal?.(model);
  if (!refusal) {
    if (!request.turn || (await ensureTenantModelReady(model, deps))) return undefined;
    // The engine may have been asked only for that download, and have refused it: then its reason is known now.
    refusal = await deps.refusal?.(model);
  }
  const code = deps.refusalCode?.(model) ?? MODEL_ARCHITECTURE_UNSUPPORTED;
  const pickOnly = inferenceMode === "specific" || request.exactModel === true;
  if (request.turn || request.exactModel) {
    const next = pickOnly ? "failing the turn" : inferenceMode === "local-only" ? "only another model on this machine may answer" : "answering with Auto";
    const cannotRun = code === MODEL_ARCHITECTURE_UNSUPPORTED ? "is of a type the local engine cannot load" : `cannot run on this machine (${code})`;
    deps.log(`[route] ${model} ${refusal ? cannotRun : "could not be downloaded to this machine"}; ${next}.`);
  }
  if (refusal && pickOnly) return { ...choice, refused: { model, code, detail: refusal } };
  return refusal || inferenceMode === "hybrid" ? { ...choice, pickUnavailable: { model, detail: refusal ?? "not downloaded" } } : choice;
}
