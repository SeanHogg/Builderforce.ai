/**
 * The container's model relay for the launcher's `ai` resources (contract §6, `createLocalLauncher({ forwardAi })`):
 * the launcher page asks, THIS attaches the run-scoped tenant session host-side and streams the metered gateway's answer
 * back — the same relay the VS Code host uses (`clients/vscode/src/composerCommands/aiRelay.ts`), so a cloud workforce
 * thinks through the same gateway, meter and plan limits as every other host. The token is never in the page, never
 * logged and never part of an error message: a failure carries only the gateway's status.
 */

/** The gateway's OpenAI-compatible completions route, under the API origin. */
export const CHAT_COMPLETIONS_PATH = '/llm/v1/chat/completions';

/**
 * The container's platform call for the workforce's agent memory (`createLocalLauncher({ platformFetch })`, WC-G021): the
 * page asks, THIS calls the API with the run-scoped tenant session (the launcher only relays allowlisted workforce paths).
 * The token is never in the page nor in an error message.
 */
export function gatewayPlatformFetch({ apiBaseUrl, tenantToken, readJsonResponse, fetchImpl = fetch }) {
  const base = apiBaseUrl.replace(/\/$/, '');
  return async function platformFetch(request, signal) {
    const response = await fetchImpl(`${base}${request.path}`, {
      method: request.method ?? 'GET',
      headers: { Authorization: `Bearer ${tenantToken}`, ...(request.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      ...(request.body !== undefined ? { body: request.body } : {}),
      signal,
    });
    // The ONE reading of a platform answer (agent-workforce `readJsonResponse`, injected: this module runs unbundled).
    return readJsonResponse(response);
  };
}

export function gatewayForwardAi({ apiBaseUrl, tenantToken, fetchImpl = fetch }) {
  const url = `${apiBaseUrl.replace(/\/$/, '')}${CHAT_COMPLETIONS_PATH}`;
  return async function* forwardAi(request, signal) {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tenantToken}` },
      body: request.body,
      signal,
    });
    if (!response.ok || !response.body) throw new Error(`The model gateway answered ${response.status}.`);
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  };
}
