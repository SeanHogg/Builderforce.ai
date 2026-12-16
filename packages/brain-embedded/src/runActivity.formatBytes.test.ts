import { describe, expect, it } from 'vitest';
import { midRunNotice } from './runActivity';

// The pure formatBytes cases live in packages/format-bytes/src/index.test.ts; this file keeps the Brain's own output.
describe('the composing note reads sizes with the one shared rule', () => {
  it('regression: the live composing note reads a 3 MB argument as 3.0 MB', () => {
    const notice = midRunNotice({ phase: 'composing', label: 'write_file', bytes: 3 * 1024 * 1024, startedAt: 0, step: 1 }, 1_000);
    expect(notice).toContain('3.0 MB of arguments so far');
  });
});
