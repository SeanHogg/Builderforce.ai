import { readOrDegrade, START_READ_BUDGET_MS } from "../shared/degradedRead";
import { installedTenantModelRows, type TenantModelRows } from "./tenantModelRows";

/**
 * Re-read the tenant's own models before the model picker lists them (one published since the
 * last read shows up), but never hold the picker on the network: past `budgetMs` (the run's
 * {@link START_READ_BUDGET_MS}) the picker opens on the last list and the read lands later.
 * The rows are THE installed instance (`installedTenantModelRows`), whose refresh also re-reads the host.
 */
export function refreshTenantModelsForPicker(
  budgetMs = START_READ_BUDGET_MS,
  log?: (line: string) => void,
  rows: Pick<TenantModelRows, "refresh"> | undefined = installedTenantModelRows(),
): Promise<void> {
  if (!rows) return Promise.resolve();
  return readOrDegrade("tenant models", async () => void (await rows.refresh(true)), budgetMs, undefined, "the picker lists the last tenant models", log);
}
