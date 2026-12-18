/**
 * ONE copy of "flatten whitespace and clip": the free text an event, a status line or a said line carries is a signal, not
 * a transcript. Lives in this lowest shared package because both the workforce's event log (`@builderforce/agent-workforce`)
 * and the Agent World's protocol (`@builderforce/agent-world`) already depend on it.
 */

/** At most this many characters of free text (a task, an output, a summary, a said line) travel on an event. */
export const TEXT_LIMIT = 280;

export function clipText(value: string, limit = TEXT_LIMIT, budget: 'including-ellipsis' | 'content' = 'including-ellipsis'): string {
  const flat = value.replace(/\s+/g, ' ').trim();
  return flat.length > limit ? `${flat.slice(0, budget === 'content' ? limit : limit - 1)}…` : flat;
}
