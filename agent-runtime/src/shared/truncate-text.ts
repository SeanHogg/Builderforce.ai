/** Text cut to at most `max` characters, the last three of them "..." when the cap leaves room for it. */
export function truncateWithDots(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  return max <= 3 ? value.slice(0, max) : `${value.slice(0, max - 3)}...`;
}

/**
 * THE head cut for a text with a character cap: the first `max` characters, whether it was cut, and the original
 * length (for a "showing N of M" note). Runtime-agnostic, with no imports, so web_fetch (Node) and the control UI's tool
 * stream and markdown renderer (browser) share it. A negative cap keeps nothing.
 */
export function truncateText(
  value: string,
  max: number,
): {
  text: string;
  truncated: boolean;
  total: number;
} {
  if (value.length <= max) {
    return { text: value, truncated: false, total: value.length };
  }
  return { text: value.slice(0, Math.max(0, max)), truncated: true, total: value.length };
}

/** At most `maxLen` code points, ending in "…" when cut; never splits a surrogate pair (table cells). */
export function shortenText(value: string, maxLen: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxLen) {
    return value;
  }
  return `${chars.slice(0, Math.max(0, maxLen - 1)).join("")}…`;
}

/** The text on one line (whitespace runs collapsed), at most `maxLen` characters, ending in "…" when cut. */
export function shortenToOneLine(value: string, maxLen: number): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  return oneLine.length <= maxLen ? oneLine : `${truncateText(oneLine, maxLen - 1).text}…`;
}
