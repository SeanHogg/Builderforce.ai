/**
 * Whose a tenant model is — THE one rule for "may a span name this model to that workspace"
 * (own-model spec section 4a). One machine store holds every workspace's downloads, and a local
 * pick survives a workspace switch, so a host may run a model the workspace in use does not own:
 * the model runs, but its ref, artifact and trace are never posted to the other workspace.
 *
 * Asked by every emitter: the editor's decode and route spans, and the on-prem runtime's serve span.
 */
import type { LocalCatalogModel } from './catalog.js';

/** `own`: the workspace's; `other`: another workspace's; `unknown`: neither can be shown. Only `own` may be named to it. */
export type TenantModelOwner = 'own' | 'other' | 'unknown';

/**
 * Whether the tenant model `row` describes belongs to the workspace `tenantId`. A row rebuilt from a
 * stored manifest names its owner; a row without one comes from the workspace's own listing. No row
 * (the ref is in no listing or manifest the caller holds), or no workspace to compare with: unknown.
 */
export function tenantModelOwner(row: Pick<LocalCatalogModel, 'source'> | undefined, tenantId: number | undefined): TenantModelOwner {
  if (row?.source.kind !== 'tenant') return 'unknown';
  const owner = row.source.tenantId;
  if (owner === undefined) return 'own';
  if (tenantId === undefined) return 'unknown';
  return owner === tenantId ? 'own' : 'other';
}

/** Why a span of a model that is not the workspace's own is not recorded. Names no id: the log is read in the other workspace. */
export const TENANT_SPAN_WITHHELD: Readonly<Record<Exclude<TenantModelOwner, 'own'>, string>> = {
  other: 'the model was downloaded in another workspace',
  unknown: 'the model could not be shown to belong to this workspace',
};
