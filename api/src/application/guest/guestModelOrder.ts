import { inferShape, isQualityCriticalUseCase } from '../llm/poolRouting';
import type { ChatCompletionRequest } from '../llm/proxyTypes';
import { applyExcludedModels } from '../llm/requestFit';
import { catalogEntry } from '../llm/vendors';
import { RECOGNIZED_CODER_MODELS } from '../llm/modelPool';

// Spread requests across equally capable drivers BEFORE the free cap. The existing chain
// then skips cooled models/vendors and fills vacant slots from the rest of the fitted pool.
export function guestModelOrder(pool: readonly string[], body: ChatCompletionRequest, random: () => number): readonly string[] {
  if (isQualityCriticalUseCase(typeof body.useCase === 'string' ? body.useCase : undefined)) return pool;
  const shape = inferShape(body);
  const available = new Set(applyExcludedModels([...pool], body.excludeModels));
  const drivers: string[] = [];
  const reserve: string[] = [];
  const lastResort: string[] = [];
  for (const model of pool) {
    // A soft exclusion can still answer when all other candidates are on cooldown.
    if (!available.has(model)) { lastResort.push(model); continue; }
    const entry = catalogEntry(model);
    const caps = entry?.capabilities;
    // Prefer explicit endpoint support over inferred family capabilities. Keep the
    // original order for less certain matches so a sparse catalog never empties a turn.
    const fits = entry?.tier === 'FREE'
      && (!shape.hasTools || (RECOGNIZED_CODER_MODELS.has(model) && caps?.includes('tools')))
      && (!shape.hasVision || caps?.includes('vision'))
      && (!shape.hasOcr || caps?.includes('ocr'))
      && (!shape.hasStructuredOutput || caps?.includes('structured_output'));
    (fits ? drivers : reserve).push(model);
  }
  const start = drivers.length > 1 ? Math.floor(random() * drivers.length) : 0;
  return [...drivers.slice(start), ...drivers.slice(0, start), ...reserve, ...lastResort];
}
