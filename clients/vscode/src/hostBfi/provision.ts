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
} from "@seanhogg/builderforce-local-inference";
import type { FileModelStore } from "@builderforce/agent-tools/node-bfi-host";
import { messageOf } from "../shared/messageOf";

/** Bonsai 4B (572 MB) is the largest row downloaded without being asked. */
export const AUTO_PROVISION_MAX_BYTES = 600_000_000;

/** What the progress UI hears. */
export type ProvisionEvent =
  /** `cancel` stops the download (the notification's Cancel). */
  | { kind: "start"; model: LocalCatalogModel; cancel: () => void }
  | { kind: "progress"; fraction: number }
  | { kind: "done"; model: LocalCatalogModel }
  | { kind: "failed"; model: LocalCatalogModel; error: string }
  | { kind: "cancelled"; model: LocalCatalogModel };

export interface ProvisionDeps {
  /** This host runs the native engine (`HostBfiRuntime.native`) — read on the first
   *  turn, never at activation, so the addon loads only once a turn wants it. */
  available: () => boolean;
  store: Pick<FileModelStore, "status" | "download">;
  /** The engine's device record (`HostBfiRuntime.support`). */
  support: () => Promise<LocalDeviceSupport>;
  /** The file landed: re-read the cache so the host worker attaches. */
  onReady: () => void;
  report: (event: ProvisionEvent) => void;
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
}

/** The row to provision on a device with `support`, or null when none fits. */
export function chooseAutoModel(
  support: LocalDeviceSupport,
  rows: readonly LocalCatalogModel[] = localCatalogFor("bfi"),
): LocalCatalogModel | null {
  const fitting = rows.filter(
    (row) =>
      row.recommended &&
      row.source.kind === "hf-file" &&
      row.bytes <= AUTO_PROVISION_MAX_BYTES &&
      localModelFit(row, support).fits,
  );
  return fitting.reduce<LocalCatalogModel | null>((best, row) => (!best || row.bytes > best.bytes ? row : best), null);
}

export function createModelProvisioner(deps: ProvisionDeps): ModelProvisioner {
  let attempted = false;
  let inflight: Promise<ProvisionOutcome> | undefined;

  const run = async (): Promise<ProvisionOutcome> => {
    if (!deps.available()) return "unavailable";
    const rows = localCatalogFor("bfi").filter((row) => row.format === "gguf" && row.source.kind === "hf-file");
    const states = await Promise.all(rows.map((row) => deps.store.status(row.ref)));
    // Anything already cached (a picker download) is the user's choice: nothing to do.
    if (states.includes("ready")) return "cached";
    const model = chooseAutoModel(await deps.support(), rows);
    if (!model) return "no-fit";
    const abort = new AbortController();
    deps.report({ kind: "start", model, cancel: () => abort.abort() });
    try {
      await deps.store.download(model.ref, (fraction) => deps.report({ kind: "progress", fraction }), abort.signal);
    } catch (e) {
      const cancelled = abort.signal.aborted;
      deps.report(cancelled ? { kind: "cancelled", model } : { kind: "failed", model, error: messageOf(e) });
      return cancelled ? "cancelled" : "failed";
    }
    deps.onReady();
    deps.report({ kind: "done", model });
    return "downloaded";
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
  };
}

/** THE provisioner this extension host installed (`extension.ts`); routes ask it. */
/** A provisioner without `prepare` (one that only serves turns) answers "unavailable" to it. */
type InstalledProvisioner = Pick<ModelProvisioner, "ensure"> & Partial<Pick<ModelProvisioner, "prepare">>;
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
};
