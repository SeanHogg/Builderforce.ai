/** Wire constants shared by the Anthropic vendor's request, error and call modules. */

export const ENDPOINT = 'https://api.anthropic.com/v1/messages';

/**
 * Sentinel the vendor env-resolution encodes a SUBSCRIPTION (OAuth) credential
 * with, so `call()` — which only receives the resolved `apiKey` string, never the
 * env — can tell a subscription bearer token apart from an `sk-ant-…` API key and
 * pick the right auth header. Mirrors the Google OAuth precedent of carrying
 * structured auth inside the apiKey string. An Anthropic API key never starts with
 * this, and an OAuth access token (`sk-ant-oat…`) is prefixed by `apiKeyFrom`. */
export const OAUTH_APIKEY_PREFIX = 'oauth:';
/** Anthropic API version header — pinned (the Messages shape we translate to is
 *  stable across this version). */
export const ANTHROPIC_VERSION = '2023-06-01';
/** Anthropic returns 529 for "overloaded" — retryable like the 5xx family, but it
 *  is outside the shared `CASCADE_STATUSES` set (which is OpenRouter-shaped). */
export const OVERLOADED_STATUS = 529;
