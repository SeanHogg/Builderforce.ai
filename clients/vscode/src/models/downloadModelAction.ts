/**
 * "Download {model}" — the host half of the chat error banner's `adapter_base_missing` /
 * `model_not_downloaded` remedy. ONE path for every VSIX surface: the webview banner posts
 * `downloadModel` (`webviewHostBridge`), the native chat participant streams a button for
 * {@link DOWNLOAD_MODEL_COMMAND}; both land in {@link downloadNamedModel}, which asks the
 * host provisioner (`hostModelProvisioner.ensureModel`) — the same store transfer and
 * progress notification a tenant model's first use runs. Progress, failure and cancel are
 * reported by the provisioner's own UI; only the outcomes it cannot report are said here.
 */
import * as vscode from "vscode";
import { MODEL_ARCHITECTURE_UNSUPPORTED } from "@builderforce/model-artifact";
import { adapterBaseName, type ChatErrorAction } from "@seanhogg/builderforce-brain-embedded/chatError";
import { hostModelProvisioner, type ProvisionOutcome } from "../hostBfi/provision";
import { messageOf } from "../shared/messageOf";
import { localRowCopy } from "./localModelLabels";
import { recheckTenantRefusal, tenantModelRefusal } from "./tenantModelRefusal";
import { isUnsupportedTenantModel } from "./tenantModelRows";

export const DOWNLOAD_MODEL_COMMAND = "builderforce.downloadModel";

/** The seam {@link downloadNamedModel} drives (the real provisioner and the editor's warning toast). */
export interface DownloadModelPorts {
  ensureModel(ref: string): Promise<ProvisionOutcome>;
  warn(message: string): void;
  /** Whether `ref` cannot run on this machine (its family, or the memory): refused before any download. */
  isUnsupported?(ref: string): boolean;
}

const livePorts: DownloadModelPorts = {
  isUnsupported: isUnsupportedTenantModel,
  ensureModel: (ref) => hostModelProvisioner.ensureModel(ref),
  warn: (message) => void vscode.window.showWarningMessage(message),
};

/** A provisioner that rejected (rather than answering "failed") is said, never left to escape the button or banner. */
async function ensureOrWarn(ref: string, ports: DownloadModelPorts): Promise<ProvisionOutcome> {
  try {
    return await ports.ensureModel(ref);
  } catch (error) {
    ports.warn(vscode.l10n.t("Could not download {0}: {1}", ref, messageOf(error)));
    return "failed";
  }
}

/** What a person reads for the two verdicts - never the raw `adapter_base_missing: <ref>` sentinel. */
export function downloadModelMessage(action: Pick<ChatErrorAction, "kind" | "model" | "label">): string {
  if (action.kind === "adapter_base_missing") {
    // A base no download here can fetch carries only its name (`label`), and no button: never "Download it".
    return action.model
      ? vscode.l10n.t("The base model {0} this adapter was trained on is not on this device yet. Download it to continue.", action.model)
      : vscode.l10n.t("The base model {0} this adapter was trained on is not on this device, and it cannot be downloaded here. Install it, then try again.", adapterBaseName(action));
  }
  return action.model
    ? vscode.l10n.t("{0} is not downloaded on this device yet. Download it to continue.", action.model)
    : vscode.l10n.t("This model is not downloaded on this device yet. Download it to continue.");
}

/** The chat participant's button for a verdict that names a ref; undefined when there is nothing to download. */
export function downloadModelButton(action: Pick<ChatErrorAction, "model" | "label">): { title: string; command: string; arguments: unknown[] } | undefined {
  return action.model
    ? { title: vscode.l10n.t("Download {0}", action.model), command: DOWNLOAD_MODEL_COMMAND, arguments: [action.model] }
    : undefined;
}

/** The sentence for an outcome the provisioner's progress UI never shows; null when it already said it. */
function downloadOutcomeMessage(outcome: ProvisionOutcome, ref: string): string | null {
  if (outcome === "unavailable") {
    return vscode.l10n.t("This editor cannot download {0} here: on-device models need the desktop engine.", ref);
  }
  if (outcome === "no-fit") return vscode.l10n.t("{0} is not a model this editor knows how to download.", ref);
  return null;
}

/** Download `ref` (a base model ref, or a model's ref) and say so when the host cannot. */
export async function downloadNamedModel(ref: unknown, ports: DownloadModelPorts = livePorts): Promise<ProvisionOutcome | "invalid"> {
  if (typeof ref !== "string" || ref.trim().length === 0) {
    ports.warn(vscode.l10n.t("No model was named to download."));
    return "invalid";
  }
  await recheckTenantRefusal(ref);
  if (ports.isUnsupported?.(ref)) {
    ports.warn(localRowCopy.unsupported(tenantModelRefusal(ref) ?? MODEL_ARCHITECTURE_UNSUPPORTED));
    return "no-fit";
  }
  const outcome = await ensureOrWarn(ref, ports);
  // The engine may have been asked only now, and have refused it: then its reason is known here.
  const refused = outcome === "no-fit" ? tenantModelRefusal(ref) : undefined;
  const message = refused ? localRowCopy.unsupported(refused) : downloadOutcomeMessage(outcome, ref);
  if (message) ports.warn(message);
  return outcome;
}

/** Register {@link DOWNLOAD_MODEL_COMMAND} (the chat participant's button runs it with the ref). */
export function registerDownloadModelCommand(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand(DOWNLOAD_MODEL_COMMAND, (ref?: unknown) => downloadNamedModel(ref)));
}
