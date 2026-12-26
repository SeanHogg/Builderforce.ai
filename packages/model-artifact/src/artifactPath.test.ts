import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { foldedArtifactPath, hasLoneSurrogate, isSafeArtifactPath } from './artifactPath';

const golden = JSON.parse(readFileSync(new URL('../test-fixtures/manifest-golden.json', import.meta.url), 'utf8')) as {
  paths: { valid: string[]; invalid: string[] };
};

describe('isSafeArtifactPath — the ONE artifact-path rule', () => {
  it.each(golden.paths.valid)('regression: accepts the golden valid path %j', (path) => {
    expect(isSafeArtifactPath(path)).toBe(true);
  });

  it.each(golden.paths.invalid)('regression: refuses the golden invalid path %j', (path) => {
    expect(isSafeArtifactPath(path)).toBe(false);
  });

  it('regression: refuses a control character anywhere (U+0000–U+001F, U+007F)', () => {
    for (const bad of ['a\u0000b', 'a\tb', 'a/b\n', 'm\u001f.gguf', 'm\u007f.gguf']) expect(isSafeArtifactPath(bad)).toBe(false);
  });

  it('regression: refuses a lone UTF-16 surrogate, keeps a paired one', () => {
    for (const bad of ['a\ud800b', 'm\udc00.gguf', 'x/\ud83d', '\ude00/m.gguf']) expect(isSafeArtifactPath(bad)).toBe(false);
    expect(isSafeArtifactPath('\ud83d\ude00/m.gguf')).toBe(true);
  });

  it('regression: refuses a blank segment of any whitespace, NEL included — never trims', () => {
    for (const bad of [' ', 'a/\u00a0/b', 'a/\u0085', '\u3000/m.gguf', '\ufeff']) expect(isSafeArtifactPath(bad)).toBe(false);
    // Whitespace INSIDE a segment is not blank and not trimmed: the path is taken as written.
    expect(isSafeArtifactPath('my model.gguf')).toBe(true);
    expect(isSafeArtifactPath(' model.gguf')).toBe(true);
  });

  it('regression: refuses a trailing slash, an empty path and one over the length bound', () => {
    expect(isSafeArtifactPath('a/')).toBe(false);
    expect(isSafeArtifactPath('')).toBe(false);
    // The bound is 512 UTF-16 code units (the fixture's MAX_ARTIFACT_PATH_LENGTH rule).
    expect(isSafeArtifactPath('x'.repeat(512))).toBe(true);
    expect(isSafeArtifactPath('x'.repeat(513))).toBe(false);
    expect(isSafeArtifactPath(7)).toBe(false);
  });

  it('spells the whitespace set out: JS \\s plus U+0085', () => {
    // Tab, LF, VT, FF and CR are control characters, refused anywhere; the rest only make a segment blank.
    for (const ws of ['\t', '\n', '\v', '\f', '\r']) expect(isSafeArtifactPath(`a${ws}`)).toBe(false);
    for (const ws of [' ', '\u0085', '\u00a0', '\u1680', '\u2000', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff']) {
      expect(isSafeArtifactPath(`a/${ws}`)).toBe(false);
      expect(isSafeArtifactPath(`a/${ws}b`)).toBe(true);
    }
    expect(isSafeArtifactPath('a/\u200b')).toBe(true);
  });
});

describe('foldedArtifactPath — the ONE comparison key', () => {
  it('regression: the key of every character is its own key, and that of its other spellings', () => {
    // regression: U+1E9E folded to ß, whose own key is ss.
    const unstable: string[] = [];
    for (let code = 0; code <= 0x10ffff; code += 1) {
      if (code >= 0xd800 && code <= 0xdfff) continue;
      const char = String.fromCodePoint(code);
      const spellings = [char.normalize('NFD'), char.normalize('NFC'), char.toUpperCase(), char.toLowerCase()];
      // A character with one spelling is its own key.
      if (spellings.every((spelling) => spelling === char)) continue;
      const key = foldedArtifactPath(char);
      if ([key, ...spellings].some((spelling) => foldedArtifactPath(spelling) !== key)) unstable.push(`U+${code.toString(16)}`);
    }
    expect(unstable).toEqual([]);
  });

  it('regression: only the ROOT name is held to the completion marker\'s key', () => {
    expect(isSafeArtifactPath('manife\u017ft.json')).toBe(false);
    expect(isSafeArtifactPath('nested/manife\u017ft.json')).toBe(true);
  });
});

describe('hasLoneSurrogate — exported once, for every manifest string', () => {
  it('regression: finds an unpaired surrogate anywhere and passes a paired one', () => {
    for (const lone of ['\ud800', 'a\ud800b', 'x\udc00', '\udfff', 'ok\ud83d']) expect(hasLoneSurrogate(lone)).toBe(true);
    for (const fine of ['', 'plain', '\ud83d\ude00', 'a\ud83d\ude00b', '\ufffd']) expect(hasLoneSurrogate(fine)).toBe(false);
  });
});
