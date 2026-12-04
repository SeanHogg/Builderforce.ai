/** ACP's JSON-RPC error code for "authenticate first" (the SDK's `RequestError.authRequired`). */
export const ACP_AUTH_REQUIRED_CODE = -32000;

/** Whole words only: "author" and "OAuth" in a stderr tail are not a sign-in request. */
const AUTH_WORDING = /\b(?:auth(?:entication|enticate|orization|orisation)?|sign[ -]?in|log[ -]?in|credentials?|api key|unauthori[sz]ed)\b/i;

/**
 * Is this failure the agent saying the person has not signed in? Judged from a JSON-RPC error reply only (it carries a numeric
 * `code`): the auth-required code, or an auth word in that reply's message. A process-exit reason (a stderr tail) has no code and is
 * never one. Only meaningful for an agent that advertised `authMethods`: the caller checks that.
 */
export function isAuthFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code !== "number") return false;
  return code === ACP_AUTH_REQUIRED_CODE || (typeof message === "string" && AUTH_WORDING.test(message));
}

/** The agent needs the person to sign in to its own CLI before it can take a turn. */
export class AcpAuthRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AcpAuthRequiredError";
  }
}

/** The agent cannot be started on this machine (its command is not installed, or not registered). */
export class AgentUnavailableError extends Error {
  constructor(
    readonly agentId: string,
    readonly label: string,
    /** The command that was not found, named in the remedy. */
    readonly command: string,
    message: string,
  ) {
    super(message);
    this.name = "AgentUnavailableError";
  }
}
