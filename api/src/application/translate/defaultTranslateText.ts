/**
 * Default wiring of the `TranslateText` use case: Workers AI model + read-through cache.
 * Lives in the application layer so the route imports no infrastructure.
 */
import type { Env } from '../../env';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { createWorkersAiTranslator } from '../../infrastructure/translate/workersAiTranslator';
import { DEFAULT_VENDOR_CALL_TIMEOUT_MS } from '../llm/vendors/types/transport';
import { createTranslateText, type TranslateText } from './translateText';

/** Concurrent requests share one model call, which spends the account's Workers AI quota. A chosen number:
 *  this call has no timeout of its own, so it borrows the default one of the other model calls. */
const TRANSLATE_WAIT_MS = DEFAULT_VENDOR_CALL_TIMEOUT_MS;

export function createDefaultTranslateText(env: Env): TranslateText {
  return createTranslateText({
    model: createWorkersAiTranslator(env),
    cache: (key, loader, ttl) => getOrSetCached(env, key, loader, { kvTtlSeconds: ttl, waitMs: TRANSLATE_WAIT_MS }),
  });
}
