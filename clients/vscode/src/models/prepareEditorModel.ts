import { BFI_PREWARM_REF, localFirstApplies } from "@seanhogg/builderforce-brain-embedded";
import { getLocalModelsConfig } from "../gateway/gateway";
import type { HostBfiRuntime } from "../hostBfi/runtime";
import { currentInferenceMode } from "./inferenceModeSetting";
import { allowsAutomaticEngine } from "./localModels";
import { pickedChoice } from "./modelState";

/** Mirror the editor's local route without resolving accounts or provisioning a pack.
 * Only the host knows whether its native port takes precedence over the webview. */
export async function prepareEditorModel(host: Pick<HostBfiRuntime, "native" | "prewarm">): Promise<boolean> {
  const config = getLocalModelsConfig();
  if (!config.enabled) return true;
  const choice = pickedChoice();
  const pinned = choice.model === BFI_PREWARM_REF;
  if (!pinned && (!config.localFirst || !allowsAutomaticEngine(config, "bfi")
    || currentInferenceMode() === "specific" || !localFirstApplies(choice))) return true;
  if (!host.native) return false;
  await host.prewarm?.(pinned);
  return true;
}
