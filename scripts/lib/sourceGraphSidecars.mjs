/**
 * Rule 8 of `check-source-package-graph.mjs`: no compiler output beside the source it would shadow.
 *
 * Every project here is `noEmit` and these packages ship `src/` only, yet commit
 * 28af68822 checked in ~2,940 `X.js` / `X.js.map` files emitted next to their
 * `X.ts` (the clients/vscode root project compiled with emit forced on — its
 * `sourceMap: true` and its import closure are what landed). Vite, vitest and
 * esbuild try `.js` before `.ts`, so each stale copy silently replaced the real
 * source: tests ran old code and `webview/vite.config.js` hid the real config.
 * Checked on disk, not just in git, because the shadowing happens before commit: the
 * `.gitignore` names these very files. Only the directories are the ones git knows.
 * `.d.ts` is NOT matched: a hand-written ambient `declare module` beside the file
 * that uses it (`stage3d/src/labels/troika.d.ts`) is legitimate.
 */
import { join, relative } from 'node:path';
import { toPosix } from './moduleImports.mjs';
import { SKIP_DIRS } from './skipDirs.mjs';

const EMITTED = /^(.+?)(?:\.d\.ts\.map|\.js\.map|\.js)$/;

/**
 * @param {{ repoRoot: string, graph: any, projects: any[], lister: any, known?: (path: string) => boolean }} run
 *   `known`: see `gitKnown`; without it every directory is entered.
 * @returns {import('./sourceGraphPackageRules.mjs').GraphFinding[]}
 */
export function emittedSidecars({ repoRoot, graph, projects, lister, known }) {
  const roots = [
    ...graph.nodes.map((node) => ({ dir: node.srcDir, recursive: true })),
    ...projects.flatMap((project) => [
      ...project.sources.map((dir) => ({ dir, recursive: true })),
      { dir: project.dir, recursive: false }, // its top-level configs (`vite.config.ts`)
    ]),
  ];
  const sidecars = new Map(); // owning root → absolute files
  const visited = new Set();
  const flagged = new Set();
  for (const root of roots) {
    const pending = [root.dir];
    while (pending.length) {
      const current = /** @type {string} */ (pending.pop());
      const key = `${current}|${root.recursive}`;
      if (visited.has(key) || visited.has(`${current}|true`)) continue;
      visited.add(key);
      const entries = lister.listAll(current);
      const names = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
      for (const entry of entries) {
        const path = join(current, entry.name);
        if (entry.isDirectory()) {
          if (root.recursive && !SKIP_DIRS.skips(entry.name, current) && (known?.(path) ?? true)) pending.push(path);
          continue;
        }
        const base = EMITTED.exec(entry.name)?.[1];
        if (!base || !(names.has(`${base}.ts`) || names.has(`${base}.tsx`))) continue;
        if (flagged.has(path)) continue;
        flagged.add(path);
        const owner = toPosix(relative(repoRoot, root.dir)) || '.';
        if (!sidecars.has(owner)) sidecars.set(owner, []);
        sidecars.get(owner).push(path);
      }
    }
  }
  return [...sidecars].map(([owner, files]) => {
    const shown = files.slice(0, 5).map((file) => toPosix(relative(repoRoot, file)));
    return {
      rule: 'no emitted sidecars',
      detail:
        `${files.length} compiler output(s) under ${owner} sit beside the .ts they were emitted from and shadow it ` +
        `(vite/vitest/esbuild resolve .js first): ${shown.join(', ')}${files.length > shown.length ? ', …' : ''}.`,
      remedy:
        'Delete them (`git rm` if tracked). Type-check with the project as configured (`tsc -p <dir>` — every ' +
        'tsconfig here is noEmit); never pass `--noEmit false` or emit without an `outDir`.',
    };
  });
}
