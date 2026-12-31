/**
 * Localized copy for the on-device model list in the composer's `/` menu — the page
 * engines' catalog (WebGPU `bfi`, WebLLM) that the chat webview downloads and runs.
 * Translated through `vscode.l10n` like every panel string and merged into the panel's
 * label bundle, each under `app.<field>` of brain-ui's `LocalModelLabels` — the ONE key
 * table the webview reads back through `localModelLabelsFrom` (`promptMenuLabels`). Its
 * own module so the panel does not grow for it.
 *
 * Typed as `LocalModelLabels`, so a field the shared list gains is a compile error here
 * rather than a silently English row in the editor. `{size}`, `{percent}`, `{tokens}` and
 * `{count}` are filled per row by the shared list, so the catalog strings keep them literal. Model
 * and engine names are brands, not copy.
 */

import * as vscode from "vscode";
import type { LocalModelLabels } from "@seanhogg/builderforce-brain-ui";
import { LOCAL_UNSUPPORTED_LABEL } from "@seanhogg/builderforce-brain-embedded/chatError";
import type { LocalModel, LocalRowCopy } from "./localModels";

/** The bundle key a list field travels under — read back by the webview's `chatLabels.ts`. */
const localModelBundleKey = (field: keyof LocalModelLabels): string => `app.${field}`;

/** THE copy of the list, in the editor's language. */
function localModelCopy(): LocalModelLabels {
  const t = vscode.l10n.t;
  return {
    localCatalogHeading: t("Download to run in this editor window"),
    localDownload: t("Download ({size})"),
    localDownloading: t("Downloading… {percent}%"),
    localCancel: t("Cancel download"),
    localRemove: t("Remove from this device"),
    localMoreActions: t("More actions"),
    localTools: t("Tools"),
    localContext: t("{tokens} context"),
    localDownloadFailed: t("Download failed — try again."),
    localDownloadBuiltIn: t("Download"),
    localDownloadingUnknown: t("Downloading…"),
    localBuiltInRequirement: t("Needs about 22 GB of free disk and a GPU with over 4 GB of video memory, or 16 GB of RAM and 4 CPU cores. The browser manages this model."),
    localReasonWebgpu: t("Needs WebGPU, which this editor or GPU does not offer."),
    localReasonGpuRefused: t("This device's GPU can't run this model."),
    localReasonF16: t("Needs WebGPU 16-bit shaders, which this GPU does not offer."),
    localReasonBuffer: t("Needs larger GPU buffers than this device allows."),
    localReasonVram: t("Needs more GPU memory than this device has."),
    localReasonMemory: t("Needs more memory than this device has to run without a GPU."),
    localReasonEngine: t("This engine is not available here yet."),
    localReasonArchitecture: t("This model's type isn't supported by the local engine yet."),
    localBackendGpu: t("GPU"),
    localBackendCpu: t("CPU"),
    localReadsFromDisk: t("Runs from disk, slower"),
    localMayNotRun: t("Larger than memory, may not run"),
    localGroupTools: t("Agents & tools"),
    localGroupChat: t("Chat"),
    localGroupCoding: t("Coding"),
    localGroupReasoning: t("Reasoning"),
    localGroupMath: t("Math"),
    localAllModels: t("All models ({count})"),
    localFewerModels: t("Fewer models"),
  };
}

/** What the pickers say of a tenant model that cannot run here, or runs from disk: the list's own words. A refused
 *  download and a refused pick say the same reason. */
export const localRowCopy: LocalRowCopy = {
  unsupported: (reason) => localModelCopy()[LOCAL_UNSUPPORTED_LABEL[reason]],
  disk: (readsFromDisk) => localModelCopy()[readsFromDisk === "unknown" ? "localMayNotRun" : "localReadsFromDisk"],
};

/** `name`, and that the model runs from disk or may not run, where a sentence about its download names it. */
export function nameWithDisk(name: string, readsFromDisk: LocalModel["readsFromDisk"]): string {
  const disk = readsFromDisk && localRowCopy.disk(readsFromDisk);
  return disk ? `${name} (${disk})` : name;
}

export function localModelLabels(): Record<string, string> {
  const copy = localModelCopy();
  return Object.fromEntries(
    (Object.keys(copy) as Array<keyof LocalModelLabels>).map((field) => [localModelBundleKey(field), copy[field]]),
  );
}
