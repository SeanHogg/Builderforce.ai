import { inferShape, isQualityCriticalUseCase } from '../llm/poolRouting';
import type { ChatCompletionRequest } from '../llm/proxyTypes';
import { applyExcludedModels } from '../llm/requestFit';
import { catalogEntry, vendorForModel, vendorKeyBound, type VendorEnv } from '../llm/vendors';
import { COOLDOWN_PREFETCH_LIMIT, RECOGNIZED_CODER_MODELS } from '../llm/modelPool';
import { buildCooldownPredicate } from '../llm/cascadeComposer';

/** Keep cooled models in the seed for the gateway's all-cooled recovery path. */
export function diversifyGuestRoute(seed: readonly string[], readyCount: number, cooledModels: Set<string>, cooledVendors: Set<string>): readonly string[] {
  const unavailable = buildCooldownPredicate({ cooledModels, cooledVendors, vendorOf: vendorForModel });
  const ready = seed.slice(0, Math.min(readyCount, COOLDOWN_PREFETCH_LIMIT)).filter(model => !unavailable(model));
  const lead = ready[0];
  if (!lead) return seed;
  const vendor = vendorForModel(lead);
  const alternate = ready.find(model => vendorForModel(model) !== vendor);
  if (!alternate || alternate === ready[1]) return seed;
  return [lead, alternate, ...seed.filter(model => model !== lead && model !== alternate)];
}

// Spread requests across equally capable drivers BEFORE the free cap. The existing chain
// then skips cooled models/vendors and fills vacant slots from the rest of the fitted pool.
export function guestModelOrder(pool: readonly string[], body: ChatCompletionRequest, random: () => number): readonly string[] {
  return guestPool(pool, body, random).seed;
}

export function guestPool(pool: readonly string[], body: ChatCompletionRequest, random: () => number, env?: VendorEnv) {
  if (isQualityCriticalUseCase(typeof body.useCase === 'string' ? body.useCase : undefined)) return { seed: pool, readyCount: 0 };
  const shape = inferShape(body);
  const available = new Set(applyExcludedModels([...pool], body.excludeModels));
  const drivers: string[] = [];
  const capable: string[] = [];
  const reserve: string[] = [];
  const lastResort: string[] = [];
  for (const model of pool) {
    if (env && !vendorKeyBound(env, vendorForModel(model))) continue;
    // A soft exclusion can still answer when all other candidates are on cooldown.
    if (!available.has(model)) { lastResort.push(model); continue; }
    const entry = catalogEntry(model);
    const caps = entry?.capabilities;
    // Prefer explicit endpoint support over inferred family capabilities. Keep the
    // original order for less certain matches so a sparse catalog never empties a turn.
    const fits = entry?.tier === 'FREE'
      && (!shape.hasTools || caps?.includes('tools'))
      && (!shape.hasVision || caps?.includes('vision'))
      && (!shape.hasOcr || caps?.includes('ocr'))
      && (!shape.hasStructuredOutput || caps?.includes('structured_output'));
    if (!fits) reserve.push(model);
    else if (shape.hasTools && !RECOGNIZED_CODER_MODELS.has(model)) capable.push(model);
    else drivers.push(model);
  }
  const start = drivers.length > 1 ? Math.floor(random() * drivers.length) : 0;
  const ready = [...drivers.slice(start), ...drivers.slice(0, start), ...capable];
  return { seed: [...ready, ...reserve, ...lastResort], readyCount: ready.length };
}
