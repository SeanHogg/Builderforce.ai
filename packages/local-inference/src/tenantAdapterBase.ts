/**
 * A tenant LoRA adapter and the GGUF it applies over (own-model spec section 4, "Serve").
 *
 * The base is resolved EXACTLY as `bfi` resolves it (`bfi-runtime` `store/tenant.rs`
 * `adapter_model` over `manifest.rs` `base_artifact`), in the same order and with no other
 * fallback:
 *
 *  1. the artifact named by `adapterOf`, else by `base.artifactId` (the listing's
 *     `baseArtifactId`): it must be one of the tenant's GGUF artifacts. A named artifact that
 *     is not one is no base: the hub repo is NOT tried in its place.
 *  2. else `base.hfRepo` (the listing's `baseHfRepo`): a pulled GGUF of that repo or of its
 *     `-GGUF` twin, case-insensitive. `bfi` matches the store folder `<owner>--<repo>[-gguf]`;
 *     this host keeps catalog `hf-file` files FLAT in the store, so here it is the first
 *     static catalog `hf-file` GGUF row (catalog order) whose `repo` equals `<hfRepo>` or
 *     `<hfRepo>-GGUF`, case-insensitive. Whether it is pulled is the store's `status`.
 *  3. else there is no base, and the adapter has no local row.
 *
 * Pure: listings and catalog rows in, the base out.
 */

import { adapterBaseRef } from '@builderforce/model-artifact';
import type { LocalCatalogModel } from './catalog.js';
import type { TenantArtifactListing } from './tenantCatalog.js';

/**
 * The adapter's weights and config file names (bfi's `ADAPTER_WEIGHTS_FILE` / `ADAPTER_CONFIG_FILE`). They sit
 * side by side, at the artifact's root or in one folder of it; `tenantCatalog.ts` picks the weights, and the
 * config is read beside them.
 */
export const TENANT_ADAPTER_WEIGHTS_FILE = 'adapter_model.safetensors';
export const TENANT_ADAPTER_CONFIG_FILE = 'adapter_config.json';

/**
 * The typed refusal of an adapter whose base GGUF is not downloaded. The message is
 * `adapter_base_missing: <base ref>`, so a UI can offer to download that ref.
 */
export const TENANT_ADAPTER_BASE_MISSING = 'adapter_base_missing';

/** The typed refusal of an adapter trained for another architecture than its base declares. */
export const TENANT_ADAPTER_ARCHITECTURE_MISMATCH = 'adapter_architecture_mismatch';

/** The `-GGUF` twin suffixes bfi accepts (`GGUF_REPO_SUFFIXES`). */
const GGUF_REPO_SUFFIXES = ['', '-gguf'] as const;

/** Where an adapter's base comes from: one of the tenant's artifacts, or a catalog row. */
export type TenantAdapterBase =
  | { kind: 'tenant'; listing: TenantArtifactListing }
  | { kind: 'catalog'; row: LocalCatalogModel };

/** The adapter's base, in bfi's order; null when there is none (the adapter gets no row). */
export function resolveTenantAdapterBase(
  adapter: TenantArtifactListing,
  byId: ReadonlyMap<string, TenantArtifactListing>,
  catalog: readonly LocalCatalogModel[],
): TenantAdapterBase | null {
  const named = adapterBaseRef(adapter);
  if (!named) return null;
  if ('artifactId' in named) {
    const listing = byId.get(named.artifactId);
    return listing && listing.format === 'gguf' ? { kind: 'tenant', listing } : null;
  }
  const row = catalogGgufOfHubRepo(named.hfRepo, catalog);
  return row ? { kind: 'catalog', row } : null;
}

/**
 * The first static catalog `hf-file` GGUF row (catalog order) pulled from hub repo `repo` or
 * its `-GGUF` twin, case-insensitive: this host's reading of bfi's `pulled_gguf` match.
 */
export function catalogGgufOfHubRepo(repo: string, catalog: readonly LocalCatalogModel[]): LocalCatalogModel | undefined {
  const lower = repo.toLowerCase();
  if (!lower) return undefined;
  const wanted = GGUF_REPO_SUFFIXES.map((suffix) => `${lower}${suffix}`);
  return catalog.find(
    (r) => r.runtime === 'bfi' && r.format === 'gguf' && r.source.kind === 'hf-file' && wanted.includes(r.source.repo.toLowerCase()),
  );
}

/** What an adapter row carries about its base (its `tenant` source), or undefined for any other row. */
export interface TenantAdapterSource {
  /** The local ref of the base row the engine loads. */
  baseRef: string;
  /** The architecture the adapter was trained for, when its listing records it. */
  architecture?: string;
  /** The base's architecture, when its listing records it (a catalog base records none). */
  baseArchitecture?: string;
}

export function tenantAdapterSourceOf(row: LocalCatalogModel): TenantAdapterSource | undefined {
  const source = row.source;
  if (source.kind !== 'tenant' || source.adapterOf === undefined || typeof source.baseRef !== 'string') return undefined;
  return {
    baseRef: source.baseRef,
    ...(source.architecture ? { architecture: source.architecture } : {}),
    ...(source.baseArchitecture ? { baseArchitecture: source.baseArchitecture } : {}),
  };
}

/**
 * The typed refusal of an adapter whose architecture is known on BOTH sides and differs
 * (`adapter_architecture_mismatch: ...`), or undefined. Case-insensitive, as GGUF
 * `general.architecture` values are lower-case and listings may not be.
 */
export function tenantAdapterArchitectureRefusal(row: LocalCatalogModel): string | undefined {
  const adapter = tenantAdapterSourceOf(row);
  if (!adapter?.architecture || !adapter.baseArchitecture) return undefined;
  if (adapter.architecture.toLowerCase() === adapter.baseArchitecture.toLowerCase()) return undefined;
  return `${TENANT_ADAPTER_ARCHITECTURE_MISMATCH}: ${row.ref} is for ${adapter.architecture}, its base ${adapter.baseRef} is ${adapter.baseArchitecture}`;
}
