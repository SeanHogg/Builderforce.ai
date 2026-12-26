import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collidingPaths } from './artifactFileSet';
import { isSafeArtifactPath } from './artifactPath';

const { fileSets } = JSON.parse(readFileSync(new URL('../test-fixtures/manifest-golden.json', import.meta.url), 'utf8')) as {
  fileSets: { valid: Array<{ note: string; files: string[] }>; conflicting: Array<{ note: string; files: string[]; conflict: [string, string] }> };
};

describe('collidingPaths — the ONE file-set rule', () => {
  it.each(fileSets.valid.map((c) => [c.note, c.files] as const))('regression: accepts the golden set: %s', (_note, files) => {
    expect(collidingPaths(files)).toBeUndefined();
    expect(collidingPaths([...files].reverse())).toBeUndefined();
  });

  it.each(fileSets.conflicting.map((c) => [c.note, c] as const))('regression: refuses the golden set: %s', (_note, c) => {
    expect(collidingPaths(c.files)).toEqual(c.conflict);
    // Whatever order the files are listed in, the set is refused.
    expect(collidingPaths([...c.files].reverse())).toBeDefined();
  });

  it('every golden set holds only paths that are safe on their own', () => {
    for (const { files } of [...fileSets.valid, ...fileSets.conflicting]) for (const file of files) expect([file, isSafeArtifactPath(file)]).toEqual([file, true]);
  });

  it('no file, or one, never conflicts', () => {
    expect(collidingPaths([])).toBeUndefined();
    expect(collidingPaths(['a/b/c.bin'])).toBeUndefined();
  });

  it('regression: a name an object inherits is a plain name', () => {
    expect(collidingPaths(['constructor', '__proto__/a', 'toString/b'])).toBeUndefined();
  });

  it('regression: one walk per path: folding work grows with the segments, not with the pairs of files', () => {
    // Counted, never timed: each path is split a fixed number of times however many files there are.
    let splits = 0;
    const counted = (text: string): string => {
      const spy = Object(text) as string;
      Object.defineProperty(spy, 'split', { value: (by: string) => { splits += 1; return text.split(by); } });
      return spy;
    };
    const files = Array.from({ length: 2000 }, (_, i) => counted(`deep/er/${i}/m.bin`));
    expect(collidingPaths(files)).toBeUndefined();
    expect(splits).toBe(files.length);
  });
});
