import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { reachableFiles, staticSpecifiers } from '../../../scripts/importGraph.mjs';

/**
 * `@builderforce/stage3d/pure` is for plain host logic and its node-environment tests: it
 * must stay free of React, three.js and the r3f packages, so importing it never loads a
 * renderer. Checked on source text over everything reachable from `room/pure.ts`.
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = /^(react|react-dom|three|@react-three\/.+)(\/.*)?$/;

describe('room/pure.ts', () => {
  it('regression: nothing reachable from it imports react, three or @react-three/*', () => {
    const files = reachableFiles(path.join(SRC, 'room', 'pure.ts'));
    expect(files.map((file) => path.basename(file))).toEqual(expect.arrayContaining(['roomSeating.ts', 'speechExcerpt.ts', 'isTypingTarget.ts']));
    const offenders = files.flatMap((file) => staticSpecifiers(readFileSync(file, 'utf8'), file)
      .filter((specifier) => RENDERER.test(specifier))
      .map((specifier) => `${path.basename(file)} → ${specifier}`));
    expect(offenders).toEqual([]);
  });
});
