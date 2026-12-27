/**
 * The offer to download a tenant model a stage WOULD run on (own-model spec section 4,
 * "Route"): a run's setup never downloads, so a promoted, opted-in model that is not on this
 * machine yet is OFFERED once, and downloaded only when the person says yes.
 *
 * One offer per model per session: whatever the answer — Download (then the download
 * succeeded, failed or was cancelled), or dismissed — the same model is not offered again
 * and a failed download is not retried by later runs. The download runs through the host's
 * ONE provisioner and its cancellable progress notification (`hostBfi/provisionProgress.ts`),
 * never a second downloader.
 *
 * Free of `vscode` (the prompt and the provisioner are injected; `tenantModelOfferHost.ts`
 * binds them), so it is unit tested in the harness.
 */
import type { ProvisionOutcome } from "../hostBfi/provision";
import { messageOf } from "../shared/messageOf";

export interface TenantModelOfferDeps {
  /** Ask the person; true when they chose Download. */
  notify(name: string, stage: string): Promise<boolean>;
  provision(ref: string): Promise<ProvisionOutcome>;
  /** Called after the files landed, so the rows read as downloaded. */
  onDownloaded?(ref: string): void | Promise<void>;
  log(line: string): void;
  /** What the log lines start with; default `[route]`. */
  tag?: string;
}

export interface TenantModelOffer {
  /** Offer `ref` (shown as `name`) for `stage`, at most once per session. Never throws, never waits. */
  offer(ref: string, name: string, stage: string): void;
}

export function createTenantModelOffer(deps: TenantModelOfferDeps): TenantModelOffer {
  /** Every ref already offered: answered, declined, failed or cancelled alike. */
  const offered = new Set<string>();
  const tag = deps.tag ?? "[route]";

  const run = async (ref: string, name: string, stage: string): Promise<void> => {
    if (!(await deps.notify(name, stage))) return;
    const outcome = await deps.provision(ref);
    if (outcome === "downloaded" || outcome === "cached") {
      await deps.onDownloaded?.(ref);
      return;
    }
    deps.log(`${tag} ${ref} was not downloaded (${outcome}); it is not offered again this session.`);
  };

  return {
    offer(ref, name, stage) {
      if (offered.has(ref)) return;
      offered.add(ref);
      run(ref, name, stage).catch((e: unknown) => {
        deps.log(`${tag} offer to download ${ref} failed: ${messageOf(e)}`);
      });
    },
  };
}
