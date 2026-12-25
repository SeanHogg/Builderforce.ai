/**
 * The vendor-registry primitive shared by every media surface (image, video).
 *
 * A media registry is ONE ordered list of vendor modules; everything else —
 * the by-id map, the `<vendor>/` prefixes, which vendors have credentials,
 * the tier of a model, and the interleaved pools the cascade walks — is derived
 * from that list here, once. The image and video registries each instantiate it
 * with their own modules and add only what is genuinely theirs (dispatch). The
 * cascade-exhausted error here is also read by the embeddings registry.
 */

import type { ModelTier } from '@builderforce/model-catalog';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { parseVendorPrefixFrom } from './vendorPrefix';
import { VendorRetryableError } from './vendors/types/errors';

export interface MediaModelEntry {
  id: string;
  label: string;
  brand: string;
  tier: ModelTier;
}

/** The registry-facing half of a vendor module; each surface extends it with
 *  its own generate/start/poll methods. */
export interface MediaVendorModuleBase<Id extends string, Env> {
  id: Id;
  catalog: ReadonlyArray<MediaModelEntry>;
  apiKeyFrom(env: Env): string | null;
  tierFor(modelId: string): ModelTier;
}

/**
 * Thrown when every candidate in a media (image, embeddings) cascade fails. Carries the structured `attempts[]` so the
 * caller can surface per-vendor failure detail in its error envelope. Each surface subclasses it for its name.
 */
export class MediaCascadeExhaustedError<A extends { vendor: string; model: string; status: number }> extends Error {
  constructor(surface: string, public readonly attempts: ReadonlyArray<A>, public readonly skippedNoKey: ReadonlyArray<string>) {
    const summary = attempts.map((a) => `${a.vendor}/${a.model}=${a.status}`).join(', ');
    const noKey = skippedNoKey.length > 0 ? ` (skipped no-key: ${skippedNoKey.join(', ')})` : '';
    super(`${surface} vendor cascade exhausted (${attempts.length} attempts: ${summary})${noKey}`);
  }
}

export interface MediaDispatchAttempt<Id extends string = string> {
  model: string;
  vendor: Id;
  status: number;
  error: string;
}

/**
 * Walk a media surface's candidates in order: a vendor with no bound key is skipped and named, a
 * retryable failure is recorded and advances, a fatal one (400 bad payload) bubbles at once, and
 * `exhausted` builds the surface's own error once nothing is left. The image and embeddings
 * dispatchers both ride it; each keeps its own candidate order and result fields.
 */
export async function walkMediaCascade<C extends { vendor: string; model: string }, R>(args: {
  /** The directory that owns the cascade (`imageVendors`), for the failover log line. */
  surface: string;
  operation: string;
  /** What the log says happens next, e.g. `failing over`. */
  advancing: string;
  candidates: readonly C[];
  apiKeyOf(vendor: C['vendor']): string | null;
  call(candidate: C, apiKey: string): Promise<R>;
  exhausted(attempts: Array<MediaDispatchAttempt<C['vendor']>>, skippedNoKey: string[]): Error;
}): Promise<{ result: R; used: C; attempts: Array<MediaDispatchAttempt<C['vendor']>> }> {
  const { surface, candidates } = args;
  const attempts: Array<MediaDispatchAttempt<C['vendor']>> = [];
  const skippedNoKey: string[] = [];
  for (const candidate of candidates) {
    const { vendor, model }: { vendor: C['vendor']; model: string } = candidate;
    const apiKey = args.apiKeyOf(vendor);
    if (!apiKey) {
      skippedNoKey.push(`${vendor}:${model}`);
      continue;
    }
    try {
      return { result: await args.call(candidate, apiKey), used: candidate, attempts };
    } catch (err) {
      if (!(err instanceof VendorRetryableError)) throw err;
      attempts.push({ model, vendor, status: err.status, error: err.message });
      reportCaughtError(err, { source: `application/llm/${surface}/registry.ts`, operation: args.operation, level: 'warning', context: { logMessage: `[${surface}] ${vendor}/${model} returned ${err.status}; ${args.advancing} (${attempts.length}/${candidates.length} failed)` } });
    }
  }
  throw args.exhausted(attempts, skippedNoKey);
}

interface MediaVendorRegistry<Id extends string, Env, M extends MediaVendorModuleBase<Id, Env>> {
  /** Every vendor id, in priority order. */
  ids(): Id[];
  module(id: Id): M;
  /** Parse `<vendor>/<model>`; null for a bare id. */
  parsePrefix(modelId: string): { vendor: Id; modelId: string } | null;
  /** The vendor that owns a (prefixed or bare) model id. */
  vendorFor(modelId: string): Id;
  /** Vendor + the vendor-native (un-prefixed) model id. */
  resolve(modelId: string): { vendorId: Id; vendorModel: string };
  keyBound(env: Env, vendor: Id): boolean;
  anyBound(env: Env): boolean;
  tierFor(modelId: string): ModelTier;
  /**
   * Catalog ids of the given tiers, VENDOR-PREFIXED and INTERLEAVED across
   * vendors: round 1 takes each vendor's first model in priority order, round 2
   * each vendor's second, and so on. Prefixed so dispatch never resolves a model
   * by an ambiguous bare id; interleaved so a small free-attempt budget reaches
   * several VENDORS instead of spending itself on one vendor's outage.
   */
  modelsByTierPrefixed(...tiers: ModelTier[]): string[];
}

export function createMediaVendorRegistry<Id extends string, Env, M extends MediaVendorModuleBase<Id, Env>>(
  modules: ReadonlyArray<M>,
  defaultVendor: Id,
): MediaVendorRegistry<Id, Env, M> {
  const byId = new Map<Id, M>(modules.map((m) => [m.id, m]));
  const ownerOf = new Map<string, Id>();
  for (const mod of modules) for (const entry of mod.catalog) ownerOf.set(entry.id, mod.id);

  const prefixes = modules.map((mod) => ({ prefix: `${mod.id}/`, vendor: mod.id }));
  const parsePrefix = (modelId: string): { vendor: Id; modelId: string } | null => parseVendorPrefixFrom(modelId, prefixes);
  const vendorFor = (modelId: string): Id => parsePrefix(modelId)?.vendor ?? ownerOf.get(modelId) ?? defaultVendor;
  const resolve = (modelId: string): { vendorId: Id; vendorModel: string } => {
    const prefix = parsePrefix(modelId);
    return prefix ? { vendorId: prefix.vendor, vendorModel: prefix.modelId } : { vendorId: vendorFor(modelId), vendorModel: modelId };
  };
  const module = (id: Id): M => {
    const mod = byId.get(id);
    if (!mod) throw new Error(`Unknown media vendor: ${id}`);
    return mod;
  };

  return {
    ids: () => modules.map((m) => m.id),
    module,
    parsePrefix,
    vendorFor,
    resolve,
    keyBound: (env, vendor) => !!module(vendor).apiKeyFrom(env),
    anyBound: (env) => modules.some((m) => !!m.apiKeyFrom(env)),
    tierFor: (modelId) => {
      const { vendorId, vendorModel } = resolve(modelId);
      return module(vendorId).tierFor(vendorModel);
    },
    modelsByTierPrefixed: (...tiers) => {
      const wanted = new Set(tiers);
      const perVendor = modules.map((mod) => mod.catalog.filter((m) => wanted.has(m.tier)).map((m) => `${mod.id}/${m.id}`));
      const rounds = Math.max(0, ...perVendor.map((ids) => ids.length));
      const out: string[] = [];
      for (let round = 0; round < rounds; round++) {
        for (const ids of perVendor) {
          const id = ids[round];
          if (id) out.push(id);
        }
      }
      return out;
    },
  };
}
