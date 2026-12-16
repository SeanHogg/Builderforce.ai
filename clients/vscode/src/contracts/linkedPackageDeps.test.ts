import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { linkedTargets as localPackageTargets } from '../../../../scripts/linkedPackages.mjs';

/**
 * The local packages this extension depends on (`workspace:*` → packages/brain-ui, …). When a local package has no
 * `node_modules`, every bare import in its shipped `dist` (`react`, `@seanhogg/builderforce-brain-embedded`) is
 * unresolvable FROM THERE, and because `skipLibCheck` swallows the unresolved import inside its `.d.ts`, the only
 * symptom is our own source failing to type-check against members that plainly exist. That shape only occurs when the
 * install skipped the package — e.g. a CI filter that left it out.
 *
 * One `pnpm install` at the repo root installs every workspace package's own dependencies. This test is the ratchet:
 * it fails loudly in the environment the type-checker fails silently in.
 */
const here = dirname(fileURLToPath(import.meta.url));
const clientRoot = resolve(here, '../..');

function manifest(dir: string): { name?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> } {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
}

// regression: single root pnpm workspace (2026-12-16) — local packages are `workspace:*` (resolved by name through the
// root workspace), no longer `link:` paths, so the shared resolver finds them.
function linkedTargets(dir: string): string[] {
  return (localPackageTargets(dir, manifest(dir)) as string[])
    // A package with no manifest is not installable at all — see the separate
    // assertion below, which holds every linked target to having one.
    .filter((target) => existsSync(join(target, 'package.json')));
}

describe('linked local packages', () => {
  const targets = linkedTargets(clientRoot);

  it('declares no local-package dependency that has no package to install', () => {
    // regression: single root pnpm workspace (2026-12-16) — a `workspace:*` name that matches no workspace package
    // resolves to nothing, which counts as "no package to install".
    const { dependencies, devDependencies } = manifest(clientRoot);
    const declared = Object.values({ ...dependencies, ...devDependencies }).filter((spec) => /^(workspace|link|file):/.test(spec));
    expect(declared.length).toBeGreaterThan(0);
    expect((localPackageTargets(clientRoot, manifest(clientRoot)) as string[]).length).toBe(declared.length);
    expect((localPackageTargets(clientRoot, manifest(clientRoot)) as string[]).filter((target) => !existsSync(join(target, 'package.json')))).toEqual([]);
  });

  it.each(targets)('%s can resolve its own dependencies', (target) => {
    const { dependencies, devDependencies } = manifest(target);
    const required = Object.keys({ ...dependencies, ...devDependencies });
    const missing = required.filter((name) => !existsSync(join(target, 'node_modules', name)));
    // regression: single root pnpm workspace (2026-12-16) — the remedy is the root install.
    expect(missing, `run pnpm install at the repo root — ${target} is missing ${missing.join(', ')}`).toEqual([]);
  });

  it('resolves the Brain core FROM inside the shared UI package, the way tsc and vite do', () => {
    const brainUi = targets.find((t) => t.endsWith(join('packages', 'brain-ui')));
    expect(brainUi).toBeDefined();
    const requireFromBrainUi = createRequire(join(brainUi as string, 'package.json'));
    expect(() => requireFromBrainUi.resolve('@seanhogg/builderforce-brain-embedded')).not.toThrow();
    expect(() => requireFromBrainUi.resolve('react')).not.toThrow();
  });
});
