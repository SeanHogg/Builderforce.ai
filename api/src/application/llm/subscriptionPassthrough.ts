/**
 * The gateway's two raw vendor passthroughs — the calls it makes straight to a vendor with the
 * TENANT's own credential (no cascade): OpenAI Responses on a ChatGPT/Codex subscription and
 * Anthropic Messages on an API key or Claude Pro/Max OAuth token. The routes decide WHEN to
 * pass through; the vendor URLs, auth headers and OAuth quirks live here.
 */
import { withClaudeCodeSystemPrompt, ANTHROPIC_OAUTH_BETA } from './anthropicOAuth';
import type { AnthropicResolution } from './tenantProviderKeyService';

const CODEX_RESPONSES_URL = 'https://chatgpt.com/backend-api/codex/responses';
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_ANTHROPIC_VERSION = '2023-06-01';

/** POST a Responses body to the Codex backend as the connected ChatGPT account (`store: false`). */
export function postCodexResponses(
  auth: { accessToken: string; accountId: string },
  body: Record<string, unknown>,
  accept: string | undefined,
): Promise<Response> {
  return fetch(CODEX_RESPONSES_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${auth.accessToken}`,
      'ChatGPT-Account-Id': auth.accountId,
      accept: accept ?? 'application/json',
    },
    body: JSON.stringify({ ...body, store: false }),
  });
}

/** The caller headers a Messages passthrough honours. */
export interface AnthropicCallerHeaders {
  anthropicVersion?: string | undefined;
  anthropicBeta?: string | undefined;
}

/**
 * POST an Anthropic Messages request with the tenant's credential. An OAuth subscription token
 * needs the Claude Code identity as the first system block and the oauth beta flag merged into
 * the caller's own; an API key passes the caller's body through verbatim.
 */
export function postAnthropicMessages(
  auth: NonNullable<AnthropicResolution['auth']>,
  parsed: Record<string, unknown>,
  bodyText: string,
  caller: AnthropicCallerHeaders,
): Promise<Response> {
  const isOAuth = auth.mode === 'oauth';
  const outboundBody = isOAuth ? JSON.stringify(withClaudeCodeSystemPrompt(parsed)) : bodyText;
  const callerBeta = caller.anthropicBeta;
  const betaHeader = isOAuth
    ? (callerBeta && !callerBeta.includes(ANTHROPIC_OAUTH_BETA) ? `${callerBeta},${ANTHROPIC_OAUTH_BETA}` : ANTHROPIC_OAUTH_BETA)
    : callerBeta;
  return fetch(ANTHROPIC_MESSAGES_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(isOAuth ? { authorization: `Bearer ${auth.accessToken}` } : { 'x-api-key': auth.key }),
      'anthropic-version': caller.anthropicVersion ?? DEFAULT_ANTHROPIC_VERSION,
      ...(betaHeader ? { 'anthropic-beta': betaHeader } : {}),
    },
    body: outboundBody,
  });
}
