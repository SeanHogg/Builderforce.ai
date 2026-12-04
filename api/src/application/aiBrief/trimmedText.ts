/** A model-supplied string trimmed and capped at `max` chars, or null when it is not a string or is blank. */
export function trimmedText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}
