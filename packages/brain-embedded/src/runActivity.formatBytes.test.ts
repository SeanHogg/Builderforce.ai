import { describe, expect, it } from 'vitest';
import { formatBytes } from './runActivity';

describe('formatBytes (the Brain size formatter is the shared one, capped at KB)', () => {
  it('regression: a size past a megabyte still reads in KB, exactly as before', () => {
    expect(formatBytes(3 * 1024 * 1024)).toBe('3072.0 KB');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2097152.0 KB');
  });

  it('regression: sizes below a megabyte read exactly as before', () => {
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });
});
