/**
 * OpenRouter CONNECTIONS (migration 0382) — a tenant's named OpenRouter model sets.
 *
 * WHY THIS IS NOT JUST ANOTHER BYO PROVIDER. `tenantProviderKeyService` models one credential
 * per PROVIDER, and each connected provider contributes exactly ONE implicit frontier flagship
 * (`modelPool.BYO_FRONTIER_FLAGSHIPS`). That shape is right for Anthropic or Meta — you connect
 * an account, we know which model to lead with. It is structurally wrong for OpenRouter, whose
 * entire value is the long tail of ids behind one endpoint: "connect OpenRouter" says nothing
 * about WHICH models the tenant wants their agents to run.
 *
 * So a connection is a LABEL + 1..N model ids, and a tenant may hold several ("Cheap coders"
 * above a connected Anthropic account, "Frontier" below it). The label is the unit an operator
 * orders in the precedence list; see `byoPrecedence.ts`, which stamps this table's `priority`
 * and the provider table's out of ONE integer space so the two interleave.
 *
 * THE KEY IS OPTIONAL, and the two cases bill differently — this module is where that
 * distinction is defined, because everything downstream (routing, metering, the UI copy) reads
 * it from here:
 *   • `hasKey` → the tenant's OWN OpenRouter account pays for the tokens. The gateway
 *     dispatches those ids on that key (threaded to the vendor as
 *     `VendorEnv.OPENROUTER_MODEL_KEYS`), so the usage row is `byo` and carries no token cost.
 *   • no key   → the request rides Builderforce's metered OpenRouter key and is priced from
 *     the catalog like any other pool model.
 * In BOTH cases WE route, fail over and meter the turn; the AI-credit debit (`chargeFor`) decides what that costs. "Who pays for the
 * tokens" and "who charges for the routing" are separate questions.
 *
 * THIS MODULE IS NOW A BARREL:
 *   • `openRouterConnectionModels` — pure model-set rules + the connection shape
 *   • `openRouterConnectionStore`  — cached list, key map, delete, invalidate, precedence
 *   • `upsertOpenRouterConnection` — validated create/update
 *   • `openRouterConnectionUsage`  — per-connection usage strip
 */
export {
  MAX_MODELS_PER_CONNECTION,
  MAX_CONNECTIONS_PER_TENANT,
  connectionModelRef,
  bareModelId,
  connectionModelWindows,
  connectionModelRefs,
  keyedConnectionModelRefs,
  connectionOwnerOf,
  demoteAlertedConnections,
  type OpenRouterConnection,
} from './openRouterConnectionModels';
export {
  listOpenRouterConnections,
  resolveOpenRouterConnectionKeys,
  deleteOpenRouterConnection,
  invalidateOpenRouterConnections,
  setOpenRouterConnectionPriority,
} from './openRouterConnectionStore';
export { upsertOpenRouterConnection } from './upsertOpenRouterConnection';
export {
  USAGE_WINDOW_DAYS,
  attributeUsageToConnections,
  openRouterConnectionUsage,
  type OpenRouterConnectionUsage,
} from './openRouterConnectionUsage';
