import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The main entry must never reach the physics engine: a view that only draws a room
 * (Studio, the VS Code webview, the orbit chunk) must not pull rapier. Rapier lives in
 * `walk/` alone, behind its own subpath. Checked on SOURCE TEXT, so it cannot be
 * satisfied by a mock.
 */
const SRC = path.dirname(fileURLToPath(import.meta.url));
const RAPIER = /from\s+['"]@react-three\/rapier['"]|import\(\s*['"]@react-three\/rapier['"]\s*\)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === 'walk' ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('main entry', () => {
  it('regression: src/index.ts has no import of @react-three/rapier', () => {
    expect(readFileSync(path.join(SRC, 'index.ts'), 'utf8')).not.toMatch(RAPIER);
  });

  it('regression: no file outside walk/ (the room, the stage) imports @react-three/rapier', () => {
    const offenders = sourceFiles(SRC).filter((file) => RAPIER.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('the main entry does not re-export the walk subpath', () => {
    expect(readFileSync(path.join(SRC, 'index.ts'), 'utf8')).not.toMatch(/['"]\.\/walk/);
  });
});
