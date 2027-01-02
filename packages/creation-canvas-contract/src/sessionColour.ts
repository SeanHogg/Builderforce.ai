/**
 * A session's colour, the same wherever the session is shown: its area in the World, the lists and the menu. A person's choice is the
 * hue of its area (`PlacedSessionArea`); until there is one, its id gives it. Pure.
 */

/** A whole number that is the id's own: what a session has for good, its colour and its seat, comes from it. */
export function numberOfId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (Math.imul(hash, 31) + id.charCodeAt(i)) >>> 0;
  return hash;
}

/** A colour of its own, the same for everyone and for good. The golden angle keeps ids that differ little far apart in colour. */
export const autoHue = (id: string): number => Math.round((numberOfId(id) * 137.508) % 360) % 360;

/** A session's colour. The hue is the person's choice; it marks (a dot, a line, the ground) and never carries text. */
export const sessionTone = (hue: number): string => `hsl(${hue}, 70%, 52%)`;
