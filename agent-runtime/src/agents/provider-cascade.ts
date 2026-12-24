/**
 * The non-streaming provider cascade — one completion through the CONFIGURED providers
 * (primary first, then fallbacks, then the rest): Ollama through the one OpenAI-wire client
 * (`nativeStreamSimple`), OpenAI Chat Completions, OpenAI Responses. A provider that fails or answers nothing
 * hands over to the next; the whole cascade answering nothing is `null`.
 *
 * Callers: the local brain's cortex (`builderforcellm-local-stream.ts`, which puts a
 * semantic cache in front) and `local_research` (`local-research/`), which narrows
 * the cascade to the providers served on THIS machine with `only`.
 */

import type { BuilderForceAgentsConfig } from "../config/config.js";
import { isLoopbackUrl } from "../gateway/net.js";
import { createSubsystemLogger } from "../logging/subsystem.js";
import { normalizeBaseUrl } from "../utils/normalize-base-url.js";
import { nativeStreamSimple } from "../builderforce/agent-loop/stream.js";
import type { AssistantMessage, Context, Model, TextContent, Usage } from "../builderforce/model/types.js";
import { stripOpenAiWireSuffix } from "./saved-provider-compat.js";

const log = createSubsystemLogger("brain");

// ── API-key resolution ────────────────────────────────────────────────────────

function resolveApiKey(configured: string): string | undefined {
  const t = configured.trim();
  if (!t) {
    return undefined;
  }
  // UPPER_SNAKE_CASE → env var name
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(t)) {
    return process.env[t]?.trim() || undefined;
  }
  return t;
}

/**
 * The bearer an OpenAI-wire target is called with: its configured key, or — for a server
 * on THIS machine (loopback `baseUrl` only) — none, since llama.cpp / vLLM / LM Studio run
 * keyless by default. `null` = not callable (a remote OpenAI-wire provider with no key).
 * A local Ollama daemon is called keyless. The ONE rule {@link cascadeTargets} filters by
 * and {@link runProviderCascade} calls with, so a caller that probes the targets
 * (`local_research`) never advertises one the cascade would skip.
 */
function openAiBearer(cfg: { apiKey?: unknown; baseUrl?: string }): string | null {
  const key = resolveApiKey(typeof cfg.apiKey === "string" ? cfg.apiKey : "");
  if (key) {
    return key;
  }
  return isLoopbackUrl(cfg.baseUrl) ? "" : null;
}

// ── Provider IDs to skip (avoids recursion into local brain) ───────────────────
// builderforcellm (proxy) is NOT skipped — it is the cortex when user's primary.
const SKIP_PROVIDERS = new Set(["builderforcellm-local", "transformers"]);

// ── Ollama over the ONE OpenAI wire ───────────────────────────────────────────

/** The origin a local Ollama daemon serves on when the provider names none. */
const OLLAMA_DEFAULT_ORIGIN = "http://127.0.0.1:11434";

const ZERO_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
  totalTokens: 0,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
};

/**
 * The cascade's flat chat messages as the native loop's {@link Context}: system text joins into the
 * system prompt, user and assistant turns keep their order.
 */
export function cascadeContext(messages: Array<{ role: string; content: string }>, modelId: string): Context {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content);
  const turns: Context["messages"] = [];
  for (const m of messages) {
    if (m.role === "user") {
      turns.push({ role: "user", content: m.content, timestamp: Date.now() });
    } else if (m.role === "assistant") {
      const reply: AssistantMessage = {
        role: "assistant",
        content: [{ type: "text", text: m.content }],
        api: "openai-completions",
        provider: "ollama",
        model: modelId,
        usage: { ...ZERO_USAGE, cost: { ...ZERO_USAGE.cost } },
        stopReason: "stop",
        timestamp: Date.now(),
      };
      turns.push(reply);
    }
  }
  return { ...(system.length ? { systemPrompt: system.join("\n\n") } : {}), messages: turns };
}

/**
 * One non-streaming completion from a local Ollama daemon through `nativeStreamSimple` — the same
 * OpenAI-wire client the embedded runner streams every model with (Ollama serves
 * `<origin>/v1/chat/completions`; the client appends `/v1`). The stream is drained to its final text.
 * A failed or empty turn is reported and answers `null`, so the cascade hands over to the next provider.
 */
async function callOllamaWire(opts: {
  baseUrl: string;
  modelId: string;
  messages: Array<{ role: string; content: string }>;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  const origin = stripOpenAiWireSuffix(opts.baseUrl) || OLLAMA_DEFAULT_ORIGIN;
  const model: Model = {
    id: opts.modelId,
    name: opts.modelId,
    api: "openai-completions",
    provider: "ollama",
    baseUrl: origin,
    reasoning: false,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 0,
    maxTokens: opts.maxTokens,
  };
  try {
    const stream = await nativeStreamSimple(model, cascadeContext(opts.messages, opts.modelId), {
      apiKey: "",
      maxTokens: opts.maxTokens,
      temperature: opts.temperature,
      signal: opts.signal ?? AbortSignal.timeout(60_000),
    });
    const final = await stream.result();
    if (final.stopReason === "error" || final.stopReason === "aborted") {
      log.warn(`cortex: ollama model=${opts.modelId} failed: ${final.errorMessage ?? final.stopReason}`);
      return null;
    }
    const text = final.content
      .filter((c): c is TextContent => c.type === "text")
      .map((c) => c.text)
      .join("")
      .trim();
    return text || null;
  } catch (err) {
    log.warn(`cortex: ollama model=${opts.modelId} failed: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

// ── Non-streaming OpenAI Chat Completions call ────────────────────────────────

/** JSON headers, with a bearer only when there is a key (a keyless loopback server). */
function jsonHeaders(apiKey: string): Record<string, string> {
  return apiKey ? { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` } : { "Content-Type": "application/json" };
}

async function callOpenAiCompletions(opts: {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  messages: Array<{ role: string; content: string }>;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  try {
    const res = await fetch(`${normalizeBaseUrl(opts.baseUrl)}/chat/completions`, {
      method: "POST",
      headers: jsonHeaders(opts.apiKey),
      body: JSON.stringify({
        model: opts.modelId,
        messages: opts.messages,
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
        stream: false,
      }),
      signal: opts.signal ?? AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

// ── Non-streaming OpenAI Responses API call ───────────────────────────────────
// The Responses API (POST /responses) uses `input` instead of `messages`
// and returns output via `output[].content[].text`.

async function callOpenAiResponses(opts: {
  baseUrl: string;
  apiKey: string;
  modelId: string;
  messages: Array<{ role: string; content: string }>;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}): Promise<string | null> {
  type ResponsesOutput = {
    output?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  try {
    const res = await fetch(`${normalizeBaseUrl(opts.baseUrl)}/responses`, {
      method: "POST",
      headers: jsonHeaders(opts.apiKey),
      body: JSON.stringify({
        model: opts.modelId,
        input: opts.messages,
        max_output_tokens: opts.maxTokens,
        temperature: opts.temperature,
        stream: false,
        store: false,
      }),
      signal: opts.signal ?? AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as ResponsesOutput;
    for (const block of data.output ?? []) {
      if (block.type === "message") {
        for (const part of block.content ?? []) {
          if (part.type === "output_text" && part.text) {
            return part.text.trim();
          }
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ── Execution LLM router ──────────────────────────────────────────────────────

function parseModelKey(key: string): { provider: string; modelId: string } | null {
  const idx = key.indexOf("/");
  if (idx <= 0 || idx >= key.length - 1) {
    return null;
  }
  return { provider: key.slice(0, idx).trim(), modelId: key.slice(idx + 1).trim() };
}

export interface ProviderCascadeOptions {
  config: BuilderForceAgentsConfig | undefined;
  messages: Array<{ role: string; content: string }>;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
  /** Narrow the cascade (e.g. to providers on this machine). Absent = every provider. */
  only?: (providerId: string, cfg: ProviderCascadeConfig) => boolean;
}

/** One configured provider as the cascade reads it. */
export type ProviderCascadeConfig = NonNullable<NonNullable<BuilderForceAgentsConfig["models"]>["providers"]>[string];

/** The wire apis the cascade can call; a provider on any other api is passed over. */
export const CASCADE_APIS: ReadonlySet<string> = new Set(["ollama", "openai-completions", "openai-responses"]);

/** One provider the cascade will try, with the model it will ask. */
export interface CascadeTarget {
  id: string;
  cfg: ProviderCascadeConfig & { baseUrl: string };
  modelId: string;
}

/**
 * The providers the cascade tries, in order: the default model's provider, then the
 * fallbacks', then every other configured provider — each with a base URL and a model,
 * narrowed by `only`. An OpenAI-wire provider the cascade could not authenticate
 * ({@link openAiBearer} null: remote and keyless) is not a target. Shared with callers that must know the targets before calling
 * (`local_research` probes them to decide whether to advertise the tool).
 */
export function cascadeTargets(
  config: BuilderForceAgentsConfig | undefined,
  only?: ProviderCascadeOptions["only"],
): CascadeTarget[] {
  const providers = config?.models?.providers ?? {};

  // Build ordered list: primary first, then fallbacks, then remaining providers.
  const primary = config?.agents?.defaults?.model?.primary?.trim();
  const fallbacks = config?.agents?.defaults?.model?.fallbacks ?? [];
  const preferredKeys = [
    ...(primary ? [primary] : []),
    ...fallbacks.filter((f): f is string => typeof f === "string" && f.trim().length > 0),
  ];
  const seen = new Set<string>();
  const orderedEntries: Array<[string, (typeof providers)[string]]> = [];
  for (const key of preferredKeys) {
    const parsed = parseModelKey(key);
    if (!parsed || seen.has(parsed.provider)) {
      continue;
    }
    const cfg = providers[parsed.provider];
    if (cfg && !SKIP_PROVIDERS.has(parsed.provider.toLowerCase())) {
      seen.add(parsed.provider);
      orderedEntries.push([parsed.provider, cfg]);
    }
  }
  for (const [id, cfg] of Object.entries(providers)) {
    if (!seen.has(id) && !SKIP_PROVIDERS.has(id.toLowerCase())) {
      orderedEntries.push([id, cfg]);
    }
  }

  const targets: CascadeTarget[] = [];
  for (const [id, cfg] of orderedEntries) {
    if (!cfg?.baseUrl || (only && !only(id, cfg))) {
      continue;
    }
    if ((cfg.api === "openai-completions" || cfg.api === "openai-responses") && openAiBearer(cfg) === null) {
      continue;
    }
    const parsed = parseModelKey(preferredKeys.find((k) => k.startsWith(`${id}/`)) ?? "");
    const modelId = parsed?.provider === id ? parsed.modelId : cfg.models?.[0]?.id;
    if (modelId) {
      targets.push({ id, cfg: cfg as CascadeTarget["cfg"], modelId });
    }
  }
  return targets;
}

export async function runProviderCascade(opts: ProviderCascadeOptions): Promise<string | null> {
  const { config, messages, maxTokens, temperature, signal } = opts;
  for (const { id, cfg, modelId } of cascadeTargets(config, opts.only)) {
    const callArgs = { modelId, messages, maxTokens, temperature, signal };
    log.info(
      `cortex: calling execution LLM provider=${id} model=${modelId} api=${cfg.api ?? "unknown"}`,
    );
    const t0 = Date.now();

    if (cfg.api === "ollama") {
      const r = await callOllamaWire({ baseUrl: cfg.baseUrl, ...callArgs });
      if (r !== null) {
        log.info(`cortex: completed in ${Date.now() - t0}ms (${r.length} chars)`);
        return r;
      }
    } else if (cfg.api === "openai-completions") {
      const apiKey = openAiBearer(cfg);
      if (apiKey === null) {
        continue;
      }
      const r = await callOpenAiCompletions({ baseUrl: cfg.baseUrl, apiKey, ...callArgs });
      if (r !== null) {
        log.info(`cortex: completed in ${Date.now() - t0}ms (${r.length} chars)`);
        return r;
      }
    } else if (cfg.api === "openai-responses") {
      const apiKey = openAiBearer(cfg);
      if (apiKey === null) {
        continue;
      }
      const r = await callOpenAiResponses({ baseUrl: cfg.baseUrl, apiKey, ...callArgs });
      if (r !== null) {
        log.info(`cortex: completed in ${Date.now() - t0}ms (${r.length} chars)`);
        return r;
      }
    }
    log.info(`cortex: provider ${id} returned null — trying next provider`);
  }
  log.info("cortex: no execution LLM returned a result");
  return null;
}
