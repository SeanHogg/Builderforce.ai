import { describe, expect, it } from 'vitest';
import { presenceColorIndex } from './canvas/presenceColor';
import { seedFrom } from './diagramExcalidraw';
import { embedTask } from './modelRecallBias';

describe('regression: the FNV bucket hashes keep their pre-migration output', () => {
  it('presenceColorIndex: the empty id stays on the unsigned offset basis (slot 1), a real id is unchanged', () => {
    expect(presenceColorIndex('')).toBe(1);
    expect(presenceColorIndex('a')).toBe(0);
    expect(presenceColorIndex('hello')).toBe(3);
  });

  it('seedFrom: the empty id stays 166136261, a real id is unchanged', () => {
    expect(seedFrom('')).toBe(166136261);
    expect(seedFrom('a')).toBe(468965076);
    expect(seedFrom('hello')).toBe(1335831723);
  });

  it('embedTask: a token lands on the bucket and sign its signed hash always chose', () => {
    const a = embedTask('a');
    expect(a[212]).toBe(1);
    const hello = embedTask('hello');
    expect(hello[171]).toBe(-1);
  });
});
