/**
 * The bridge's request TIMEOUT as a recognisable error (pure: no `acquireVsCodeApi`, so tests import it directly).
 * A caller that legitimately waits longer than one round-trip's budget (the history waiting on a long first store open)
 * tells "the host has not answered yet" apart from "the host answered with a refusal" through {@link isRequestTimeout}.
 */

const REQUEST_TIMEOUT_NAME = 'BridgeRequestTimeout';

/** The rejection of a request the host did not answer within the transport's budget. */
export function requestTimeoutError(type: string): Error {
  const error = new Error(`Request "${type}" timed out`);
  error.name = REQUEST_TIMEOUT_NAME;
  return error;
}

/** True only for {@link requestTimeoutError}: a host refusal or a torn-down webview is not a timeout. */
export function isRequestTimeout(error: unknown): boolean {
  return error instanceof Error && error.name === REQUEST_TIMEOUT_NAME;
}
