/**
 * Whether one of the tenant's own models can run on this machine: the SAME `localModelFit` every catalog row goes
 * through, over the extension host's device record. Free of `vscode`.
 */
import { localArchitectureRefusal, localModelFit, type LocalCatalogModel, type LocalDeviceSupport, type LocalModelFit } from "@seanhogg/builderforce-local-inference";

/** How the extension host's bfi engine can hold `row`; undefined for a model another engine runs. */
export function hostModelFit(row: LocalCatalogModel, support: LocalDeviceSupport): LocalModelFit | undefined {
  return row.runtime === "bfi" ? localModelFit(row, support) : undefined;
}

/**
 * The fit of a listed row. The platform's own list of families comes first and needs no engine (`loadable`: injected by
 * tests); then the engine's record decides. Undefined = nobody can say: the row is offered, and the engine answers at load.
 */
export function tenantModelFit(row: LocalCatalogModel, support?: LocalDeviceSupport, loadable?: readonly string[]): LocalModelFit | undefined {
  const reason = localArchitectureRefusal(row, loadable);
  if (reason) return { fits: false, reason };
  return support && hostModelFit(row, support);
}
