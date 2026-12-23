/**
 * ONE reading of an OpenAI-compatible `finish_reason`, and of whether a completion was cut short.
 *
 * Owned here, beside the malformed-call handling that consumes it (`malformedCall.ts`), because
 * every model transport needs the same answer: the Brain's streaming client
 * (`@seanhogg/builderforce-brain-embedded`, which re-exports these) and the agent environment's
 * JSON relay (`@builderforce/agent-env` `relayModelTransport.ts`). Two copies had drifted: the
 * relay read only `"length"` and missed every other vendor spelling.
 *
 * A turn that ends without tool calls is not automatically a turn where the model
 * chose to speak. Two stop reasons mean the opposite — the model was INTERRUPTED
 * mid-output — and they need the opposite recovery from a normal empty answer:
 *
 *  - TRUNCATED: the response hit the output-token ceiling. Vendors spell this
 *    `length` (OpenAI-compatible), `max_tokens` (Anthropic) and `MAX_TOKENS`
 *    (Google). A tool call cut off here never reaches the caller at all, because
 *    its JSON arguments are incomplete — which is exactly how a canvas turn that
 *    was authoring a real artifact appears as "the model just didn't call a tool".
 *  - MALFORMED_TOOL_CALL: the model tried to call a tool and emitted arguments the
 *    provider could not parse (Gemini's `MALFORMED_FUNCTION_CALL`). Also an
 *    attempted action, not a spoken answer.
 *
 * Vendors are compared case-insensitively and by normalised shape so a new spelling
 * of the same condition does not silently degrade to "the model answered".
 */
export type TurnInterruption = "truncated" | "malformed-tool-call";

const TRUNCATED_REASONS = new Set(["length", "max_tokens", "maxtokens", "model_length", "output_limit"]);
const MALFORMED_TOOL_CALL_REASONS = new Set(["malformed_function_call", "malformed_tool_call", "invalid_tool_call"]);
/** A vendor that said the model STOPPED on its own: never overridden by the ceiling inference below. */
const NATURAL_STOP_REASONS = new Set(["stop", "end_turn", "stop_sequence", "eos", "complete"]);
/** How far past the ceiling a completion may count and still be read as cut AT it (see `completionInterruption`). */
const CEILING_SLACK_TOKENS = 1;

const normalise = (finishReason: string | null | undefined): string =>
  (finishReason ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");

/** The reason this turn was cut short, or `null` when it ended on its own terms. */
export function turnInterruption(finishReason: string | null | undefined): TurnInterruption | null {
  const reason = normalise(finishReason);
  if (!reason) return null;
  if (TRUNCATED_REASONS.has(reason)) return "truncated";
  if (MALFORMED_TOOL_CALL_REASONS.has(reason)) return "malformed-tool-call";
  return null;
}

/**
 * The reason a COMPLETION was cut short: its finish reason, or — when the vendor's finish
 * reason does not say so, and does not say the model stopped on its own — its completion
 * tokens having reached the ceiling the gateway sent it with (`maxTokens`, from the gateway's
 * `_builderforce` frame or envelope; the plan / guest clamp a client cannot see).
 *
 * Measured 2026-12-23: four Canvas turns on `nvidia/nemotron-3-ultra-550b-a55b:free` of EXACTLY
 * 3,200 completion tokens (the guest tool-turn ceiling), every file-writing call cut mid-JSON,
 * every one reported `finish_reason: "tool_calls"` — so the model was told "not valid JSON" and
 * re-sent the same oversized call instead of being told it was cut off. An explicit `stop` at the
 * ceiling is the vendor saying the answer ended there, and is believed.
 *
 * Only a completion AT the ceiling is inferred cut off: one clearly PAST it proves the ceiling was
 * never enforced (a vendor that ignores or omits it), so it is not evidence of a cut. One token of
 * slack is allowed because some engines count a trailing end/special token past the limit.
 */
export function completionInterruption(turn: {
  finishReason: string | null | undefined;
  completionTokens?: number;
  maxTokens?: number;
}): TurnInterruption | null {
  const said = turnInterruption(turn.finishReason);
  if (said) return said;
  if (NATURAL_STOP_REASONS.has(normalise(turn.finishReason))) return null;
  const { maxTokens: ceiling, completionTokens: used } = turn;
  if (ceiling === undefined || ceiling <= 0 || used === undefined) return null;
  return used >= ceiling && used <= ceiling + CEILING_SLACK_TOKENS ? "truncated" : null;
}

/** The response hit the output-token ceiling — its text and any tool call are incomplete. */
export function isTruncatedTurn(finishReason: string | null | undefined): boolean {
  return turnInterruption(finishReason) === "truncated";
}

/** The model attempted a tool call the provider could not parse. */
export function isMalformedToolCall(finishReason: string | null | undefined): boolean {
  return turnInterruption(finishReason) === "malformed-tool-call";
}
