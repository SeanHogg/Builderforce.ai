/**
 * How the bench reads a thrown value: ONE leaf module (no imports), so the CLI's cassette store and the driver kit share it
 * without the store loading the kit's agent-run dependency.
 */

/** An error's message, or the thrown value as text. */
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * A thrown value's own name (`AbortError` for a `DOMException` abort, `CassetteMissError`, …), or `undefined` for a plain
 * `Error` or a value that carries no name: the generic name says nothing a message does not.
 */
export const errorNameOf = (error: unknown): string | undefined => {
  const name = (error as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" && name !== "" && name !== "Error" ? name : undefined;
};
