/**
 * The next free `<kind>-<n>` id among `items` — one past the highest `n` already used for that kind. The ONE rule both the
 * room designer's furniture and the world scene's props name a new piece by.
 */
export function nextKindId(items: readonly { id: string }[], kind: string): string {
  let max = 0;
  const re = new RegExp(`^${kind}-(\\d+)$`);
  for (const item of items) {
    const m = re.exec(item.id);
    if (m) max = Math.max(max, Number.parseInt(m[1] ?? '0', 10));
  }
  return `${kind}-${max + 1}`;
}
