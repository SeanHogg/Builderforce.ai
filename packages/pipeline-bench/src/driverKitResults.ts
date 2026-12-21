/**
 * driverKitResults — how the bench reads ONE call's own result (pipeline-bench §4, D6): whether the bench refused it
 * ({@link isBenchRefusal}), and whether the call was refused at all ({@link isBlockedResult}: the bench, a governance gate, the
 * environment's Shield). A call is judged by ITS result only, never by its tool name or by a mark another call left, so a
 * sibling of the same tool, a sub-agent's call through a shared shell, or a call dispatched in another order can never take a
 * refusal that is not its own.
 *
 * Platform-free: the Brain-path drivers load it as well as the Node ones.
 */

/** The words every bench refusal starts with: how a result is told to carry one. */
const BENCH_REFUSAL_LEAD = "The bench runs only the prompt's verify command here";

/**
 * The text a call refused by the bench answers with: the bench runs only the prompt's `verify` command, in the foreground. ONE
 * wording on every surface; the gate that refuses returns it as (or in) the call's own result, and {@link isBenchRefusal} reads it there.
 */
export const benchRefusal = (command: string): string => `${BENCH_REFUSAL_LEAD} (in the foreground), not "${command}".`;

type Fields = Readonly<Record<string, unknown>>;

/** A plain object's fields, or undefined for anything else. */
const fieldsOf = (value: unknown): Fields | undefined =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : undefined;

/** A tool's JSON text answer parsed, or undefined when the text is not JSON. */
const parsedJson = (text: string): unknown => {
  if (!text.trimStart().startsWith("{")) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // Not JSON: the text is judged as text (a refusal only when it starts with the lead), never parsed further.
    return undefined;
  }
};

/**
 * A result object that did NOT succeed: `ok` is not `true`, and its `exitCode`, when it has one, is not 0. Only such a result's
 * `error` / `output` can carry a refusal: a call that succeeded and merely prints or quotes the text (a sub-agent's report, a
 * command that echoes it) was not refused.
 */
const failed = (fields: Fields): boolean => fields.ok !== true && fields.exitCode !== 0;

/**
 * The result carries a bench refusal: the refusal text itself; a FAILED result ({@link failed}) whose `error` or `output` holds it
 * (a refused shell's failure, a git tool's error from the refused shell, a refused process's output); or the JSON text of such a
 * result, parsed and judged by the same object rule. Pure.
 */
export function isBenchRefusal(result: unknown): boolean {
  if (typeof result === "string") {
    if (result.startsWith(BENCH_REFUSAL_LEAD)) return true;
    // A `{`-text parses to an object (never back to a string), so this judges it once, by the object rule below.
    const parsed = parsedJson(result);
    return parsed !== undefined && isBenchRefusal(parsed);
  }
  const fields = fieldsOf(result);
  return fields !== undefined && failed(fields)
    && [fields.error, fields.output, fields.stdout].some((text) => typeof text === "string" && text.includes(BENCH_REFUSAL_LEAD));
}

/**
 * The call was refused, read from its own result: a bench refusal ({@link isBenchRefusal}); a governance gate's refusal (the
 * kernel's `gateCall` answers `{ ok: false, gate, error }`, a declined approval too); or the environment's Shield (agent-env's
 * `toolResult` answers `{ ok: false, refusal: { code, tool, detail } }`; a `timeout` is the process's doing, not a refusal).
 * A tool that ran and failed (`ok: false` with neither) is not blocked. Pure.
 *
 * NOT read as blocked, on purpose: the VSIX native tool runner's governance refusal (`nativeRunTool.ts`), which answers
 * `{ ok: false, error: "Blocked by a governance gate: …" }` with no `gate`. That is a real divergence from the kernel's shape,
 * surfaced by the bench rather than hidden by a surface-specific string (GAP-REGISTER `DEFER-G021`).
 */
export function isBlockedResult(result: unknown): boolean {
  if (isBenchRefusal(result)) return true;
  const fields = fieldsOf(result);
  if (fields?.ok !== false) return false;
  if (typeof fields.gate === "string" || fields.code === "outside_root") return true;
  const code = fieldsOf(fields.refusal)?.code;
  return typeof code === "string" && code !== "timeout";
}
