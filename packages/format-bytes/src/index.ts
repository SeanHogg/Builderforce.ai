/**
 * THE byte-count formatter. Every byte size in the product renders through this package, with one rule and no
 * per-caller options.
 *
 * The rule: 1024 steps through B, KB, MB, GB and TB. Whole bytes below a kilobyte, one decimal from KB up, a space
 * between number and unit (`0 B`, `512 B`, `12.4 KB`, `3.0 MB`, `1.5 GB`). A size that is not a positive finite number
 * (0, negative, NaN, Infinity) reads `0 B`: a caller that wants an empty or placeholder label guards before calling.
 *
 * `byteSize` is the same rule split into its number and its unit, for a surface that words the unit through its own
 * locale catalog ("2.0 Ko"). `formatBytes` is that pair joined with a space.
 */

export type ByteSizeUnit = 'B' | 'KB' | 'MB' | 'GB' | 'TB';

const UNITS: readonly ByteSizeUnit[] = ['B', 'KB', 'MB', 'GB', 'TB'];

export function byteSize(bytes: number): { value: string; unit: ByteSizeUnit } {
  let unit = 0;
  let value = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return { value: unit > 0 ? value.toFixed(1) : String(Math.round(value)), unit: UNITS[unit]! };
}

export function formatBytes(bytes: number): string {
  const { value, unit } = byteSize(bytes);
  return `${value} ${unit}`;
}
