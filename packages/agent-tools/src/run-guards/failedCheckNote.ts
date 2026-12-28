/**
 * The one note a FAILED post-edit check adds to a tool result: a headline naming the check, then at most
 * `cap` finding lines and a "…and N more" tail. The cloud/agent-run verifier (policy errors) and the
 * brain-embedded diagnostics port (check findings) differ only in WHAT they list, never in this shape.
 */
export function failedCheckNote(label: string, lines: readonly string[], cap = 5): string {
  const shown = lines.slice(0, cap).map((l) => `- ${l}`);
  const more = lines.length > cap ? `\n- …and ${lines.length - cap} more` : "";
  return `Post-edit check FAILED (${label}) — fix this before building on it:\n${shown.join("\n")}${more}`;
}
