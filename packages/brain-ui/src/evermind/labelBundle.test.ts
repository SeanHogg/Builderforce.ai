import { describe, expect, it } from 'vitest';
import { evermindLabelsFromBundle, sizeWords } from './labelBundle';
import { DEFAULT_EVERMIND_LABELS } from './types';

describe('evermindLabelsFromBundle', () => {
  it('maps static strings and fills named placeholders in the parametric ones', () => {
    const labels = evermindLabelsFromBundle({
      'ev.tabTeach': 'Lehren',
      'ev.statusSeeded': 'Lernt · v{version}',
      'ev.flushedN': '{merged} in v{version}',
      // regression: one byte format everywhere (2026-12-16)
      'ev.importDone': '{absorbed}/{compacted} v{version} ~{saved}',
      'ev.sizeKB': '{n} Ko',
      'ev.taughtTeacherFault': '{model}: {reason}',
      'other.key': 'ignored',
    });
    expect(labels.tabTeach).toBe('Lehren');
    expect(labels.statusSeeded?.(7)).toBe('Lernt · v7');
    expect(labels.flushedN?.(3, 12)).toBe('3 in v12');
    // regression: one byte format everywhere (2026-12-16)
    expect(labels.importDone?.(5, 9, 4, '1.2 KB')).toBe('5/4 v9 ~1.2 KB');
    expect(labels.sizeKB).toBe('{n} Ko');
    expect(labels.taughtTeacherFault?.('gpt', 'timeout')).toBe('gpt: timeout');
    expect(Object.keys(labels)).not.toContain('key');
  });

  it('regression: one byte format everywhere (2026-12-16) — sizeWords reads the shared rule in the console unit words', () => {
    expect(sizeWords(DEFAULT_EVERMIND_LABELS, 1229)).toBe('1.2 KB');
    expect(sizeWords(DEFAULT_EVERMIND_LABELS, 300)).toBe('300 B');
    expect(sizeWords(DEFAULT_EVERMIND_LABELS, 3 * 1024 * 1024)).toBe('3.0 MB');
    expect(sizeWords({ ...DEFAULT_EVERMIND_LABELS, sizeKB: '{n} Ko' }, 2048)).toBe('2.0 Ko');
  });

  it('leaves out what the bundle lacks, so the console keeps its English default', () => {
    const labels = evermindLabelsFromBundle({});
    expect(labels).toEqual({});
  });
});
