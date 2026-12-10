import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readSourcePackages } from '../../../../scripts/sourcePackages.mjs';
import { isAssetSpecifier, resolveRelativeOnly, resolveSourceFile, unresolved, walkStaticGraph } from '../../../../scripts/importGraph.mjs';

/**
 * regression: the physics engine must stay out of the room's chunk. Walking is lazy
 * (`import('@builderforce/stage3d/walk')`) and so is a played level; this walks the STATIC
 * import graph from `CanvasRoomSurface.tsx` and fails the moment any file reachable
 * without a dynamic `import()` imports `@react-three/rapier` or the walk subpath.
 * Type-only imports are erased and are not edges.
 *
 * It cannot pass by not looking: workspace packages resolve through the same registry the
 * bundlers use (`readSourcePackages`), and a relative, `@/` or `@builderforce/*` specifier
 * that resolves to nothing THROWS. Only asset imports (css, json, images) are skipped.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_SRC = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(HERE, '../../../..');

const FORBIDDEN = /^(@react-three\/rapier|@builderforce\/stage3d\/walk)$/;

const SOURCE_PACKAGES = new Map(
  (readSourcePackages(REPO_ROOT) as Array<{ specifier: string; entry: string }>).map((entry) => [entry.specifier, entry.entry]),
);

/** Where a specifier lives, null for an npm package or an asset, a throw for one that does not resolve. */
function resolveImport(specifier: string, from: string): string | null {
  if (isAssetSpecifier(specifier)) return null;
  if (specifier.startsWith('@/')) {
    const target = resolveSourceFile(path.join(FRONTEND_SRC, specifier.slice(2)));
    if (!target) throw unresolved(path.relative(REPO_ROOT, from), specifier);
    return target;
  }
  if (specifier.startsWith('@builderforce/')) {
    const target = SOURCE_PACKAGES.get(specifier);
    if (!target || !existsSync(target)) throw unresolved(path.relative(REPO_ROOT, from), specifier);
    return target;
  }
  return resolveRelativeOnly(specifier, from);
}

/** The first static chain from `entry` to a forbidden specifier (or null), and every file visited. */
const walk = (entry: string) => walkStaticGraph(entry, {
  resolve: resolveImport,
  forbidden: FORBIDDEN,
  label: (file: string) => path.relative(REPO_ROOT, file).replace(/\\/g, '/'),
}) as { chain: string[] | null; reached: Set<string> };

describe('CanvasRoomSurface static import graph', () => {
  it('regression: never reaches @react-three/rapier or @builderforce/stage3d/walk', () => {
    const { chain, reached } = walk(path.join(HERE, 'CanvasRoomSurface.tsx'));
    expect(chain).toBeNull();
    // The walk really went through the shared stage, not around it.
    const files = [...reached].map((file) => path.relative(REPO_ROOT, file).replace(/\\/g, '/'));
    expect(files).toContain('packages/stage3d/src/StageViewport.tsx');
    expect(files).toContain('packages/stage3d/src/room/RoomScene.tsx');
  });

  it('can see a violation: the level viewer reaches the walker statically', () => {
    const { chain } = walk(path.join(HERE, 'world3d', 'WorldViewport.tsx'));
    expect(chain?.at(-1)).toMatch(FORBIDDEN);
  });

  it('regression: a relative import of a real .mjs source resolves (and a TS twin still wins)', () => {
    const dir = path.join(REPO_ROOT, 'packages', 'app-detect', 'src', 'manifest');
    expect(resolveSourceFile(path.join(dir, 'resourceBudgetSchema.mjs'))).toBe(path.join(dir, 'resourceBudgetSchema.mjs'));
    expect(resolveSourceFile(path.join(dir, 'no-such-file.mjs'))).toBeNull();
    expect(resolveSourceFile(path.join(HERE, 'CanvasRoomSurface.js'))).toBe(path.join(HERE, 'CanvasRoomSurface.tsx'));
  });

  it('throws on a workspace import that resolves to nothing instead of skipping it', () => {
    expect(() => resolveImport('@builderforce/no-such-package', path.join(HERE, 'CanvasRoomSurface.tsx'))).toThrow(/resolves to no source file/);
    expect(resolveImport('@/x.module.css', path.join(HERE, 'CanvasRoomSurface.tsx'))).toBeNull();
    expect(() => resolveImport('@/no-such', path.join(HERE, 'CanvasRoomSurface.tsx'))).toThrow(/resolves to no source file/);
    expect(() => resolveImport('./no-such-file', path.join(HERE, 'CanvasRoomSurface.tsx'))).toThrow(/resolves to no source file/);
  });
});
