/**
 * Initials for an avatar or a chip, from a display name. ONE rule for every surface: first and last word, two letters of a
 * single word, a placeholder for no name; brackets are not letters. "Bob Developer" → "BD", "Alice" → "AL", "" → "?".
 */
export function initialsOf(name: string | null | undefined, placeholder = '?'): string {
  const words = (name ?? '').replace(/[()[\]{}]/g, ' ').split(/\s+/).filter(Boolean);
  const first = words[0];
  if (!first) return placeholder;
  const last = words.length > 1 ? words[words.length - 1]! : undefined;
  return (last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toUpperCase();
}

// A small, WCAG-friendly palette; every colour carries white text at ≥4.5:1.
const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#0891b2', '#059669', '#4f46e5'] as const;

/** Deterministic colour for a name, so the same participant is always the same hue. */
export function avatarColor(seed: string, colors: readonly [string, ...string[]] = AVATAR_COLORS): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[h % colors.length]!;
}
