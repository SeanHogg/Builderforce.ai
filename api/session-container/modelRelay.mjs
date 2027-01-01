/**
 * The container's model relay for the launcher's `ai` resources (contract §6, `createLocalLauncher({ forwardAi })`):
 * the launcher page asks, THIS attaches the run-scoped tenant session host-side and streams the metered gateway's answer
 * back — the same relay the VS Code host uses (`clients/vscode/src/composerCommands/aiRelay.ts`), so a cloud workforce
 * thinks through the same gateway, meter and plan limits as every other host. The token is never in the page, never
 * logged and never part of an error message: a failure carries only the gateway's status.
 */

/** The gateway's OpenAI-compatible completions route, under the API origin. */
export const CHAT_COMPLETIONS_PATH = '/llm/v1/chat/completions';

const CANVAS_TOOL_PATH = '/api/workforce/canvas-tool';

/**
 * The board pin (WC-G022): a launcher page may only run canvas tools on THIS run's own board. The page is untrusted code
 * holding a relay, and the session is the schedule owner's, so a canvas-tool request naming any other board of the tenant
 * is refused host-side, before the API is called. Returns the refusal reason, or null when the request is not a canvas-tool
 * call or names the run's board. A run with no board (`boardSessionId` absent) admits no canvas-tool call.
 *
 * `agentRefs` is given for the page's own calls: the agents its manifest declares, the only ones it may act as. The session's
 * assigned agents run on the host side (`sessionAgents.mjs`), through a call of their own without that list.
 */
export function canvasToolPinProblem(request, boardSessionId, agentRefs) {
  const [path] = String(request?.path ?? '').split('?');
  if (path !== CANVAS_TOOL_PATH) return null;
  let named;
  try {
    named = JSON.parse(request.body ?? '');
  } catch {
    return 'The canvas tool request is not valid JSON.';
  }
  if (!boardSessionId || named?.sessionId !== boardSessionId) return "A canvas tool may only run on this run's own board.";
  if (agentRefs && !agentRefs.includes(named.agent?.id)) return "A canvas tool may only run for an agent the app's manifest declares.";
  return null;
}

/**
 * The container's platform call for the workforce's agent memory (`createLocalLauncher({ platformFetch })`, WC-G021): the
 * page asks, THIS calls the API with the run-scoped tenant session (the launcher only relays allowlisted workforce paths).
 * The token is never in the page nor in an error message.
 */
export function gatewayPlatformFetch({ apiBaseUrl, tenantToken, readJsonResponse, boardSessionId, agentRefs, fetchImpl = fetch }) {
  const base = apiBaseUrl.replace(/\/$/, '');
  return async function platformFetch(request, signal) {
    const problem = canvasToolPinProblem(request, boardSessionId, agentRefs);
    if (problem) throw new Error(problem);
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
