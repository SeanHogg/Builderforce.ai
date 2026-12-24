import {
  type AiModelTier,
  type VendorModelEntry,
} from '../types';
import { UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS, currentAnthropicModelId, maxOutputTokensOf, supersededAnthropicModelIds } from '@builderforce/model-catalog';
import { catalogById } from '../../catalogIndex';

/** Default per-turn output budget when the caller didn't set `max_tokens`, capped
 *  so one non-streaming Anthropic call stays inside the vendor timeout budget
 *  (every catalog model supports far more, but the floor is a single coding turn). */
const DEFAULT_MAX_TOKENS = 16_000;
/**
 * Output ceiling for the NON-STREAMING `call()` path. Deliberately conservative:
 * a non-streaming request holds one HTTP response open for the whole generation,
 * so the cap is what keeps a single turn inside `DEFAULT_VENDOR_CALL_TIMEOUT_MS`
 * (25s, 60s premium). Raising it here would not produce longer answers — it would
 * produce 408 timeouts partway through them, which cascade off Anthropic entirely.
 */
const MAX_OUTPUT_TOKENS = 32_000;
/**
 * Output ceiling for the STREAMING `callStream()` path — the model's own 128K
 * per-response maximum (the 1M-context catalog entries cap there; a smaller model's own
 * ceiling — Haiku 4.5's 64K — is applied on top via its request profile).
 *
 * The vendor timeout that forces the conservative non-streaming floor above does
 * NOT apply here: `fetchWithVendorTimeout` bounds the time to RESPONSE HEADERS,
 * and a streaming request returns headers as soon as the first SSE event lands,
 * after which the body drains outside that budget. So the streaming surface can
 * safely carry the full model ceiling — which is the point: a long coding turn on
 * a streaming surface (IDE chat, agent replies) was being truncated at 32K by a
 * limit that only ever existed for the non-streaming timeout.
 */
const MAX_OUTPUT_TOKENS_STREAM = 128_000;

/**
 * Resolve the `max_tokens` this request sends: the caller's value (or the default
 * when absent), floored at 1 and clamped to the SURFACE-appropriate ceiling and, when
 * the model is named, to that model's own per-response maximum. Split out so the
 * streaming-vs-non-streaming boundary is directly unit-testable —
 * `prepareAnthropicRequest` needs live params, this needs a number and a boolean.
 */
export function anthropicOutputCap(requested: number | undefined, stream: boolean, modelId?: string): number {
  const surfaceCeiling = stream ? MAX_OUTPUT_TOKENS_STREAM : MAX_OUTPUT_TOKENS;
  const ceiling = modelId ? Math.min(surfaceCeiling, anthropicRequestProfile(modelId).maxOutputTokens) : surfaceCeiling;
  return Math.min(Math.max(1, requested ?? DEFAULT_MAX_TOKENS), ceiling);
}

// Model ids are the exact Anthropic API strings. THIS CATALOG IS THE ONE PLACE A
// CLAUDE RELEASE IS RECORDED: add the new entry, list the ids it replaces in its
// `supersedes`, and move `flagships` on the module below. Every routing list (the
// coding fallback tail, connected-account seeds, coder recognition, `/v1/models`)
// derives from that — none of them names a Claude version.
//
// SUPERSEDED ids stay in the catalog on purpose. Anthropic keeps a superseded model
// dispatchable for a deprecation window, and dropping the entry the day a successor
// ships is what turns a *routing* problem into an *outage*: `isDispatchableSeed`
// silently filters an unknown id out of the BYO flagship seed, which empties the
// connected-account chain and surfaces as "no configured provider is currently
// usable" — a message that names neither the model nor the provider. Keep the old
// entry, lead with the successor, and let its `supersedes` rewrite any stored pin.
// Retire an entry only once Anthropic actually 404s it.
/**
 * How a model's Messages request must be shaped. The request surface DIFFERS across
 * the Claude line, and every difference is a hard 400 rather than a soft ignore, so
 * it is catalog DATA the translator reads — never an id check inside it.
 *
 *   • `thinkingOff` — what "no extended thinking this turn" is spelled as:
 *       `disabled`      → `{type:'disabled'}` (Haiku 5.5, Sonnet 5, Opus 5, Opus 4.8,
 *                         Haiku 4.5).
 *       `between_tools` → `{type:'between_tools'}`; `disabled` 400s (Sonnet 5.5).
 *       `omit`          → no `thinking` field at all: thinking cannot be turned off and
 *                         `disabled` 400s (Opus 5.5, Fable 5.1). The OFF branch sends
 *                         effort `low` instead (see `prepareAnthropicRequest`).
 *   • `adaptiveThinking` — the model accepts `{type:'adaptive'}` + `output_config.effort`.
 *       Haiku 4.5 does not (budget-only thinking, and `effort` 400s), so it never thinks
 *       through this translator.
 *   • `forcedToolChoice` — `tool_choice` `any`/`tool` is accepted. Opus 5.5, Sonnet 5.5
 *       and Fable 5.1 400 on both; the translator sends `auto` instead.
 *   • `maxOutputTokens` — the model's per-response ceiling, owned by `@builderforce/model-catalog` (`maxOutputTokensOf`), never spelled here.
 *
 * Thinking blocks never round-trip through the gateway's OpenAI-shaped history, so a
 * continuation turn on an always-thinking model carries NO thinking blocks — which the
 * preserved-thinking check accepts (nothing is replayed, so nothing can mismatch).
 */
export interface AnthropicRequestProfile {
  thinkingOff: 'disabled' | 'between_tools' | 'omit';
  adaptiveThinking: boolean;
  forcedToolChoice: boolean;
  maxOutputTokens: number;
}

/** The request shape that is catalog DATA here; the output ceiling is read from model-catalog. */
type RequestShape = Omit<AnthropicRequestProfile, 'maxOutputTokens'>;

interface AnthropicCatalogEntry extends VendorModelEntry {
  request: RequestShape;
}

const CLAUDE_5_PROFILE: RequestShape = { thinkingOff: 'disabled', adaptiveThinking: true, forcedToolChoice: true };
const CLAUDE_5_5_ALWAYS_THINKING_PROFILE: RequestShape = { thinkingOff: 'omit', adaptiveThinking: true, forcedToolChoice: false };
const CODER_CAPABILITIES: VendorModelEntry['capabilities'] = ['tools', 'structured_output', 'vision'];
const HAIKU_4_5_SNAPSHOT = 'claude-haiku-4-5-20251001';

// Each current model's id and `supersedes` list derive from the ONE release table
// (`@builderforce/model-catalog` `ANTHROPIC_RELEASES`) the on-prem runtime reads too, so
// a release is one edit there and both hosts agree on the line.
export const CATALOG: ReadonlyArray<AnthropicCatalogEntry> = [
  { id: currentAnthropicModelId('sonnet'), tier: 'PREMIUM', label: 'Claude Sonnet 5.6 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('sonnet'),
    request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: 'claude-sonnet-5-5', tier: 'PREMIUM', label: 'Claude Sonnet 5.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    request: { thinkingOff: 'between_tools', adaptiveThinking: true, forcedToolChoice: false } },
  { id: currentAnthropicModelId('opus'),   tier: 'ULTRA',   label: 'Claude Opus 5.6 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('opus'),
    request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: currentAnthropicModelId('fable'),  tier: 'ULTRA',   label: 'Claude Fable 5.2 (Anthropic direct)',  brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('fable'),
    request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: currentAnthropicModelId('haiku'),  tier: 'STANDARD', label: 'Claude Haiku 5.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    // The dated Haiku 4.5 snapshot is the spelling this catalog has served (and pins
    // were stored) under; the release table lists its alias, `claude-haiku-4-5`.
    supersedes: [...supersededAnthropicModelIds('haiku'), HAIKU_4_5_SNAPSHOT],
    request: CLAUDE_5_PROFILE },
  { id: 'claude-opus-5-5', tier: 'ULTRA', label: 'Claude Opus 5.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: 'claude-fable-5-1', tier: 'ULTRA', label: 'Claude Fable 5.1 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: HAIKU_4_5_SNAPSHOT, tier: 'STANDARD', label: 'Claude Haiku 4.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    request: { thinkingOff: 'disabled', adaptiveThinking: false, forcedToolChoice: true } },
  { id: 'claude-sonnet-5',   tier: 'PREMIUM', label: 'Claude Sonnet 5 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
  { id: 'claude-opus-5',     tier: 'ULTRA',   label: 'Claude Opus 5 (Anthropic direct)',     brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
  { id: 'claude-opus-4-8',   tier: 'ULTRA',   label: 'Claude Opus 4.8 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
];

const CATALOG_BY_ID = catalogById(CATALOG);

export function tierForAnthropicModel(modelId: string): AiModelTier {
  return CATALOG_BY_ID.get(modelId)?.tier ?? 'PREMIUM';
}

/** The request profile for `modelId`. An id off the catalog (a newer model a connected
 *  account exposes before we list it) gets the strictest shape — `omit` thinking-off and
 *  no forced tool choice — because that spelling is valid on every current model. */
export function anthropicRequestProfile(modelId: string): AnthropicRequestProfile {
  const shape = CATALOG_BY_ID.get(modelId)?.request ?? CLAUDE_5_5_ALWAYS_THINKING_PROFILE;
  return { ...shape, maxOutputTokens: maxOutputTokensOf(modelId) ?? UNLISTED_ANTHROPIC_MAX_OUTPUT_TOKENS };
}
