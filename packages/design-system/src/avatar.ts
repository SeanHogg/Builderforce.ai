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

const EYE = 'linear-gradient(var(--stage-object-ink, var(--bf-surface)), var(--stage-object-ink, var(--bf-surface)))';

/** The head of an agent's figure, as the World draws it: two eyes on the agent's colour. `size`: its width, px. */
export function agentHeadPaint(colour: string, size: number): { height: number; borderRadius: number; fontSize: number; background: string } {
  const eye = `${size * 0.175}px ${size * 0.3}px no-repeat`;
  return {
    height: size * 0.9, borderRadius: size * 0.25, fontSize: 0,
    background: `${EYE} 26% 48% / ${eye}, ${EYE} 74% 48% / ${eye}, ${colour}`,
  };
}

// A small, WCAG-friendly palette; every colour carries white text at ≥4.5:1.
const AVATAR_COLORS = ['#2563eb', '#7c3aed', '#db2777', '#dc2626', '#ea580c', '#0891b2', '#059669', '#4f46e5'] as const;

/** Deterministic colour for a name, so the same participant is always the same hue. */
export function avatarColor(seed: string, colors: readonly [string, ...string[]] = AVATAR_COLORS): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return colors[h % colors.length]!;
}
