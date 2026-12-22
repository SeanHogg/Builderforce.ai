import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { reachableFiles } from '../../../scripts/importGraph.mjs';

/**
 * The main entry must never reach the physics engine: a view that only draws a room
 * (Studio, the VS Code webview, the orbit chunk) must not pull rapier. Rapier lives in
 * `walk/` alone, behind its own subpath. Checked on SOURCE TEXT, so it cannot be
 * satisfied by a mock, and an import that resolves to nothing FAILS the test rather than
 * being skipped (`reachableFiles` throws).
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const RAPIER = /from\s+['"]@react-three\/rapier['"]|import\(\s*['"]@react-three\/rapier['"]\s*\)/;

const rapierImporters = (files: readonly string[]) => files.filter((file) => RAPIER.test(readFileSync(file, 'utf8'))).map((file) => path.basename(file));

describe('main entry', () => {
  it('regression: src/index.ts has no import of @react-three/rapier', () => {
    expect(readFileSync(path.join(SRC, 'index.ts'), 'utf8')).not.toMatch(RAPIER);
  });

  it('regression: nothing reachable from src/index.ts (the room, the stage) imports @react-three/rapier', () => {
    const files = reachableFiles(path.join(SRC, 'index.ts'));
    expect(files.map((file) => path.basename(file))).toEqual(expect.arrayContaining(['StageViewport.tsx', 'RoomFurnitureLayer.tsx', 'PeerAvatar.tsx']));
    expect(rapierImporters(files)).toEqual([]);
  });

  it('regression: nothing reachable from walk/controls.ts imports @react-three/rapier', () => {
    const files = reachableFiles(path.join(SRC, 'walk', 'controls.ts'));
    const names = files.map((file) => path.basename(file));
    expect(names).toEqual(expect.arrayContaining(['walkerInput.ts', 'useDragLook.ts', 'WalkerTouchControls.tsx']));
    expect(names).not.toContain('PlayerController.tsx');
    expect(names).not.toContain('RoomWalk.tsx');
    expect(rapierImporters(files)).toEqual([]);
  });

  it('only the physics half of walk/ imports rapier', () => {
    const files = reachableFiles(path.join(SRC, 'walk', 'index.ts'));
    expect(rapierImporters(files).sort()).toEqual(['PlayerController.tsx', 'RoomWalk.tsx']);
  });

  it('the main entry does not re-export the walk subpath', () => {
    expect(readFileSync(path.join(SRC, 'index.ts'), 'utf8')).not.toMatch(/['"]\.\/walk/);
  });
});
