import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_ARTIFACT_PATH_LENGTH, isSafeArtifactPath, isWhitespaceChar } from './artifactPath';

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

  it('regression: refuses a blank segment of any whitespace, NEL included — never trims', () => {
    for (const bad of [' ', 'a/\u00a0/b', 'a/\u0085', '\u3000/m.gguf', '\ufeff']) expect(isSafeArtifactPath(bad)).toBe(false);
    // Whitespace INSIDE a segment is not blank and not trimmed: the path is taken as written.
    expect(isSafeArtifactPath('my model.gguf')).toBe(true);
    expect(isSafeArtifactPath(' model.gguf')).toBe(true);
  });

  it('regression: refuses a trailing slash, an empty path and one over the length bound', () => {
    expect(isSafeArtifactPath('a/')).toBe(false);
    expect(isSafeArtifactPath('')).toBe(false);
    expect(isSafeArtifactPath('x'.repeat(MAX_ARTIFACT_PATH_LENGTH))).toBe(true);
    expect(isSafeArtifactPath('x'.repeat(MAX_ARTIFACT_PATH_LENGTH + 1))).toBe(false);
    expect(isSafeArtifactPath(7)).toBe(false);
  });

  it('spells the whitespace set out: JS \\s plus U+0085', () => {
    for (const ws of ['\t', '\n', '\v', '\f', '\r', ' ', '\u0085', '\u00a0', '\u1680', '\u2000', '\u200a', '\u2028', '\u2029', '\u202f', '\u205f', '\u3000', '\ufeff']) {
      expect(isWhitespaceChar(ws)).toBe(true);
    }
    expect(isWhitespaceChar('a')).toBe(false);
    expect(isWhitespaceChar('\u200b')).toBe(false);
  });
});
