/**
 * Checking a person's own API key with its provider before a host stores it (`apiKey` runtimes).
 *
 * The general probe (`probe.ts`) folds every failure into "serves no models", which is right for a picker and
 * wrong here: someone who just pasted a key must learn whether the provider refused it, could not be reached,
 * or answered with something else. So this asks once and keeps the provider's own words.
 */

import { localApiBase, localAuthHeaders, localModelsUrl } from './endpoint.js';
import type { FetchLike } from './probe.js';
import type { LocalRuntime } from './runtimes.js';

export type ApiKeyCheck =
  /** The provider accepted it. `key` is the text to store (the paste without its wrapping). */
  | { outcome: 'ok'; key: string }
  /** Nothing in the paste could be a key. */
  | { outcome: 'malformed' }
  /** The provider answered and would not have it. `rejected`: it does not know the key at all (400/401), as opposed to a key without this right. */
  | { outcome: 'refused'; key: string; status: number; rejected: boolean; message?: string }
  /** It was accepted, but may use no model. */
  | { outcome: 'no_models'; key: string }
  /** No verdict: unreachable, out of quota or the provider is failing. */
  | { outcome: 'unavailable'; key: string; status?: number; message?: string };

const DEFAULT_CHECK_TIMEOUT_MS = 15_000;
const MAX_MESSAGE = 300;

/**
 * The key in what a person pasted: without quotes, a `Bearer ` prefix, an `XAI_API_KEY=` assignment, invisible
 * characters, or the line breaks a terminal wrapped it with. Null when what is left cannot be sent as a credential.
 */
export function normalizeApiKey(raw: string): string | null {
  const key = raw
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, '')
    .trim()
    .replace(/\s*[\r\n]+\s*/g, '')
    .replace(/^(?:export\s+|set\s+|\$env:)?[A-Z][A-Z0-9_]*(?:KEY|TOKEN)\s*=\s*/i, '')
    .replace(/^["'`]+|["'`;,]+$/g, '')
    .replace(/^(?:authorization:\s*)?bearer\s+/i, '')
    .trim();
  // Anything else (a masked "sk-…", a sentence) is not a credential, and a header could not carry it.
  return /^[\x21-\x7e]+$/.test(key) ? key : null;
}

/** Ask the provider about `raw`. Never throws, and no message it returns contains the key. */
export async function checkApiKey(
  fetchImpl: FetchLike,
  runtime: LocalRuntime,
  raw: string,
  { timeoutMs = DEFAULT_CHECK_TIMEOUT_MS }: { timeoutMs?: number } = {},
): Promise<ApiKeyCheck> {
  const key = normalizeApiKey(raw);
  if (!key || !runtime.apiKey || !runtime.defaultBaseUrl) return { outcome: 'malformed' };
  const baseUrl = runtime.defaultBaseUrl;
  const url = runtime.keyCheckPath ? `${localApiBase(baseUrl)}/${runtime.keyCheckPath}` : localModelsUrl(baseUrl);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json', ...localAuthHeaders({ baseUrl, token: key }) },
      redirect: 'error',
      signal: abort.signal,
    });
    // The status alone already says whether the key was refused; a body that cannot be read costs only the reason.
    const body = parseJson(await res.text().catch(() => ''));
    if (res.ok) {
      if (runtime.keyCheckPath) return { outcome: 'ok', key };
      const rows = (body as { data?: unknown } | undefined)?.data;
      if (!Array.isArray(rows)) return { outcome: 'unavailable', key, status: res.status };
      return rows.length ? { outcome: 'ok', key } : { outcome: 'no_models', key };
    }
    const said = providerMessage(body);
    const message = said && { message: redact(said, key) };
    if (res.status >= 400 && res.status < 500 && ![404, 408, 429].includes(res.status)) {
      return { outcome: 'refused', key, status: res.status, rejected: res.status === 400 || res.status === 401, ...message };
    }
    return { outcome: 'unavailable', key, status: res.status, ...message };
  } catch (error) {
    if (abort.signal.aborted) return { outcome: 'unavailable', key };
    return { outcome: 'unavailable', key, message: redact(networkReason(error), key) };
  } finally {
    clearTimeout(timer);
  }
}

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return undefined; }
}

/** What the provider said, in the shapes they use: `{error:{message}}`, `{error:"…"}`, `{message}`, and Gemini's one-element array. */
function providerMessage(body: unknown): string | undefined {
  const root = (Array.isArray(body) ? body[0] : body) as { error?: unknown; message?: unknown } | null | undefined;
  const error = root?.error as { message?: unknown } | string | undefined;
  for (const candidate of [typeof error === 'string' ? error : error?.message, root?.message]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return undefined;
}

/** Node's fetch says only "fetch failed"; the cause names the reason (a proxy, a certificate, no DNS). */
function networkReason(error: unknown): string {
  const { message, cause } = (error ?? {}) as { message?: unknown; cause?: { message?: unknown; code?: unknown } };
  const detail = cause?.message || cause?.code;
  return [message, detail].filter((part) => typeof part === 'string' && part).join(': ') || String(error);
}

function redact(message: string, key: string): string {
  const clean = message.split(key).join('***');
  return clean.length > MAX_MESSAGE ? `${clean.slice(0, MAX_MESSAGE)}…` : clean;
}
