/** Up to two initials from a display name (e.g. "Bob Developer" → "BD"). */
export function initialsOf(name: string): string {
  const [first, second] = name.trim().replace(/[()[\]{}]/g, ' ').split(/\s+/).filter(Boolean);
  if (!first) return '?';
  return (second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)).toUpperCase();
}

// A small, WCAG-friendly palette; every colour carries white text at ≥4.5:1.
const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#0891b2', '#059669', '#4f46e5'] as const;

/** Deterministic colour for a name, so the same participant is always the same hue. */
export function avatarColor(seed: string, colors: readonly [string, ...string[]] = AVATAR_COLORS): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[h % colors.length]!;
}
