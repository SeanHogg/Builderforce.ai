/**
 * Facts the ledger lifts out of a caller-supplied usage row / metadata blob into real
 * columns — chat attribution, memory effect, the BYO provider stamp. Carved out of
 * `usageLedger`.
 */
import { providerForVendor } from './llmProviderCatalog';
import type { UsageSavings } from './usageRowTypes';

/** Map internal gateway vendor ids to the stable provider ids shown in the BYO
 * integrations UI. */
export function normalizeByoProvider(vendor: string): string {
  // DERIVED, not hand-listed. The old map was a second copy of `byoVendorIdFor`'s
  // inverse and had already drifted from it: `xai-oauth` was missing entirely, so a
  // SuperGrok-funded row was stamped `xai-oauth`, matched no `provider-keys` row, and
  // silently dropped out of the tenant's own integration breakdown. Deriving it from
  // the one catalog means a new provider — or a new OAuth vendor alias — is picked up
  // without a second edit nobody remembers to make.
  //
  // This is provider-level BY DESIGN and it is not the lossy part it used to be:
  // "subscription-funded vs key-funded" is now recoverable from
  // `llm_usage_log.byo_credential_id` → the credential row's `auth_type` (0953),
  // which also survives the case this string cannot express — the same account
  // rotating its key. Overloading one denormalized column to carry both would lose
  // the account identity the moment a key is rotated.
  return providerForVendor(vendor) ?? vendor;
}

/**
 * THE `byoProvider` stamp of a usage row: the normalized provider that served a call the
 * tenant funded with its own key, `null` for a platform-funded call. Every writer of a row
 * derives the column from the proxy result through this, never by inlining the ternary.
 */
export function byoProviderStamp(result: { byoFunded?: boolean; resolvedVendor?: string | null }): string | null {
  return result.byoFunded && result.resolvedVendor ? normalizeByoProvider(result.resolvedVendor) : null;
}

/**
 * Who produced a usage row. Exactly one of the agent dimensions is set in
 * practice:
 *   • agentHostId      → a self-hosted (on-prem) agent host's gateway call.
 *   • cloudAgentRef    → a cloud agent run (ide_agents.id, or null for the
 *                        gateway-default bucket) — paired with executionId.
 *   • (all null)       → a web/SDK/browser call, i.e. not agent-attributed.
 */
/** The chat mode a conversation can be in. Mirrors `brain_chats.mode` (0409);
 *  anything else is recorded as no mode rather than guessed at. */
const CHAT_MODES = new Set(['chat', 'work']);

/**
 * Chat attribution lifted out of the caller-supplied metadata blob.
 *
 * Producers put `{ chatId, mode }` in metadata (brain-embedded's `brainRunStore`
 * writes it); the ledger promotes it to real columns so a per-chat or per-mode
 * spend report is an indexed read. Deliberately forgiving: a metadata blob with
 * no chat, a non-numeric chatId, or an unrecognised mode yields nulls, which is
 * exactly what the old JSON scan produced — the difference is that a row WITH a
 * chat can no longer be missed because its metadata was shaped unexpectedly.
 */
export function readChatAttribution(metadata: Record<string, unknown> | null | undefined): {
  chatId: number | null;
  chatMode: 'chat' | 'work' | null;
} {
  if (!metadata || typeof metadata !== 'object') return { chatId: null, chatMode: null };
  const rawId = (metadata as { chatId?: unknown }).chatId;
  const parsedId =
    typeof rawId === 'number' ? rawId
    : typeof rawId === 'string' && /^[0-9]+$/.test(rawId) ? Number(rawId)
    : null;
  const rawMode = (metadata as { mode?: unknown }).mode;
  const mode = typeof rawMode === 'string' && CHAT_MODES.has(rawMode) ? (rawMode as 'chat' | 'work') : null;
  return {
    chatId: parsedId !== null && Number.isSafeInteger(parsedId) && parsedId > 0 ? parsedId : null,
    chatMode: mode,
  };
}

/**
 * The run loop's per-call memory figures, lifted out of the caller-supplied metadata —
 * the same forgiving promotion `readChatAttribution` does for the chat: anything absent,
 * non-numeric or negative reads as nothing.
 */
export function readMemoryEffect(metadata: Record<string, unknown> | null | undefined): UsageSavings | null {
  const m = metadata && typeof metadata === 'object' ? (metadata as { memory?: unknown }).memory : null;
  if (!m || typeof m !== 'object') return null;
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
  const trimmed = num((m as { trimmedTokens?: unknown }).trimmedTokens);
  const recall = num((m as { recallTokens?: unknown }).recallTokens);
  if (trimmed === 0 && recall === 0) return null;
  // Both are character estimates — the loop never sees the provider's tokenizer.
  return { savedPromptTokens: trimmed, recallPromptTokens: recall, estimated: true };
}
