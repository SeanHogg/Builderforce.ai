import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { reachableFiles, staticSpecifiers } from '../../../../scripts/importGraph.mjs';

/**
 * `@builderforce/stage3d/kit` is what the knowledge graph's compute worker imports (the label LOD, the depth constant, the
 * placement contract): it must stay free of React, three.js and the r3f packages at RUNTIME, so a worker bundle never
 * ships a renderer. Type-only imports are erased and skipped. Checked on source text over everything reachable from
 * `kit/index.ts`, the way `pureRendererFree.test.ts` guards `/pure`.
 */
const KIT = path.dirname(fileURLToPath(import.meta.url));
const RENDERER = /^(react|react-dom|three|troika-three-text|@react-three\/.+)(\/.*)?$/;

describe('kit/index.ts', () => {
  it('regression: nothing reachable from it imports react, three, troika or @react-three/* at runtime', () => {
    const files = reachableFiles(path.join(KIT, 'index.ts'));
    expect(files.map((file) => path.basename(file))).toEqual(expect.arrayContaining(['rig.ts', 'pick.ts', 'lod.ts', 'tokens.ts', 'depth.ts']));
    const offenders = files.flatMap((file) => staticSpecifiers(readFileSync(file, 'utf8'), file)
      .filter((specifier) => RENDERER.test(specifier))
      .map((specifier) => `${path.basename(file)} → ${specifier}`));
    expect(offenders).toEqual([]);
  });

  it('regression: the one rig, label pass and picker live here, not in the knowledge graph view', () => {
    const view = path.resolve(KIT, '../../../knowledge-graph-view/src/stage');
    for (const moved of ['rig/rig.ts', 'rig/gestures.ts', 'labels/runs.ts', 'labels/troika.ts', 'pick.ts', 'pickGrid.ts', 'tween.ts', 'depth.ts', 'fonts.ts']) {
      expect(() => readFileSync(path.join(view, moved), 'utf8'), moved).toThrow();
    }
  });
});
