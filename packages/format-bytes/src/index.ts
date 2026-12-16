/**
 * THE byte-count formatter shared by the agent runtime, its control UI, the Brain and the knowledge view. Four copies
 * existed (the local-brain system check, the control UI's agent files panel, the Brain's run activity and the knowledge
 * view), each with its own units, rounding and handling of a bad size; this is the knowledge view's copy, extracted.
 *
 * The rule: 1024 steps through B, KB, MB, GB and TB. Whole numbers below `decimalsFrom` (default `KB`, so whole bytes),
 * one decimal from it on. Nothing smaller than `minUnit` (default `B`) is shown, so the local-brain check reads 0 bytes as
 * `0 KB`; nothing larger than `maxUnit` (default `TB`), so the Brain's run activity keeps reading `3072.0 KB`. A size that is not a positive finite number (0, negative, NaN, Infinity) reads as zero in `minUnit`: a caller
 * that wants an EMPTY or placeholder label for an unknown size guards before calling.
 */

export type ByteUnit = 'B' | 'KB' | 'MB' | 'GB' | 'TB';

const UNITS: readonly ByteUnit[] = ['B', 'KB', 'MB', 'GB', 'TB'];

export interface FormatBytesOptions {
  /** The smallest unit shown. Default `B`. */
  minUnit?: ByteUnit;
  /** The first unit shown with one decimal; every unit below it is a whole number. Default `KB`. */
  decimalsFrom?: ByteUnit;
  /** The largest unit shown: a bigger size stays in it (`3072.0 KB` with `KB`). Default `TB`. */
  maxUnit?: ByteUnit;
}

export function formatBytes(bytes: number, options: FormatBytesOptions = {}): string {
  let unit = UNITS.indexOf(options.minUnit ?? 'B');
  const decimalsFrom = UNITS.indexOf(options.decimalsFrom ?? 'KB');
  const maxUnit = UNITS.indexOf(options.maxUnit ?? 'TB');
  let value = Number.isFinite(bytes) && bytes > 0 ? bytes / 1024 ** unit : 0;
  while (value >= 1024 && unit < maxUnit) {
    value /= 1024;
    unit += 1;
  }
  return `${unit >= decimalsFrom ? value.toFixed(1) : String(Math.round(value))} ${UNITS[unit]}`;
}
