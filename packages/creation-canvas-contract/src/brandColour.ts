/**
 * The colour maths behind brand capture, shared by its two readers: the api reads a website's declared
 * colours (`application/rfp/brandExtraction.ts`), the browser reads a logo's pixels (`lib/brandPalette.ts`).
 */

export interface Hsl { h: number; s: number; l: number }

/** `#rrggbb` for channels in 0..255: rounded, and clamped when out of range. */
export function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Channels in 0..255 as hue in degrees, saturation and lightness in 0..1. */
export function rgbToHsl(red: number, green: number, blue: number): Hsl {
  const r = red / 255, g = green / 255, b = blue / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/**
 * How brand-like a colour is: saturated, and neither near-white nor near-black (darker than `darkest` scores 0).
 * Greys, page backgrounds and body text all score ~0, which is the point.
 */
export function chromaScore({ s, l }: Hsl, darkest: number): number {
  if (l > 0.95 || l < darkest) return 0;
  const midness = 1 - Math.abs(l - 0.5) * 1.6;
  return s * Math.max(midness, 0.05);
}

/** Perceptual distance, so a palette is DIFFERENT colours rather than one colour and its near neighbours. */
export function hslDistance(a: Hsl, b: Hsl): number {
  const dh = Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h)) / 180;
  return Math.sqrt(dh * dh + (a.s - b.s) ** 2 + (a.l - b.l) ** 2);
}
