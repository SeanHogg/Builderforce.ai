import { describe, expect, it } from 'vitest';
import { formatBytes } from '@builderforce/format-bytes';
import { midRunNotice } from './runActivity';

describe('formatBytes (the Brain reads sizes with the one shared rule)', () => {
  it('regression: a size past a megabyte reads in MB and GB, no longer capped at KB', () => {
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    // regression: one byte format everywhere (2026-12-16)
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GB');
  });

  it('regression: sizes below a megabyte read exactly as before', () => {
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });

  it('regression: the live composing note reads a 3 MB argument as 3.0 MB', () => {
    const notice = midRunNotice({ phase: 'composing', label: 'write_file', bytes: 3 * 1024 * 1024, startedAt: 0, step: 1 }, 1_000);
    expect(notice).toContain('3.0 MB of arguments so far');
  });
});
