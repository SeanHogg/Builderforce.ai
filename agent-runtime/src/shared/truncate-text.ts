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
