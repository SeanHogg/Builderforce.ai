import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The `/errors`, `/server` and root entries must be installable without rrweb. rrweb only
 * arrives through `src/replay`, so the proof is the source graph: follow every import from
 * those entries (into the `@builderforce/*` source packages too) and find no rrweb and
 * nothing under `src/replay`.
 */
const here = path.dirname(expect.getState().testPath!);
const packages = path.resolve(here, '../../../packages');

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

function resolveRelative(from: string, spec: string): string | null {
  const stem = path.resolve(path.dirname(from), spec.replace(/\.js$/, ''));
  for (const candidate of [`${stem}.ts`, path.join(stem, 'index.ts')]) if (existsSync(candidate)) return candidate;
  return null;
}

function resolveSourcePackage(spec: string): string | null {
  const name = /^@builderforce\/([^/]+)$/.exec(spec)?.[1];
  if (!name) return null;
  const entry = path.join(packages, name, 'src', 'index.ts');
  return existsSync(entry) ? entry : null;
}

/** Every file and every bare specifier reachable from `entries`. */
function graph(entries: string[]) {
  const files = new Set<string>();
  const specifiers = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(IMPORT)) {
      const spec = match[1]!;
      specifiers.add(spec);
      const next = spec.startsWith('.') ? resolveRelative(file, spec) : resolveSourcePackage(spec);
      if (next) queue.push(next);
    }
  }
  return { files: [...files], specifiers: [...specifiers] };
}

describe('errors-only entries do not reach rrweb', () => {
  const entries = {
    root: path.resolve(here, '../index.ts'),
    errors: path.resolve(here, 'index.ts'),
    server: path.resolve(here, 'server.ts'),
  };

  for (const [name, entry] of Object.entries(entries)) {
    it(`regression: the ${name} entry's module graph has no rrweb and no replay module`, () => {
      const { files, specifiers } = graph([entry]);
      expect(files.length).toBeGreaterThan(1);
      expect(specifiers.filter((s) => /rrweb/i.test(s))).toEqual([]);
      const replayDir = path.resolve(here, '../replay') + path.sep;
      expect(files.filter((f) => f.startsWith(replayDir))).toEqual([]);
    });
  }

  it('the walker would see rrweb if the replay recorder were on the path', () => {
    const { specifiers } = graph([path.resolve(here, '../replay/recorder.ts')]);
    expect(specifiers).toContain('rrweb');
  });
});
