/**
 * THE byte-count formatter. Every byte size in the product renders through this package, with one rule and no
 * per-caller options.
 *
 * The rule: 1024 steps through B, KB, MB, GB and TB. Whole bytes below a kilobyte, one decimal from KB up, a space
 * between number and unit (`0 B`, `512 B`, `12.4 KB`, `3.0 MB`, `1.5 GB`). A value that would round to 1024 of a unit
 * reads as the next unit (`1023.6 B` is `1.0 KB`, never `1024 B`). A size that is not a positive finite number
 * (0, negative, NaN, Infinity) reads `0 B`: a caller that wants an empty or placeholder label guards before calling.
 *
 * `byteSize` is the same rule split into its number and its unit. `byteSizeIn` hands that pair to a surface that words
 * the unit through its own locale catalog ("2.0 Ko"). `formatBytes` is the pair joined with a space.
 */

export type ByteSizeUnit = 'B' | 'KB' | 'MB' | 'GB' | 'TB';

const UNITS: readonly ByteSizeUnit[] = ['B', 'KB', 'MB', 'GB', 'TB'];

const shown = (value: number, unit: number): string => (unit > 0 ? value.toFixed(1) : String(Math.round(value)));

export function byteSize(bytes: number): { value: string; unit: ByteSizeUnit } {
  let unit = 0;
  let value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  // Step up while the value, as it would be shown, reaches 1024.
  while (unit < UNITS.length - 1 && Number(shown(value, unit)) >= 1024) {
    value /= 1024;
    unit += 1;
  }
  return { value: shown(value, unit), unit: UNITS[unit]! };
}

/** The rule's number and unit, worded by the caller (a locale catalog's unit word). */
export function byteSizeIn(bytes: number, word: (unit: ByteSizeUnit, value: string) => string): string {
  const { value, unit } = byteSize(bytes);
  return word(unit, value);
}

export function formatBytes(bytes: number): string {
  return byteSizeIn(bytes, (unit, value) => `${value} ${unit}`);
}
