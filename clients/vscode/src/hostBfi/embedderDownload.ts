/**
 * How the editor gets the file of the knowledge index's default embedder when that is not a chat model. A chat model (Bonsai)
 * arrives with Hybrid's own provisioning or the picker, so nothing here runs for it. For any other default the person is
 * ASKED (the file is larger than what is downloaded unasked, `AUTO_PROVISION_MAX_BYTES`), once per session, through the one
 * offer (`models/tenantModelOffer.ts`) and the one provisioner (`provision.ts`: progress, cancel, disk and network errors).
 *
 * Until the file is here, knowledge search answers by exact and word matches. Each reason is logged once.
 *
 * Free of `vscode`; `embedderDownloadHost.ts` binds it.
 */
import { defaultEmbedderLink } from "@builderforce/agent-tools/knowledge-index";
import {
  formatLocalModelRef,
  isLocalChatModel,
  localCatalogModel,
  localModelFit,
  type LocalCatalogModel,
  type LocalDeviceSupport,
} from "@seanhogg/builderforce-local-inference";
import { createTenantModelOffer } from "../models/tenantModelOffer";
import { messageOf } from "../shared/messageOf";
import type { ProvisionOutcome } from "./provision";

const TAG = "[knowledge-index]";
const WITHOUT = "knowledge search serves exact + lexical only";

/** The default embedder's published file, when only this module can fetch it; undefined for a chat model. */
export function embedderOnlyRow(ref = formatLocalModelRef("bfi", defaultEmbedderLink().model)): LocalCatalogModel | undefined {
  if (ref !== formatLocalModelRef("bfi", defaultEmbedderLink().model)) return undefined;
  const row = localCatalogModel(ref);
  return row?.source.kind === "hf-file" && !isLocalChatModel(row) ? row : undefined;
}

export interface EmbedderDownloadDeps {
  /** On-device models are on in this editor (`builderforce.localModels.enabled`). */
  allowed(): boolean;
  /** The engine's device record. */
  support(): Promise<LocalDeviceSupport>;
  /** The native engine's validated support entry for the default embedder. */
  revision(): Promise<string | undefined>;
  /** Ask the person; true when they chose Download. */
  ask(row: LocalCatalogModel): Promise<boolean>;
  provision(ref: string): Promise<ProvisionOutcome>;
  log(line: string): void;
}

export interface EmbedderDownload {
  /** The index found no model file. Cheap to call on every search; never throws, never waits. */
  missing(): void;
}

export function createEmbedderDownload(deps: EmbedderDownloadDeps): EmbedderDownload {
  const told = new Set<string>();
  const tell = (reason: string): void => {
    if (told.has(reason)) return;
    told.add(reason);
    deps.log(`${TAG} ${reason}; ${WITHOUT}`);
  };
  const offer = createTenantModelOffer({
    tag: TAG,
    log: deps.log,
    provision: deps.provision,
    notify: async () => {
      const row = embedderOnlyRow();
      if (!row) return false;
      const expected = defaultEmbedderLink();
      try {
        if (await deps.revision() !== expected.revision) {
          tell(`the native engine does not support ${row.label}`);
          return false;
        }
      } catch (error) {
        tell(messageOf(error));
        return false;
      }
      if (!localModelFit(row, await deps.support()).fits) {
        tell(`${row.label} does not fit this machine`);
        return false;
      }
      const yes = await deps.ask(row);
      if (!yes) tell(`the download of ${row.label} was declined`);
      return yes;
    },
  });
  return {
    missing() {
      try {
        const row = embedderOnlyRow();
        if (!row) return;
        if (!deps.allowed()) return tell(`${row.label} is not downloaded because on-device models are turned off (builderforce.localModels.enabled)`);
        offer.offer(row.ref, row.label, "knowledge");
      } catch (e) {
        tell(`the embedding model could not be offered: ${messageOf(e)}`);
      }
    },
  };
}
