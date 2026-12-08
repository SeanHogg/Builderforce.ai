import { VendorRetryableError, type VendorCallParams } from '../types';
import { ANTHROPIC_OAUTH_BETA, CLAUDE_CODE_SYSTEM_PROMPT } from '../../anthropicOAuth';
import { anthropicOutputCap, anthropicRequestProfile } from './catalog';
import { ANTHROPIC_VERSION, OAUTH_APIKEY_PREFIX } from './constants';
import { sanitizeAnthropicJsonSchema } from './schema';
import { markStableHistory, toAnthropicRequest } from './translate';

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
