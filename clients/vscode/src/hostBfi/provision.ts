/**
 * Hybrid's on-device model, provisioned on first use (operator decision 2026-10-24,
 * replacing PRD 34's "downloads only from the picker" for this one case): the first
 * unpinned turn that runs local-first with no Bonsai cached starts ONE background
 * download of the Bonsai row this machine's engine serves best. That turn goes to the
 * cloud as it would have; once the file lands the host worker attaches and later turns
 * run on Bonsai — the native `bfi` engine, inside the editor.
 *
 * Which row: the largest recommended `bfi` row the engine's device record fits (its
 * GPU, else its CPU and RAM), up to {@link AUTO_PROVISION_MAX_BYTES} — a larger model is
 * the picker's to offer, never an unasked download.
 *
 * One attempt per session: a failure (offline, disk full) — or the person cancelling the
 * notification — is not retried until the next session; the picker can always download
 * by hand. Only with the native engine: the wasm fallback's CPU window is too small for
 * an agent turn to be worth the download.
 *
 * `vscode`-free (the progress UI is injected), so it is unit tested in the harness.
 */
import {
  localCatalogFor,
  localModelFit,
  type LocalCatalogModel,
  type LocalDeviceSupport,
  type LocalModel,
  type LocalModelFit,
  type LocalModelUnfit,
} from "@seanhogg/builderforce-local-inference";
import { anyModelReady, type FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { hostLog } from "../host/hostLog";
import { hostModelFit } from "../models/tenantModelFit";
import { messageOf } from "../shared/messageOf";

/** Bonsai 4B (572 MB) is the largest row downloaded without being asked. */
export const AUTO_PROVISION_MAX_BYTES = 600_000_000;

/** The fit's answer for a model larger than the memory. */
type ReadsFromDisk = NonNullable<LocalModel["readsFromDisk"]>;

/** What the progress UI hears. */
export type ProvisionEvent =
  /** `cancel` stops the download (the notification's Cancel). */
  | { kind: "start"; model: LocalCatalogModel; cancel: () => void; readsFromDisk?: ReadsFromDisk }
  | { kind: "progress"; fraction: number }
  /** `onDemand`: a model asked for by name (a tenant model on first use), not Hybrid's auto pick. */
  | { kind: "done"; model: LocalCatalogModel; onDemand?: boolean }
  | { kind: "failed"; model: LocalCatalogModel; error: string }
  /** The file landed, and only it showed that the model does not fit this machine. */
  | { kind: "refused"; model: LocalCatalogModel }
  | { kind: "cancelled"; model: LocalCatalogModel };

export interface ProvisionDeps {
  /** This host runs the native engine (`HostBfiRuntime.native`) — read on the first
   *  turn, never at activation, so the addon loads only once a turn wants it. */
  available: () => boolean;
  store: Pick<FileModelStore, "status" | "download">;
  /** The store holds what this machine already has (`HostBfiRuntime.settled`): a shipped model is never downloaded over. */
  settled?: Promise<void>;
  /** The engine's device record (`HostBfiRuntime.support`). */
  support: () => Promise<LocalDeviceSupport>;
  /** The file landed: re-read the cache so the host worker attaches (awaited by {@link ModelProvisioner.ensureModel}). */
  onReady: () => void | Promise<void>;
  report: (event: ProvisionEvent) => void;
  /** Rows beyond the static catalog a caller may ask for by ref (the tenant's own models). */
  rowOf?: (ref: string) => LocalCatalogModel | undefined;
  /** The engine just refused a tenant's model whose listing did not say so (it was not asked then, or the file was not here):
   *  the caller must find the reason once this is done (`tenantModelRefused`). Awaited. */
  onRefused?: (ref: string, reason: LocalModelUnfit) => Promise<void>;
}

/** How an asked-for preparation ended. */
export type ProvisionOutcome =
  /** This host has no native engine. */
  | "unavailable"
  /** A model was already on this machine. */
  | "cached"
  /** No model this engine serves fits this device. */
  | "no-fit"
  | "downloaded"
  | "failed"
  | "cancelled";

export interface ModelProvisioner {
  /** Start the download when nothing is cached and a row fits; a no-op otherwise, and
   *  after the session's one attempt. Never throws, never waits. */
  ensure(): void;
  /**
   * "Get this machine ready", asked for by the person (a project type's first run): the
   * same pick, download and progress as {@link ensure}, but awaited and not bound by the
   * session's one attempt. Joins a download already under way rather than starting a
   * second one.
   */
  prepare(): Promise<ProvisionOutcome>;
  /**
   * ONE named model, downloaded before its first decode (a tenant model a route or the picker
   * selected while it was only `downloadable`): the same store transfer and progress UI, awaited.
   * "cached" when it is already here, "no-fit" when the ref is unknown or the tenant's model does not fit this device.
   * Concurrent asks for one ref share one download (the store joins transfers).
   */
  ensureModel(ref: string): Promise<ProvisionOutcome>;
}

/** The row to provision on a device with `support`, or null when none fits. Only one held in memory: a model that runs
 *  from disk, or may not run at all, is the person's own choice. */
export function chooseAutoModel(
  support: LocalDeviceSupport,
  rows: readonly LocalCatalogModel[] = localCatalogFor("bfi"),
): LocalCatalogModel | null {
  const heldInMemory = (row: LocalCatalogModel): boolean => {
    const fit = localModelFit(row, support);
    return fit.fits && !fit.readsFromDisk;
  };
  const fitting = rows.filter(
    (row) =>
      row.recommended &&
      row.source.kind === "hf-file" &&
      row.bytes <= AUTO_PROVISION_MAX_BYTES &&
      heldInMemory(row),
  );
  return fitting.reduce<LocalCatalogModel | null>((best, row) => (!best || row.bytes > best.bytes ? row : best), null);
}

export function createModelProvisioner(deps: ProvisionDeps): ModelProvisioner {
  let attempted = false;
  let inflight: Promise<ProvisionOutcome> | undefined;

  const run = async (): Promise<ProvisionOutcome> => {
    if (!deps.available()) return "unavailable";
    await deps.settled;
    const rows = localCatalogFor("bfi").filter((row) => row.format === "gguf" && row.source.kind === "hf-file");
    // Anything already cached (a picker download) is the user's choice: nothing to do. A file that
    // cannot be read hides no other, and with none ready it stops the run: never an unasked download over it.
    if (await anyModelReady((ref) => deps.store.status(ref), rows.map((row) => row.ref), hostLog)) return "cached";
    const model = chooseAutoModel(await deps.support(), rows);
    if (!model) return "no-fit";
    return download(model, false);
  };

  const refuse = async (model: LocalCatalogModel, reason: LocalModelUnfit): Promise<ProvisionOutcome> => {
    try {
      await deps.onRefused?.(model.ref, reason);
    } catch (e) {
      hostLog(`[bfi] ${model.ref} does not fit this machine (${reason}), and its listing could not say so: ${messageOf(e)}`);
    }
    return "no-fit";
  };

  /** Why the downloaded `model` does not run here after all; an engine that cannot be asked refuses nothing (reported). */
  const refusalOfFile = async (model: LocalCatalogModel): Promise<LocalModelUnfit | undefined> => {
    try {
      const fit = hostModelFit(model, await deps.support());
      return fit?.fits === false ? fit.reason : undefined;
    } catch (e) {
      hostLog(`[bfi] whether ${model.ref} fits this machine is not known: ${messageOf(e)}`);
      return undefined;
    }
  };

  /** The ONE download step: progress, cancel, outcome — Hybrid's auto pick and a named model alike. */
  const download = async (model: LocalCatalogModel, onDemand: boolean, readsFromDisk?: ReadsFromDisk): Promise<ProvisionOutcome> => {
    const abort = new AbortController();
    deps.report({ kind: "start", model, cancel: () => abort.abort(), ...(readsFromDisk ? { readsFromDisk } : {}) });
    try {
      await deps.store.download(model.ref, (fraction) => deps.report({ kind: "progress", fraction }), abort.signal);
    } catch (e) {
      const cancelled = abort.signal.aborted;
      deps.report(cancelled ? { kind: "cancelled", model } : { kind: "failed", model, error: messageOf(e) });
      return cancelled ? "cancelled" : "failed";
    }
    // The file landed: a refresh that rejects is reported on its own and never fails the download.
    try {
      await deps.onReady();
    } catch (e) {
      hostLog(`[bfi] re-reading the model cache after ${model.ref} downloaded failed: ${messageOf(e)}`);
    }
    // Only the file says what its experts need, and it is here now.
    const refusal = readsFromDisk === "unknown" ? await refusalOfFile(model) : undefined;
    if (refusal) {
      deps.report({ kind: "refused", model });
      return refuse(model, refusal);
    }
    deps.report({ kind: "done", model, ...(onDemand ? { onDemand } : {}) });
    return "downloaded";
  };

  /** Named downloads in flight, by ref: a second ask joins the first (one progress notification). */
  const named = new Map<string, Promise<ProvisionOutcome>>();
  const ensureModel = async (ref: string): Promise<ProvisionOutcome> => {
    const model = localCatalogFor("bfi").find((row) => row.ref === ref) ?? deps.rowOf?.(ref);
    if (!model) return "no-fit";
    // Before fetching a tenant's file, ask the installed engine as it is now: the listing's answer may be
    // minutes old, or have had no engine to ask. An adapter's row carries its base's family.
    let fit: LocalModelFit | undefined;
    if (model.source.kind === "tenant" && model.runtime === "bfi") {
      try {
        fit = hostModelFit(model, await deps.support());
      } catch (error) {
        deps.report({ kind: "failed", model, error: messageOf(error) });
        return "failed";
      }
    }
    if (fit?.fits === false) return refuse(model, fit.reason);
    if ((await deps.store.status(ref)) === "ready") return "cached";
    let pending = named.get(ref);
    if (!pending) {
      pending = download(model, true, fit?.readsFromDisk).finally(() => named.delete(ref));
      named.set(ref, pending);
    }
    return pending;
  };

  /** ONE run at a time: a second caller joins the one under way. */
  const start = (): Promise<ProvisionOutcome> => {
    inflight ??= run().finally(() => {
      inflight = undefined;
    });
    return inflight;
  };

  return {
    ensure() {
      if (attempted) return;
      attempted = true;
      void start().catch((e: unknown) => console.error("[bfi] model provisioning failed:", e));
    },
    prepare() {
      attempted = true;
      return start();
    },
    ensureModel,
  };
}

/** A provisioner without `prepare` / `ensureModel` (one that only serves turns) answers "unavailable" to them. */
type InstalledProvisioner = Pick<ModelProvisioner, "ensure"> & Partial<Pick<ModelProvisioner, "prepare" | "ensureModel">>;
/** THE provisioner this extension host installed (`extension.ts`); routes ask it. */
let installed: InstalledProvisioner | undefined;

export const hostModelProvisioner = {
  /** Install `provisioner`; returns its uninstall. */
  install(provisioner: InstalledProvisioner): () => void {
    installed = provisioner;
    return () => {
      if (installed === provisioner) installed = undefined;
    };
  },
  ensure(): void {
    installed?.ensure();
  },
  /** "Get this machine ready" — "unavailable" when no provisioner is installed. */
  prepare(): Promise<ProvisionOutcome> {
    return installed?.prepare ? installed.prepare() : Promise.resolve("unavailable");
  },
  /** One named model before its first decode — "unavailable" when no provisioner is installed. */
  ensureModel(ref: string): Promise<ProvisionOutcome> {
    return installed?.ensureModel ? installed.ensureModel(ref) : Promise.resolve("unavailable");
  },
};
