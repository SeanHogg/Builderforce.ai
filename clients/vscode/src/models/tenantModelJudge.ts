/**
 * What this machine makes of a listing of the tenant's models: which are downloaded, which can run here, and so which a
 * stage may be routed to. A listing just read and the last one, judged again while the platform cannot be reached, go
 * through the same function. Free of `vscode`.
 */
import type { TenantCatalogSnapshot } from "@builderforce/agent-tools/node-bfi-host";
import type { ArtifactManifest } from "@builderforce/model-artifact";
import { formatLocalModelRef, type LocalCatalogModel, type LocalDeviceSupport, type LocalModel, type LocalModelFit } from "@seanhogg/builderforce-local-inference";
import { messageOf } from "../shared/messageOf";
import { createTenantEngineRecord } from "./tenantEngineRecord";
import { tenantModelFit } from "./tenantModelFit";
import type { TenantRoutingEntry } from "./tenantRouting";

export interface TenantModelJudgeDeps {
  /** Whether a row's files are in the machine store (the host runtime's store), looked up in `snapshot`:
   *  the listing this refresh just read, which `rows()` / `manifestOf()` do not answer yet. */
  status(ref: string, snapshot: TenantCatalogSnapshot): Promise<"absent" | "ready">;
  /** The device record of the engine that runs the bfi rows, for the models of `snapshot`. It loads the engine, so it is asked only
   *  when the person asks or a bfi row is ready. Without an answer only the platform's list of families refuses a row. */
  support?(snapshot: TenantCatalogSnapshot): Promise<LocalDeviceSupport>;
  /** The platform's list of families, when a test injects its own. */
  loadable?: readonly string[];
  /** Where a failed read is reported. */
  report(line: string): void;
}

/** The part of a listing that is judged. */
export interface TenantListing {
  rows: readonly LocalCatalogModel[];
  manifests: ReadonlyMap<string, ArtifactManifest>;
  /** The routing facts of EVERY row, so one that can run here only later gets its own back. */
  routingFacts: readonly TenantRoutingEntry[];
}

export interface TenantStanding {
  models: readonly LocalModel[];
  /** The routing facts of the rows that can run here. */
  routing: readonly TenantRoutingEntry[];
}

/** A row as a picker model. A LoRA adapter is one too: bfi loads it over its base, and `ready`
 *  (the store's status) holds only when the adapter's files AND its base are downloaded. A row its
 *  `fit` refuses is `unsupported` with the reason, even when its files are here; with no `fit` nobody knows, so it is offered. */
export function tenantPickerModel(row: LocalCatalogModel, ready: boolean, fit?: LocalModelFit): LocalModel {
  const disk = fit?.fits ? fit.readsFromDisk : undefined;
  return {
    ref: formatLocalModelRef(row.runtime, row.model),
    provider: row.runtime,
    model: row.model,
    label: row.label,
    tools: row.tools,
    contextTokens: row.contextTokens,
    ...(fit?.fits === false ? { state: "unsupported", reason: fit.reason } : { state: ready ? "ready" : "downloadable" }),
    ...(disk ? { readsFromDisk: disk } : {}),
  };
}

/** The judge of one editor's listings. `asked`: the person asked for the models, so the engine is asked even when none is downloaded. */
export function createTenantModelJudge(deps: TenantModelJudgeDeps): (listing: TenantListing, asked: boolean) => Promise<TenantStanding> {
  const engine = deps.support && createTenantEngineRecord(deps.support, deps.report);

  return async ({ rows, manifests, routingFacts }, asked) => {
    // Readiness is asked of THIS listing; every other caller keeps the published answer until the caller commits.
    const snapshot: TenantCatalogSnapshot = { rows, manifestOf: (artifactId) => manifests.get(artifactId) };
    const ready = await Promise.all(
      rows.map((row) =>
        deps.status(row.ref, snapshot).then(
          (s) => s === "ready",
          (e: unknown) => {
            deps.report(`[models] tenant model ${row.ref}: store unreadable: ${messageOf(e)}`);
            return false;
          },
        ),
      ),
    );
    const worthAsking = rows.some((row, i) => row.runtime === "bfi" && (asked || ready[i]));
    const support = worthAsking ? await engine?.ask(snapshot) : engine?.known();
    const models = rows.map((row, i) => tenantPickerModel(row, ready[i] === true, tenantModelFit(row, support, deps.loadable)));
    // A model that cannot run here has no routing facts, so no stage routes to it or offers its download.
    const runnable = new Set(rows.filter((_, i) => models[i]?.state !== "unsupported").map((row) => row.ref));
    return { models, routing: routingFacts.filter((entry) => runnable.has(entry.ref)) };
  };
}
