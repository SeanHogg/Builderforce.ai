/**
 * Public model catalog for the marketing `/models` browser.
 *
 * We are the proxy: the browser must NEVER call OpenRouter directly. This module
 * fetches OpenRouter's public models list server-side, normalizes it, and serves
 * it through the canonical read-through cache (L1 isolate Map + L2 KV) so every
 * visitor after the first cache fill is network-free and we keep one shared,
 * invalidatable copy. Pricing is passed through verbatim — our Pro plan proxies
 * these models at the same per-token price OpenRouter charges.
 */

import { isFreeModelId, type ListingTier } from '@builderforce/model-catalog';
import type { Env } from '../../env';
import { getOrSetCached, peekCached, type CacheEnv } from '../../infrastructure/cache/readThroughCache';
import { finiteNumber } from '@seanhogg/builderforce-memory/wire';
import { catalogEntry } from './vendors';
import { reportCaughtError } from '../observability/caughtErrorReporter';

const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const CACHE_KEY = 'openrouter-catalog:v1';
const CACHE_TTL_SECONDS = 60 * 60; // 1h — the catalog changes slowly.

/** Normalized model record returned to the client. */
export interface CatalogModel {
  id: string;
  name: string;
  provider: string;
  description: string;
  contextLength: number;
  pricing: {
    /** USD per input token. */
    prompt: number;
    /** USD per output token. */
    completion: number;
    request?: number;
    image?: number;
  };
  modality?: string;
  inputModalities?: string[];
  outputModalities?: string[];
  supportedParameters?: string[];
  created?: number;
  tier: ListingTier;
  /** True when this id is in our curated vendor catalog — i.e. the Free/Pro
   *  cascade will actually route it (vs an OpenRouter id we list but don't
   *  serve). Lets the /models page badge "routable on Builderforce" [1305]. */
  routable: boolean;
  /** Which pool routes it, when routable: 'free' (FREE tier) | 'pro' (paid). */
  pool?: 'free' | 'pro';
}

interface OpenRouterModel {
  id: string;
  name?: string;
  description?: string;
  created?: number;
  context_length?: number;
  architecture?: {
    modality?: string;
    input_modalities?: string[];
    output_modalities?: string[];
  };
  pricing?: { prompt?: string; completion?: string; request?: string; image?: string };
  top_provider?: { context_length?: number };
  supported_parameters?: string[];
}

function prettyProvider(slug: string): string {
  return slug
    .split(/[-_]/)
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join('-');
}

function deriveProvider(model: OpenRouterModel): string {
  const name = model.name ?? '';
  const colon = name.indexOf(':');
  if (colon > 0) return name.slice(0, colon).trim();
  const slash = model.id.indexOf('/');
  return slash > 0 ? prettyProvider(model.id.slice(0, slash)) : model.id;
}

// Coerce an OpenRouter pricing string to a finite number (0 when absent/unparseable)
// via the shared `finiteNumber` coercer — the same finite-vs-absent boundary the
// vendor-usage parser uses — so pricing normalization isn't a second re-rolled copy.
const num = (value: string | undefined): number => finiteNumber(value) ?? 0;

function normalize(model: OpenRouterModel): CatalogModel {
  const prompt = num(model.pricing?.prompt);
  const completion = num(model.pricing?.completion);
  const isFree = isFreeModelId(model.id) || (prompt === 0 && completion === 0);
  // Cross-reference against our curated vendor catalog: an entry exists iff the
  // Free/Pro cascade can route this id (the pools are autoRoutableModelsByTier over exactly
  // these entries). entry.tier === 'FREE' → free pool, else the paid pool [1305].
  const entry = catalogEntry(model.id);
  const pool: 'free' | 'pro' | undefined = entry ? (entry.tier === 'FREE' ? 'free' : 'pro') : undefined;
  return {
    id: model.id,
    name: model.name ?? model.id,
    provider: deriveProvider(model),
    description: model.description ?? '',
    contextLength: model.context_length ?? model.top_provider?.context_length ?? 0,
    pricing: {
      prompt,
      completion,
      ...(model.pricing?.request != null ? { request: num(model.pricing.request) } : {}),
      ...(model.pricing?.image != null ? { image: num(model.pricing.image) } : {}),
    },
    ...(model.architecture?.modality ? { modality: model.architecture.modality } : {}),
    ...(model.architecture?.input_modalities ? { inputModalities: model.architecture.input_modalities } : {}),
    ...(model.architecture?.output_modalities ? { outputModalities: model.architecture.output_modalities } : {}),
    ...(model.supported_parameters ? { supportedParameters: model.supported_parameters } : {}),
    ...(model.created != null ? { created: model.created } : {}),
    tier: isFree ? 'FREE' : 'STANDARD',
    routable: entry !== null,
    ...(pool ? { pool } : {}),
  };
}

async function loadFromOpenRouter(env: Env): Promise<CatalogModel[]> {
  // The /models endpoint is public, but send the key when present so we stay on
  // our authenticated rate-limit bucket rather than the anonymous one.
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (env.OPENROUTER_API_KEY) headers['Authorization'] = `Bearer ${env.OPENROUTER_API_KEY}`;

  const res = await fetch(OPENROUTER_MODELS_URL, { headers });
  if (!res.ok) throw new Error(`OpenRouter models request failed (${res.status})`);
  const json = (await res.json()) as { data?: OpenRouterModel[] };
  const list = Array.isArray(json.data) ? json.data : [];
  return list.map(normalize);
}

/**
 * Read-through cached catalog. Returns `[]` (never throws) on upstream failure
 * so the page can still render our own Free/Pro records.
 */
export async function getCatalogCached(env: Env): Promise<CatalogModel[]> {
  try {
    return await getOrSetCached(env, CACHE_KEY, () => loadFromOpenRouter(env), {
      kvTtlSeconds: CACHE_TTL_SECONDS,
    });
  } catch (error) {
    // An outage is visible: every row written while the catalog is down is flagged
    // `cost_source = 'unpriced'` (usageCostSource.ts), and this is where it is reported.
    reportCaughtError(error, { source: 'application/llm/modelCatalog.ts', operation: 'getCatalogCached' });
    return [];
  }
}

/** The `supported_parameters` entry OpenRouter lists for a model that accepts its
 *  unified `reasoning: { effort }` field. */
const OPENROUTER_REASONING_PARAM = 'reasoning';

/** Slugs in a catalog that accept OpenRouter's `reasoning` field (cost PRD D4). PURE. */
export function openRouterReasoningSlugs(catalog: readonly CatalogModel[]): ReadonlySet<string> {
  return new Set(catalog.filter((m) => m.supportedParameters?.includes(OPENROUTER_REASONING_PARAM)).map((m) => m.id));
}

const reasoningSlugMemo = new WeakMap<readonly CatalogModel[], ReadonlySet<string>>();

/**
 * The reasoning-capable OpenRouter slugs from the catalog ALREADY CACHED — a peek, never
 * a fetch, because it is read on the dispatch path and a cold catalog must not put an
 * OpenRouter round-trip in front of a completion. Cold/unreadable → `undefined`, which
 * the reasoning mapping reads as "no OpenRouter hop is known to support it" (send
 * nothing — today's behaviour). The set is memoised per cached array.
 */
export async function peekOpenRouterReasoningSlugs(env: CacheEnv): Promise<ReadonlySet<string> | undefined> {
  try {
    const catalog = await peekCached<CatalogModel[]>(env, CACHE_KEY);
    if (!Array.isArray(catalog) || catalog.length === 0) return undefined;
    let slugs = reasoningSlugMemo.get(catalog);
    if (!slugs) {
      slugs = openRouterReasoningSlugs(catalog);
      reasoningSlugMemo.set(catalog, slugs);
    }
    return slugs;
  } catch (error) {
    reportCaughtError(error, { source: 'application/llm/modelCatalog.ts', operation: 'peekOpenRouterReasoningSlugs' });
    return undefined;
  }
}
