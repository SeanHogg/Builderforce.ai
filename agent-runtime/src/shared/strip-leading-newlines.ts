/** Drops leading `\n` characters only; other leading whitespace (indentation) stays. */
export function stripLeadingNewlines(value: string): string {
  let i = 0;
  while (i < value.length && value[i] === "\n") {
    i++;
  }
  return i > 0 ? value.slice(i) : value;
}
