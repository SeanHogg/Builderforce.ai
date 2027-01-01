/**
 * The request body one Brain completion sends (`streamChatCompletion`): the OpenAI chat fields every wire takes, plus the gateway's
 * own routing fields only when the transport is the gateway. Pure: it reads the call's options and decides nothing the model policy
 * did not already decide.
 */
import { openAiSamplingFields, samplingFor, samplingOfFields } from '@builderforce/agent-run';
import { DEFAULT_MAX_TOKENS } from './effort';
import type { StreamChatOptions } from './streamChatCompletion';

/** The body to send, and the model it names (absent ⇒ the gateway chooses). */
export function streamChatRequestBody(opts: StreamChatOptions): { body: Record<string, unknown>; model: string | undefined } {
  const { transport } = opts;
  const gateway = transport.wire !== 'openai';
  const body: Record<string, unknown> = {
    messages: opts.messages,
    // Sampling comes from the ONE role table (`samplingFor`, D4). A call that states its sampling (a run's turn, even one with
    // `topP` alone) sends exactly that; a call that states none sends the table's row for its role (`chat` when it names none).
    ...(transport.providerSampling ? {} : openAiSamplingFields(samplingOfFields(opts).sampling ?? samplingFor(opts.role))),
    max_tokens: opts.maxTokens ?? DEFAULT_MAX_TOKENS,
    stream: true,
    // Ask the gateway to emit a trailing `usage` chunk (OpenAI stream_options).
    // Providers that ignore it simply omit usage — the parse below is tolerant.
    stream_options: { include_usage: true },
  };
  // MODEL IS OPTIONAL — omitted means "gateway, choose for me".
  //
  // This used to fall back to a hardcoded `openai/gpt-4o-mini`, which is a PAID
  // OpenRouter model: an unpinned free-plan user was silently pinned to the
  // premium tier and every turn died on a 402 ("…require a validated card on
  // file") — a plan they never chose, refusing a model they never picked. With
  // the key absent the gateway routes the request through the plan's own pool
  // (free tenants → the free BuilderForce/coder models), which is what an
  // unpinned chat has always meant on every other surface.
  const model = opts.model ?? transport.defaultModel;
  if (model) body.model = model;
  // The gateway always gets the key (it applies its own per-vendor rule); a runtime reached
  // directly gets it only when the registry says it accepts it — a strict server 400s it.
  if (opts.prompt_cache_key && (gateway || transport.acceptsPromptCacheKey)) body.prompt_cache_key = opts.prompt_cache_key;
  if (gateway) {
    if (model && opts.modelStrict) body.strict = true;
    if (opts.routingMode) body.routingMode = opts.routingMode;
    if (opts.routingMode === 'byo_pool' && opts.byoVendors?.length) body.byoVendors = opts.byoVendors;
    if (opts.excludeModels && opts.excludeModels.length > 0) body.excludeModels = opts.excludeModels;
    if (opts.role) body.role = opts.role;
    if (opts.arcStage) body.arcStage = opts.arcStage;
  }
  if (opts.tools && opts.tools.length > 0) {
    body.tools = opts.tools;
    body.tool_choice = opts.tool_choice ?? 'auto';
  }
  // Reasoning intent only when actually asked for: `off`/absent omits the key so
  // the body is byte-identical to a pre-feature request (and an older gateway that
  // doesn't know the field never sees it).
  if (gateway && opts.reasoning && opts.reasoning.level !== 'off') {
    body.reasoning = { level: opts.reasoning.level };
  }
  // Caller provenance for the gateway's audit emit. Same "omit when empty"
  // discipline as `reasoning`: undefined-valued fields are dropped, and a
  // metadata object with nothing left in it never reaches the wire — so an
  // anonymous/unsaved run's body is byte-identical to a pre-feature request.
  if (gateway && opts.metadata) {
    const meta = Object.fromEntries(
      Object.entries(opts.metadata).filter(([, v]) => v !== undefined && v !== null),
    );
    if (Object.keys(meta).length > 0) body.metadata = meta;
  }
  return { body, model };
}
