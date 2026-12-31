/** Why a tenant model cannot run on this machine: as the fit said it when the rows were last read, or as the engine said since. Free of `vscode`. */
import { MODEL_ARCHITECTURE_UNSUPPORTED } from "@builderforce/model-artifact";
import type { LocalModel, LocalModelUnfit } from "@seanhogg/builderforce-local-inference";
import { refreshTenantModelsForPicker } from "./refreshTenantModels";
import { isUnsupportedTenantModel, tenantLocalModels } from "./tenantModelRows";

/** What the engine refused since a list was published, by that list: each published answer is a new list, so a mark ends with it. */
const refusedSince = new WeakMap<readonly LocalModel[], Map<string, LocalModelUnfit>>();

const listedRefusal = (ref: string): LocalModelUnfit | undefined =>
  isUnsupportedTenantModel(ref) ? (tenantLocalModels().find((model) => model.ref === ref)?.reason ?? MODEL_ARCHITECTURE_UNSUPPORTED) : undefined;

/** The fit's code for a tenant model that cannot run here; undefined for one that may, and for any other model. */
export function tenantModelRefusal(ref: string): LocalModelUnfit | undefined {
  return refusedSince.get(tenantLocalModels())?.get(ref) ?? listedRefusal(ref);
}

/** The engine just refused `ref`: list the models again, and keep its reason where that listing fails or has none. */
export async function tenantModelRefused(ref: string, reason: LocalModelUnfit): Promise<void> {
  await refreshTenantModelsForPicker();
  const models = tenantLocalModels();
  if (!models.some((model) => model.ref === ref)) return;
  const refused = refusedSince.get(models) ?? new Map<string, LocalModelUnfit>();
  refusedSince.set(models, refused.set(ref, reason));
}

/**
 * Before a person's pick or download of `ref` is refused: a family stays refused, but memory and the GPU may have changed
 * (a setting, another program), so the models are listed again, once and within the budget. A reason only the engine gave is
 * dropped: the download that follows asks it again.
 */
export async function recheckTenantRefusal(ref: string): Promise<void> {
  refusedSince.get(tenantLocalModels())?.delete(ref);
  const listed = listedRefusal(ref);
  if (listed && listed !== MODEL_ARCHITECTURE_UNSUPPORTED) await refreshTenantModelsForPicker();
}
