import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { toAnthropic } from '@seanhogg/builderforce-mcp';
/**
 * Direct Anthropic (Claude) vendor module — the last-resort reliability FLOOR for
 * cloud CODING runs. Calls Anthropic's native Messages API
 * (`https://api.anthropic.com/v1/messages`) on the operator's `CLAUDE_API_KEY`,
 * NOT an OpenAI-compatible shim — so the coding cascade can fall back to Claude
 * directly when every OpenRouter-routed paid coder is unreachable (OpenRouter
 * outage, key/credit exhausted).
 *
 * Why this exists separately from the `anthropic/claude-sonnet-5` OpenRouter
 * slug already in the coding pool: that one is metered/served through OpenRouter
 * and shares OpenRouter's availability. This module is a vendor-diverse, fully
 * independent path on a dedicated Anthropic key — so an OpenRouter-wide failure
 * still resolves through Anthropic. It is `autoRoute: false`: it never enters the
 * FREE/PRO auto pools or the user-facing model picker; it is reached ONLY via the
 * curated coding fallback chain (`CODING_PREMIUM_FALLBACK_MODELS`) or an explicit
 * pin. Builderforce funds these calls, so they are flagged as paid-overflow and
 * capped per-tenant (see `PAID_OVERFLOW_MODELS` in LlmProxyService).
 *
 * Translation: the whole gateway speaks the OpenAI chat-completions shape, so this
 * module translates OpenAI chat → Anthropic Messages on the way in and Anthropic
 * Messages → an OpenAI chat-completion object on the way out (the `raw` it returns
 * is OpenAI-shaped, so the dispatcher's parser, the empty-200 guard, the cloud
 * turn reader (`readProxyChoice`), and the SDK consumer all work unchanged).
 *
 * Streaming IS implemented (`callStream`): a tenant's connected BYO account is now the
 * PRIMARY path for streaming surfaces too (IDE chat, knowledge authoring, agent replies),
 * so this vendor must stream — otherwise the streaming dispatcher would skip it and the
 * connected account would never serve those. `callStream` translates Anthropic's SSE
 * Messages event stream → OpenAI `chat.completion.chunk` SSE frames (the pure per-event
 * mapper `anthropicEventToOpenAiChunks` is unit-tested), so downstream consumers are
 * unchanged. The non-streaming `call()` remains for tool loops that need the whole turn.
 */

import {
  AUTH_STATUSES,
  CASCADE_STATUSES,
  fetchWithVendorTimeout,
  parseOpenAIResponse,
  throwClassified4xx,
  throwWithUpstreamDiagnostic,
  VendorRetryableError,
  type AiModelTier,
  type VendorCallParams,
  type VendorCallResult,
  type VendorModelEntry,
  type VendorModule,
  type VendorStreamResult,
} from './types';
import { currentAnthropicModelId, supersededAnthropicModelIds } from '@builderforce/model-catalog';
import { ANTHROPIC_OAUTH_BETA, CLAUDE_CODE_SYSTEM_PROMPT } from '../anthropicOAuth';
import { isVolatileContent } from '@seanhogg/builderforce-memory/handoff';
import { lastStableIndex } from '../promptCaching';
import { applySchemaDialect } from '../jsonSchemaSanitize';

const ENDPOINT = 'https://api.anthropic.com/v1/messages';

/**
 * Sentinel the vendor env-resolution encodes a SUBSCRIPTION (OAuth) credential
 * with, so `call()` — which only receives the resolved `apiKey` string, never the
 * env — can tell a subscription bearer token apart from an `sk-ant-…` API key and
 * pick the right auth header. Mirrors the Google OAuth precedent of carrying
 * structured auth inside the apiKey string. An Anthropic API key never starts with
 * this, and an OAuth access token (`sk-ant-oat…`) is prefixed by `apiKeyFrom`. */
const OAUTH_APIKEY_PREFIX = 'oauth:';
/** Anthropic API version header — pinned (the Messages shape we translate to is
 *  stable across this version). */
const ANTHROPIC_VERSION = '2023-06-01';
/** Anthropic returns 529 for "overloaded" — retryable like the 5xx family, but it
 *  is outside the shared `CASCADE_STATUSES` set (which is OpenRouter-shaped). */
const OVERLOADED_STATUS = 529;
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
 *   • `maxOutputTokens` — the model's per-response ceiling (Haiku 4.5 stops at 64K).
 *
 * Thinking blocks never round-trip through the gateway's OpenAI-shaped history, so a
 * continuation turn on an always-thinking model carries NO thinking blocks — which the
 * preserved-thinking check accepts (nothing is replayed, so nothing can mismatch).
 */
interface AnthropicRequestProfile {
  thinkingOff: 'disabled' | 'between_tools' | 'omit';
  adaptiveThinking: boolean;
  forcedToolChoice: boolean;
  maxOutputTokens: number;
}

interface AnthropicCatalogEntry extends VendorModelEntry {
  request: AnthropicRequestProfile;
}

const CLAUDE_5_PROFILE: AnthropicRequestProfile = { thinkingOff: 'disabled', adaptiveThinking: true, forcedToolChoice: true, maxOutputTokens: 128_000 };
const CLAUDE_5_5_ALWAYS_THINKING_PROFILE: AnthropicRequestProfile = { thinkingOff: 'omit', adaptiveThinking: true, forcedToolChoice: false, maxOutputTokens: 128_000 };
const CODER_CAPABILITIES: VendorModelEntry['capabilities'] = ['tools', 'structured_output', 'vision'];
const HAIKU_4_5_SNAPSHOT = 'claude-haiku-4-5-20251001';

// Each current model's id and `supersedes` list derive from the ONE release table
// (`@builderforce/model-catalog` `ANTHROPIC_RELEASES`) the on-prem runtime reads too, so
// a release is one edit there and both hosts agree on the line.
const CATALOG: ReadonlyArray<AnthropicCatalogEntry> = [
  { id: currentAnthropicModelId('sonnet'), tier: 'PREMIUM', label: 'Claude Sonnet 5.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('sonnet'),
    request: { thinkingOff: 'between_tools', adaptiveThinking: true, forcedToolChoice: false, maxOutputTokens: 128_000 } },
  { id: currentAnthropicModelId('opus'),   tier: 'ULTRA',   label: 'Claude Opus 5.5 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('opus'),
    request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: currentAnthropicModelId('fable'),  tier: 'ULTRA',   label: 'Claude Fable 5.1 (Anthropic direct)',  brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    supersedes: supersededAnthropicModelIds('fable'),
    request: CLAUDE_5_5_ALWAYS_THINKING_PROFILE },
  { id: currentAnthropicModelId('haiku'),  tier: 'STANDARD', label: 'Claude Haiku 5.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    // The dated Haiku 4.5 snapshot is the spelling this catalog has served (and pins
    // were stored) under; the release table lists its alias, `claude-haiku-4-5`.
    supersedes: [...supersededAnthropicModelIds('haiku'), HAIKU_4_5_SNAPSHOT],
    request: CLAUDE_5_PROFILE },
  { id: HAIKU_4_5_SNAPSHOT, tier: 'STANDARD', label: 'Claude Haiku 4.5 (Anthropic direct)', brand: 'Anthropic', capabilities: CODER_CAPABILITIES,
    request: { thinkingOff: 'disabled', adaptiveThinking: false, forcedToolChoice: true, maxOutputTokens: 64_000 } },
  { id: 'claude-sonnet-5',   tier: 'PREMIUM', label: 'Claude Sonnet 5 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
  { id: 'claude-opus-5',     tier: 'ULTRA',   label: 'Claude Opus 5 (Anthropic direct)',     brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
  { id: 'claude-opus-4-8',   tier: 'ULTRA',   label: 'Claude Opus 4.8 (Anthropic direct)',   brand: 'Anthropic', capabilities: CODER_CAPABILITIES, request: CLAUDE_5_PROFILE },
];

const CATALOG_BY_ID = new Map(CATALOG.map((m) => [m.id, m]));

function tierForAnthropicModel(modelId: string): AiModelTier {
  return CATALOG_BY_ID.get(modelId)?.tier ?? 'PREMIUM';
}

/** The request profile for `modelId`. An id off the catalog (a newer model a connected
 *  account exposes before we list it) gets the strictest shape — `omit` thinking-off and
 *  no forced tool choice — because that spelling is valid on every current model. */
function anthropicRequestProfile(modelId: string): AnthropicRequestProfile {
  return CATALOG_BY_ID.get(modelId)?.request ?? CLAUDE_5_5_ALWAYS_THINKING_PROFILE;
}

// ---------------------------------------------------------------------------
// OpenAI chat  →  Anthropic Messages  (request translation)
// ---------------------------------------------------------------------------

interface AnthropicBlock { type: string; [k: string]: unknown }
interface AnthropicMessage { role: 'user' | 'assistant'; content: AnthropicBlock[] }

/** A translated block that is a loop's per-turn volatile tail (`@seanhogg/builderforce-memory/handoff`). */
function isVolatileTail(block: AnthropicBlock | undefined): block is AnthropicBlock {
  return block?.type === 'text' && isVolatileContent([block]);
}

/**
 * The history breakpoint, placed on the last STABLE block — before a
 * trailing volatile block — by the same {@link lastStableIndex} rule the OpenRouter placer
 * uses: the last message with a non-volatile block, then that message's last such block.
 * Any block type takes the marker here (tool_result included). Non-destructive: only the
 * marked message and block are cloned.
 */
function markStableHistory(messages: AnthropicMessage[], marker: Record<string, unknown>): AnthropicMessage[] {
  const hasStableBlock = (m: AnthropicMessage) => m.content.some((b) => !isVolatileTail(b));
  const m = lastStableIndex(messages, () => false, hasStableBlock);
  if (m < 0) return [...messages];
  const blocks = messages[m]!.content;
  const b = lastStableIndex(blocks, isVolatileTail, () => true);
  const marked = { ...messages[m]!, content: blocks.map((block, i) => (i === b ? { ...block, cache_control: marker } : block)) };
  return messages.map((msg, i) => (i === m ? marked : msg));
}

/**
 * JSON Schema keywords Anthropic's structured-outputs compiler REJECTS with a 400.
 *
 * Callers speak generic JSON Schema (the gateway's public surface is the OpenAI
 * `response_format: json_schema` shape), which permits numeric/length/array
 * constraints that Anthropic does not implement. Forwarding them verbatim 400s the
 * whole request — e.g. a `{type:'integer', minimum: 1}` property is enough to sink
 * an otherwise-valid call. The official Anthropic SDKs strip these client-side and
 * validate them locally; this translator is that layer for our gateway.
 *
 * Stripping is SAFE: these keywords only narrow an already-valid shape, so the
 * model still returns the right structure — the constraint just stops being
 * machine-enforced. That is strictly better than a 400.
 */
const UNSUPPORTED_SCHEMA_KEYWORDS: readonly string[] = [
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf',
  'minLength', 'maxLength', 'pattern',
  'minItems', 'maxItems', 'uniqueItems',
  'minProperties', 'maxProperties',
];

/**
 * Anthropic's structured-output dialect, declared on the module (`schemaDialect`) so
 * the ONE metadata-driven sanitizer (`jsonSchemaSanitize.applySchemaDialect`) serves it
 * like every other strict vendor. Besides the stripped keywords, Anthropic requires
 * every object node to be CLOSED — `output_config.format.schema: For 'object' type,
 * 'additionalProperties' must be false` (400, 5x through 2026-10-10) whenever a caller's
 * Zod-serialised schema omitted it on a nested object.
 */
export const ANTHROPIC_SCHEMA_DIALECT = { stripKeywords: UNSUPPORTED_SCHEMA_KEYWORDS, closeObjects: true } as const;

/**
 * Rewrite a caller's JSON Schema into Anthropic's dialect: drop
 * {@link UNSUPPORTED_SCHEMA_KEYWORDS} and close every object node, recursively through
 * `properties`, `items`, `anyOf`/`oneOf`/`allOf`, `$defs`/`definitions`. Returns a new
 * object — the caller's schema is never mutated (it may be a shared/frozen constant).
 */
export function sanitizeAnthropicJsonSchema(schema: unknown): unknown {
  return applySchemaDialect(schema, ANTHROPIC_SCHEMA_DIALECT);
}

/** Map an OpenAI `tools[]` entry (or an already-Anthropic-shaped one) to the
 *  Anthropic tool schema. */
function toAnthropicTool(t: unknown): Record<string, unknown> | null {
  const tool = t as { function?: { name?: string; description?: string; parameters?: unknown }; name?: string; input_schema?: unknown } | null;
  if (!tool) return null;
  const fn = tool.function;
  if (fn?.name) {
    return toAnthropic({
      name: fn.name,
      ...(fn.description ? { description: fn.description } : {}),
      inputSchema: fn.parameters ?? { type: 'object', properties: {} },
    });
  }
  // Already Anthropic-shaped (defensive — callers send OpenAI shape).
  if (tool.name) {
    return toAnthropic({ name: tool.name, inputSchema: tool.input_schema || { type: 'object', properties: {} } });
  }
  return null;
}

/** Map OpenAI `tool_choice` to Anthropic's. A model that rejects forced tool use
 *  (`forcedToolChoice: false`) gets `auto` for `required` / a named function — the
 *  tools stay available and the prompt still steers, where `any`/`tool` would 400. */
function toAnthropicToolChoice(tc: unknown, forcedToolChoice: boolean): Record<string, unknown> | undefined {
  if (tc === 'auto' || tc == null) return { type: 'auto' };
  if (tc === 'none') return { type: 'auto' }; // keep tools usable; the model self-selects
  if (!forcedToolChoice) return { type: 'auto' };
  if (tc === 'required' || tc === 'any') return { type: 'any' };
  const obj = tc as { type?: string; function?: { name?: string } };
  if (obj?.type === 'function' && obj.function?.name) return { type: 'tool', name: obj.function.name };
  return { type: 'auto' };
}

/** Convert an OpenAI `content` array part to an Anthropic content block. */
function toAnthropicContentPart(p: unknown): AnthropicBlock {
  const part = p as { type?: string; text?: string; image_url?: { url?: string } | string } | string | null;
  if (typeof part === 'string') return { type: 'text', text: part };
  if (part?.type === 'text') return { type: 'text', text: part.text ?? '' };
  if (part?.type === 'image_url') {
    const url = typeof part.image_url === 'string' ? part.image_url : part.image_url?.url ?? '';
    const dataMatch = /^data:([^;]+);base64,(.*)$/s.exec(url);
    if (dataMatch) return { type: 'image', source: { type: 'base64', media_type: dataMatch[1], data: dataMatch[2] } };
    return { type: 'image', source: { type: 'url', url } };
  }
  return { type: 'text', text: typeof part === 'object' && part !== null ? JSON.stringify(part) : String(part ?? '') };
}

interface AnthropicRequest {
  system?: string;
  messages: AnthropicMessage[];
  tools?: Array<Record<string, unknown>>;
  tool_choice?: Record<string, unknown>;
}

/**
 * Translate the OpenAI chat request (messages + tools carried via `extraBody`)
 * into an Anthropic Messages request: extract `system`, map `tool`-role results
 * to `tool_result` blocks in a user turn, map assistant `tool_calls` to `tool_use`
 * blocks, and MERGE consecutive same-role turns (Anthropic expects one message per
 * role boundary, where OpenAI emits one tool result per message).
 */
function toAnthropicRequest(params: VendorCallParams): AnthropicRequest {
  const extra = params.extraBody ?? {};
  const systemParts: string[] = [];
  const messages: AnthropicMessage[] = [];

  const push = (role: 'user' | 'assistant', blocks: AnthropicBlock[]) => {
    if (blocks.length === 0) return;
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };

  for (const raw of params.messages) {
    const m = raw as { role?: string; content?: unknown; tool_calls?: unknown[]; tool_call_id?: string };
    const role = m.role;

    if (role === 'system') {
      if (typeof m.content === 'string') { if (m.content.trim()) systemParts.push(m.content); }
      else if (Array.isArray(m.content)) systemParts.push(m.content.map((p) => (p as { text?: string })?.text ?? '').join(''));
      continue;
    }

    if (role === 'tool') {
      const content = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
      push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id ?? '', content }]);
      continue;
    }

    if (role === 'assistant') {
      const blocks: AnthropicBlock[] = [];
      if (typeof m.content === 'string') { if (m.content) blocks.push({ type: 'text', text: m.content }); }
      else if (Array.isArray(m.content)) for (const p of m.content) { const b = toAnthropicContentPart(p); if (b.type !== 'text' || b.text) blocks.push(b); }
      for (const tcRaw of m.tool_calls ?? []) {
        const tc = tcRaw as { id?: string; function?: { name?: string; arguments?: string } };
        let input: unknown = {};
        try { input = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {}; } catch { input = {}; }
        blocks.push({ type: 'tool_use', id: tc.id ?? '', name: tc.function?.name ?? '', input });
      }
      push('assistant', blocks);
      continue;
    }

    // user (and any other role treated as user input)
    if (typeof m.content === 'string') push('user', [{ type: 'text', text: m.content }]);
    else if (Array.isArray(m.content)) push('user', m.content.map(toAnthropicContentPart));
    else push('user', [{ type: 'text', text: String(m.content ?? '') }]);
  }

  const rawTools = Array.isArray(extra.tools) ? extra.tools : undefined;
  const tools = rawTools?.map(toAnthropicTool).filter((t): t is Record<string, unknown> => t !== null);

  return {
    ...(systemParts.filter(Boolean).length ? { system: systemParts.filter(Boolean).join('\n\n') } : {}),
    messages,
    ...(tools && tools.length ? { tools } : {}),
    ...(tools && tools.length && 'tool_choice' in extra
      ? { tool_choice: toAnthropicToolChoice(extra.tool_choice, anthropicRequestProfile(params.model).forcedToolChoice) }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Anthropic Messages  →  OpenAI chat-completion  (response translation)
// ---------------------------------------------------------------------------

/** Map an Anthropic `stop_reason` to an OpenAI `finish_reason`. */
function mapStopReason(stop: unknown): string {
  switch (stop) {
    case 'tool_use': return 'tool_calls';
    case 'max_tokens': return 'length';
    default: return 'stop'; // end_turn | stop_sequence | refusal | null
  }
}

/** Build an OpenAI chat-completion object from an Anthropic Messages response, so
 *  the rest of the gateway (parser, empty-200 guard, cloud loop, SDK) is unchanged. */
export function toOpenAIResponse(raw: unknown, model: string): Record<string, unknown> {
  const r = raw as { id?: string; content?: unknown[]; stop_reason?: unknown; usage?: Record<string, unknown> } | null;
  const blocks = Array.isArray(r?.content) ? r!.content : [];
  let text = '';
  // Extended-thinking blocks ride on the OpenAI-shape message as
  // `reasoning_content` (the DeepSeek/OpenAI-compatible convention every loop
  // reads through `splitVendorReasoning`). Before this they were dropped here, which
  // is why no cloud run ever showed a reasoning path. `redacted_thinking` carries
  // no readable text and is skipped.
  const reasoning: string[] = [];
  const toolCalls: Array<Record<string, unknown>> = [];
  for (const bRaw of blocks) {
    const b = bRaw as { type?: string; text?: string; thinking?: unknown; id?: string; name?: string; input?: unknown };
    if (b?.type === 'text' && typeof b.text === 'string') text += b.text;
    else if (b?.type === 'thinking' && typeof b.thinking === 'string' && b.thinking.trim()) reasoning.push(b.thinking.trim());
    else if (b?.type === 'tool_use') {
      toolCalls.push({ id: b.id ?? '', type: 'function', function: { name: b.name ?? '', arguments: JSON.stringify(b.input ?? {}) } });
    }
  }
  const u = r?.usage ?? {};
  const cache = anthropicCacheCounts(u as Record<string, unknown>);
  const inTok = anthropicPromptTokens({ inputTokens: Number(u['input_tokens'] ?? 0) || 0, ...cache });
  const outTok = Number(u['output_tokens'] ?? 0) || 0;
  const message: Record<string, unknown> = { role: 'assistant', content: text || (toolCalls.length ? null : '') };
  if (toolCalls.length) message.tool_calls = toolCalls;
  if (reasoning.length) message.reasoning_content = reasoning.join('\n\n');
  return {
    id: r?.id ?? 'anthropic-direct',
    object: 'chat.completion',
    model,
    choices: [{ index: 0, message, finish_reason: mapStopReason(r?.stop_reason) }],
    usage: {
      prompt_tokens: inTok,
      completion_tokens: outTok,
      total_tokens: inTok + outTok,
      ...(u['cache_read_input_tokens'] != null ? { cache_read_input_tokens: u['cache_read_input_tokens'] } : {}),
      ...(u['cache_creation_input_tokens'] != null ? { cache_creation_input_tokens: u['cache_creation_input_tokens'] } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// Vendor module
// ---------------------------------------------------------------------------

/**
 * Build the Anthropic Messages request (headers + body) shared by `call` (non-stream)
 * and `callStream`. `stream` flips the `stream: true` flag; everything else — the OAuth
 * vs api-key auth, the Claude-Code identity system block OAuth requires, prompt caching
 * on the stable prefix, extended-thinking gating, structured-output passthrough — is identical,
 * so the two surfaces can never drift on request shape. Exported for the Message Batches
 * adapter (`anthropicBatch.ts`), whose per-request `params` are this same body.
 */
export function prepareAnthropicRequest(
  params: VendorCallParams,
  stream: boolean,
): { headers: Record<string, string>; body: Record<string, unknown>; isOAuth: boolean } {
  const req = toAnthropicRequest(params);
  // Subscription (OAuth) vs API key: decode the sentinel `apiKeyFrom` encoded.
  const isOAuth = params.apiKey.startsWith(OAUTH_APIKEY_PREFIX);
  // TRIM the credential: an OAuth access token or api key that carries a stray
  // newline / trailing whitespace (e.g. from a copy-paste or an over-eager store)
  // makes `fetch()` throw `TypeError: invalid header value` SYNCHRONOUSLY — which the
  // cascade records as a `code: 0` "network" failure with no HTTP status, the exact
  // mystifying "connected account errored (no response)" symptom. Trimming kills that
  // class outright; an empty credential is surfaced as a clear auth error below.
  const credential = (isOAuth ? params.apiKey.slice(OAUTH_APIKEY_PREFIX.length) : params.apiKey).trim();
  if (!credential) {
    throw new VendorRetryableError(
      'anthropic',
      params.model,
      401,
      isOAuth
        ? 'connected Claude subscription token is empty — reconnect it in Settings ▸ API Keys'
        : 'CLAUDE_API_KEY is empty',
    );
  }
  const profile = anthropicRequestProfile(params.model);
  const maxTokens = anthropicOutputCap(params.maxTokens, stream, params.model);
  // Cache the large STABLE prefix (tools + system instructions/repo context) so a
  // multi-turn run pays ~0.1x for it after the first turn. `{type:'ephemeral'}` is the
  // GA 5-minute cache; a caller's `cacheTtl: '1h'` hint selects the 1-hour retention
  // (~2x write) so a prefix survives idle gaps. A SUBSCRIPTION (OAuth) token REQUIRES
  // the Claude Code identity as the first system block — Anthropic 401s an OAuth
  // Messages call without it.
  const CACHE = params.cacheTtl === '1h' ? { type: 'ephemeral' as const, ttl: '1h' as const } : { type: 'ephemeral' as const };
  const systemBlocks: Array<Record<string, unknown>> = [];
  if (isOAuth) systemBlocks.push({ type: 'text', text: CLAUDE_CODE_SYSTEM_PROMPT });
  if (req.system) systemBlocks.push({ type: 'text', text: req.system, cache_control: CACHE });
  const system = systemBlocks.length ? systemBlocks : undefined;
  const tools = req.tools && req.tools.length
    ? req.tools.map((t, i) => (i === req.tools!.length - 1 ? { ...t, cache_control: CACHE } : t))
    : undefined;
  // Extended thinking: honor a caller-supplied `thinking:{type:'enabled',budget_tokens}`
  // (produced ONLY by `reasoningCapability` for direct-Anthropic `claude-*` models).
  //
  // Thinking is always safe with NO tools. It is ALSO valid alongside tools on the
  // FIRST (planning) turn of a loop — there is no prior assistant/thinking turn to
  // preserve, so Anthropic won't 400. On CONTINUATION turns (a prior assistant tool_use
  // turn is present but its thinking block was stripped by the gateway's OpenAI-shaped
  // round-trip) it WOULD 400, so thinking stays OFF there.
  //
  // The HARD safety invariant is message inspection: if THIS request carries no
  // assistant turn, it is definitionally a first turn and thinking-with-tools cannot
  // 400. The cloud loop ALSO threads an explicit `firstTurn` hint (via
  // reasoningCapability → extraBody); the hint can only NARROW past the invariant
  // (a caller may veto with `false`), never widen it. If in doubt we do NOT enable
  // (fail safe, never 400). Flipping thinking off after turn 1 invalidates only the cached
  // MESSAGES (system + tools stay cached), and on turn 2 those are small — first-turn
  // planning quality is worth that one miss, so the flip is deliberate.
  //
  // NOTE — inherent API-shape constraint, an ENHANCEMENT not a bug: full CONTINUATION-
  // turn thinking would require a NATIVE Anthropic Messages round-trip that preserves
  // the assistant message history WITH each thinking block's signature. The gateway
  // round-trips assistant turns through the OpenAI chat shape, which cannot carry
  // Anthropic thinking blocks, so continuation-turn thinking is intentionally left
  // disabled here rather than emitting a request Anthropic rejects. Closing that gap
  // fully is a separate native-Messages path, not a fix to this translator.
  //
  // Anthropic also requires `max_tokens > thinking.budget_tokens`, so the output cap is
  // bumped to fit when thinking is enabled.
  const requestedThinking = (params.extraBody ?? {}).thinking as { type?: string } | undefined;
  const hasTools = !!(tools && tools.length);
  const noPriorAssistantTurn = !req.messages.some((m) => m.role === 'assistant');
  const firstTurnHint = (params.extraBody ?? {}).firstTurn;
  const firstTurnWithTools = noPriorAssistantTurn && firstTurnHint !== false;
  const enableThinking = profile.adaptiveThinking
    && requestedThinking?.type === 'adaptive'
    && (!hasTools || firstTurnWithTools);
  // ADAPTIVE thinking is the only on-mode on every adaptive model in CATALOG. The legacy
  // manual form (`{type:'enabled', budget_tokens}`) is REMOVED on every one of them and
  // 400s, so depth rides on `output_config.effort` instead of a token budget. The OFF
  // spelling is per model (see {@link AnthropicRequestProfile.thinkingOff}): `disabled`
  // 400s on Sonnet 5.5 (`between_tools`) and on Opus 5.5 / Fable 5.1 (no field at all).
  const thinking: Record<string, unknown> | undefined = enableThinking
    ? { type: 'adaptive' }
    : profile.thinkingOff === 'omit' ? undefined : { type: profile.thinkingOff };
  // INVARIANT — effort rides ONLY the enabled branch. On Opus 5 `{type:'disabled'}` and on
  // Sonnet 5.5 `{type:'between_tools'}` are accepted at effort `high` or below and 400 at
  // `xhigh`/`max`; leaving effort unset off the enabled branch takes the server default,
  // which is always valid. Do not "simplify" this by hoisting thinkingEffort out of the
  // conditional.
  // A model that cannot turn thinking off (`omit`) gets `low` effort on the OFF branch —
  // the closest spelling of "the caller did not ask for thinking". Without it Opus 5.5
  // thinks at its `medium` default, and a small `max_tokens` budget is spent on
  // thinking before any visible text, which the empty-200 guard then fails over.
  const thinkingEffort = enableThinking
    ? ((params.extraBody ?? {}).thinkingEffort as string | undefined)
    : profile.thinkingOff === 'omit' ? 'low' : undefined;
  const body: Record<string, unknown> = {
    model: params.model,
    max_tokens: maxTokens,
    // Third breakpoint (tools, system, and now the latest turn): the conversation so far
    // becomes a cached prefix the NEXT turn reads at ~0.1x, instead of the transcript
    // being re-billed in full on every turn of a tool loop. A trailing volatile block
    // ({@link VOLATILE_TAIL_TAG}) stays outside it.
    messages: markStableHistory(req.messages, CACHE),
    ...(system ? { system } : {}),
    ...(tools ? { tools } : {}),
    ...(req.tool_choice ? { tool_choice: req.tool_choice } : {}),
    ...(thinking ? { thinking } : {}),
    ...(stream ? { stream: true } : {}),
  };
  // `output_config` carries BOTH structured-output format and thinking effort, so it
  // is assembled once — assigning it twice would drop whichever landed first.
  const rf = (params.extraBody ?? {}).response_format as { type?: string; json_schema?: { schema?: unknown } } | undefined;
  const outputConfig: Record<string, unknown> = {};
  if (rf?.type === 'json_schema' && rf.json_schema?.schema) {
    // Strip keywords Anthropic's structured-output compiler rejects (see
    // `sanitizeAnthropicJsonSchema`) — forwarding e.g. `minimum` 400s the request.
    outputConfig.format = { type: 'json_schema', schema: sanitizeAnthropicJsonSchema(rf.json_schema.schema) };
  }
  if (thinkingEffort) outputConfig.effort = thinkingEffort;
  if (Object.keys(outputConfig).length) body.output_config = outputConfig;
  const headers: Record<string, string> = {
    // Subscription tokens use Bearer + the oauth beta; API keys use x-api-key.
    ...(isOAuth
      ? { authorization: `Bearer ${credential}`, 'anthropic-beta': ANTHROPIC_OAUTH_BETA }
      : { 'x-api-key': credential }),
    'anthropic-version': ANTHROPIC_VERSION,
    'content-type': 'application/json',
  };
  return { headers, body, isOAuth };
}

/** Classify a non-OK Anthropic HTTP response into the cascade's error taxonomy — shared
 *  by `call` + `callStream` so both surfaces fail over identically. Always throws. */
async function throwAnthropicHttpError(resp: Response, model: string, isOAuth: boolean): Promise<never> {
  const errText = (await resp.text()).slice(0, 400);
  return throwWithUpstreamDiagnostic(ENDPOINT, resp, errText, () => {
    if (resp.status === OVERLOADED_STATUS || CASCADE_STATUSES.has(resp.status)) {
      throw new VendorRetryableError('anthropic', model, resp.status, errText.slice(0, 240));
    }
    if (AUTH_STATUSES.has(resp.status)) {
      console.error(
        `[vendors] anthropic/${model} auth ${resp.status} — ${isOAuth ? 'tenant Claude subscription token rejected (expired/revoked — reconnect)' : 'check CLAUDE_API_KEY'}. Failing over to next model.`,
        errText.slice(0, 200),
      );
      throw new VendorRetryableError('anthropic', model, resp.status, `auth ${resp.status}: ${errText.slice(0, 200)}`);
    }
    // 400/422 (and other 4xx) fatal — the dispatcher advances past them — UNLESS the 400
    // is a usage-cap / credit-balance limit (Anthropic returns those as 400s), which is a
    // capacity condition another vendor can serve: fail over + cool instead of dying.
    return throwClassified4xx('anthropic', model, resp.status, errText);
  });
}

// ---------------------------------------------------------------------------
// Streaming translation: Anthropic Messages SSE → OpenAI chat.completion.chunk SSE
// ---------------------------------------------------------------------------

/** Cross-event streaming state (mutated as events arrive). */
/**
 * THE Anthropic → ledger prompt-token rule. Anthropic reports `input_tokens` EXCLUDING
 * both cache counts, while the ledger (and the OpenAI wire this vendor emits) treats
 * `cache_read` / `cache_creation` as a SUBSET of the prompt — `usageLedger` prices the
 * uncached remainder as `prompt − read − creation`. Reporting input alone made that
 * remainder negative on every cached turn. One rule for the JSON path, the stream
 * translator and the BYO `/v1/messages` meter.
 */
export function anthropicPromptTokens(u: { inputTokens?: number; cacheReadTokens?: number; cacheCreationTokens?: number }): number {
  return (u.inputTokens ?? 0) + (u.cacheReadTokens ?? 0) + (u.cacheCreationTokens ?? 0);
}

/** The prompt-cache fields of an Anthropic usage object, as numbers (absent ⇒ undefined). */
function anthropicCacheCounts(u: Record<string, unknown> | undefined): { cacheReadTokens?: number; cacheCreationTokens?: number } {
  const read = Number(u?.['cache_read_input_tokens']);
  const creation = Number(u?.['cache_creation_input_tokens']);
  return {
    ...(u?.['cache_read_input_tokens'] != null && Number.isFinite(read) ? { cacheReadTokens: read } : {}),
    ...(u?.['cache_creation_input_tokens'] != null && Number.isFinite(creation) ? { cacheCreationTokens: creation } : {}),
  };
}

export interface AnthropicStreamState {
  id: string;
  model: string;
  sentRole: boolean;
  toolIdxByBlock: Map<number, number>;
  nextToolIdx: number;
  finishReason: string;
  inputTokens: number;
  outputTokens: number;
  /** Prompt-cache counts from `message_start` — absent when the upstream reported none. */
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
}

export function newAnthropicStreamState(model: string): AnthropicStreamState {
  return {
    id: 'chatcmpl-anthropic', model, sentRole: false,
    toolIdxByBlock: new Map(), nextToolIdx: 0, finishReason: 'stop',
    inputTokens: 0, outputTokens: 0,
  };
}

/**
 * Translate ONE Anthropic Messages SSE event → zero or more OpenAI
 * `chat.completion.chunk` objects, mutating `st` for cross-event bookkeeping (role
 * once, tool-block → tool_calls index, stop reason, token usage). Pure and
 * unit-tested (`anthropic.stream.test.ts`) so the streaming translation is verified
 * without a live Anthropic endpoint. Mapping:
 *   message_start            → capture input tokens
 *   content_block_start(tool)→ tool_calls delta {index,id,name,arguments:''}
 *   content_block_delta      → text_delta → {content}; input_json_delta → {tool_calls[].function.arguments}
 *   message_delta            → capture stop_reason + output tokens
 *   message_stop             → final finish_reason chunk + a usage-only chunk
 */
export function anthropicEventToOpenAiChunks(
  ev: Record<string, unknown>,
  st: AnthropicStreamState,
): Array<Record<string, unknown>> {
  const type = ev?.type as string | undefined;
  const out: Array<Record<string, unknown>> = [];
  const mk = (delta: Record<string, unknown>, finish: string | null = null): Record<string, unknown> => {
    const d = st.sentRole ? delta : { role: 'assistant', ...delta };
    st.sentRole = true;
    return { id: st.id, object: 'chat.completion.chunk', model: st.model, choices: [{ index: 0, delta: d, finish_reason: finish }] };
  };
  switch (type) {
    case 'message_start': {
      const usage = (ev.message as { usage?: Record<string, unknown> & { input_tokens?: number } } | undefined)?.usage;
      if (usage?.input_tokens != null) st.inputTokens = usage.input_tokens;
      Object.assign(st, anthropicCacheCounts(usage));
      break;
    }
    case 'content_block_start': {
      const cb = ev.content_block as { type?: string; id?: string; name?: string } | undefined;
      if (cb?.type === 'tool_use') {
        const oi = st.nextToolIdx++;
        st.toolIdxByBlock.set(ev.index as number, oi);
        out.push(mk({ tool_calls: [{ index: oi, id: cb.id ?? '', type: 'function', function: { name: cb.name ?? '', arguments: '' } }] }));
      }
      break;
    }
    case 'content_block_delta': {
      const delta = ev.delta as { type?: string; text?: string; partial_json?: string } | undefined;
      if (delta?.type === 'text_delta' && delta.text) {
        out.push(mk({ content: delta.text }));
      } else if (delta?.type === 'input_json_delta') {
        const oi = st.toolIdxByBlock.get(ev.index as number) ?? 0;
        out.push(mk({ tool_calls: [{ index: oi, function: { arguments: delta.partial_json ?? '' } }] }));
      }
      break;
    }
    case 'message_delta': {
      const delta = ev.delta as { stop_reason?: unknown } | undefined;
      if (delta?.stop_reason) st.finishReason = mapStopReason(delta.stop_reason);
      const usage = ev.usage as { output_tokens?: number } | undefined;
      if (usage?.output_tokens != null) st.outputTokens = usage.output_tokens;
      break;
    }
    case 'message_stop': {
      out.push(mk({}, st.finishReason));
      const prompt = anthropicPromptTokens(st);
      out.push({
        id: st.id, object: 'chat.completion.chunk', model: st.model, choices: [],
        usage: {
          prompt_tokens: prompt,
          completion_tokens: st.outputTokens,
          total_tokens: prompt + st.outputTokens,
          ...(st.cacheReadTokens != null ? { cache_read_input_tokens: st.cacheReadTokens } : {}),
          ...(st.cacheCreationTokens != null ? { cache_creation_input_tokens: st.cacheCreationTokens } : {}),
        },
      });
      break;
    }
    // 'ping' / 'content_block_stop' → nothing; 'error' handled by the wrapper.
  }
  return out;
}

/** Wrap an Anthropic SSE body in a ReadableStream that emits OpenAI SSE frames. */
function streamAnthropicToOpenAi(body: ReadableStream<Uint8Array>, model: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = body.getReader();
  const state = newAnthropicStreamState(model);
  let buffer = '';
  const frame = (obj: Record<string, unknown>) => encoder.encode(`data: ${JSON.stringify(obj)}\n\n`);
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }
        buffer += decoder.decode(value, { stream: true });
        let emitted = false;
        let sep: number;
        while ((sep = buffer.indexOf('\n\n')) !== -1) {
          const rawEvent = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          const dataLine = rawEvent.split('\n').find((l) => l.startsWith('data:'));
          if (!dataLine) continue;
          let ev: Record<string, unknown>;
          try { ev = JSON.parse(dataLine.slice(5).trim()) as Record<string, unknown>; } catch { continue; }
          if ((ev.type as string) === 'error') {
            controller.enqueue(encoder.encode('data: [DONE]\n\n'));
            controller.close();
            return;
          }
          for (const chunk of anthropicEventToOpenAiChunks(ev, state)) {
            controller.enqueue(frame(chunk));
            emitted = true;
          }
        }
        if (emitted) return; // yield to the consumer; pull() is called again for more
      }
    },
    cancel() { reader.cancel().catch((error) => { /* ignore */ 
      reportCaughtError(error, { source: "application/llm/vendors/anthropic.ts", operation: "cancel" });
    }); },
  });
}

export const anthropicModule: VendorModule = {
  id: 'anthropic',
  catalog: CATALOG,
  schemaDialect: ANTHROPIC_SCHEMA_DIALECT,
  // Every catalog model thinks (adaptive, or always-on for Opus/Fable 5.x), so a
  // non-streaming turn routinely exceeds the free plan's 15s fast-fail: strict-pinned
  // Opus 5.5 timed out 15x at exactly 15000ms (2026-10-03..10) with no fallback.
  attemptTimeoutMs: { default: 90_000 },
  // Sonnet leads plain turns and is the cheaper first rung of the coding floor; Opus
  // leads tool-driven agentic turns. Bare ids: the direct vendor has no route prefix.
  flagships: { agentic: currentAnthropicModelId('opus'), chat: currentAnthropicModelId('sonnet') },
  tierFor: tierForAnthropicModel,
  autoRoute: false, // floor-only: never auto-selected; reached via the coding fallback chain, an explicit pin, or a tenant's connected-BYO seed.
  // Prefer a connected tenant SUBSCRIPTION (OAuth) over the operator's metered API
  // key — a tenant's own subscription is free to us, so when present it wins. The
  // `oauth:` sentinel tells `call`/`callStream` which auth header to use (never sees env).
  apiKeyFrom(env) {
    if (env.CLAUDE_OAUTH_TOKEN) return `${OAUTH_APIKEY_PREFIX}${env.CLAUDE_OAUTH_TOKEN}`;
    return env.CLAUDE_API_KEY ?? null;
  },
  async call(params: VendorCallParams): Promise<VendorCallResult> {
    const { headers, body, isOAuth } = prepareAnthropicRequest(params, false);
    let resp: Response;
    try {
      resp = await fetchWithVendorTimeout('anthropic', params.model, ENDPOINT, {
        method: 'POST', headers, body: JSON.stringify(body),
      }, params.timeoutMs, params.signal, undefined, params.observeHeaders);
    } catch (err) {
      // A THROW here (vs a non-OK Response) is the `code 0 / no response` case — the
      // fetch never got an HTTP status (transport error, timeout, or a synchronous
      // invalid-request throw). Log the EXACT cause server-side so a connected-account
      // failure is diagnosable from `wrangler tail` even when the UI failover plumbing
      // reduces it to "no response". Never logs the credential (only the message).
      reportCaughtError(err, { source: "application/llm/vendors/anthropic.ts", operation: "call", context: { logMessage: `[vendors] anthropic/${params.model} ${isOAuth ? 'OAuth(subscription)' : 'api-key'} call THREW before any HTTP response: ${err instanceof Error ? `${err.name}: ${err.message}` : String(err)}` } });
      throw err;
    }
    if (resp.ok) {
      const raw = await resp.json();
      const oai = toOpenAIResponse(raw, params.model);
      const parsed = parseOpenAIResponse(oai);
      return { raw: oai, content: parsed.content, ...(parsed.usage ? { usage: parsed.usage } : {}) };
    }
    return throwAnthropicHttpError(resp, params.model, isOAuth);
  },
  async callStream(params: VendorCallParams): Promise<VendorStreamResult> {
    const { headers, body, isOAuth } = prepareAnthropicRequest(params, true);
    const resp = await fetchWithVendorTimeout('anthropic', params.model, ENDPOINT, {
      method: 'POST', headers, body: JSON.stringify(body),
    }, params.timeoutMs, params.signal, undefined, params.observeHeaders);
    if (!resp.ok) return throwAnthropicHttpError(resp, params.model, isOAuth);
    if (!resp.body) throw new VendorRetryableError('anthropic', params.model, 0, 'empty stream body');
    return {
      response: new Response(streamAnthropicToOpenAi(resp.body, params.model), {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
      }),
    };
  },
};
