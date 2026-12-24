/**
 * The journey TRACE a tenant model's own-model span rides (own-model spec section 4a): the
 * artifact's own trace id, copied onto its catalog row's source at listing
 * (`tenantCatalogRows`, the store's sidecar row), so a serve or route span joins the dataset,
 * train, artifact and eval spans of the same model. A row with none — an artifact registered
 * before traces, or no row at all — gets a fresh id.
 *
 * ONE rule for every host that serves a tenant row (the editor's host engine, the on-prem
 * runtime). A fresh id is the ONE minter's (`@builderforce/model-artifact` `randomTraceId`,
 * crypto-random), re-exported here for this package's consumers.
 */

import { randomTraceId } from '@builderforce/model-artifact';
import type { LocalCatalogModel } from './catalog.js';

export { randomTraceId };

/** The trace a tenant row's span rides: the artifact's own, else `mint()` (default {@link randomTraceId}). */
export function tenantRowTraceId(row: Pick<LocalCatalogModel, 'source'> | undefined, mint: () => string = randomTraceId): string {
  const own = row?.source.kind === 'tenant' ? row.source.traceId : undefined;
  return own ?? mint();
}
