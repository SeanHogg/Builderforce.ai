import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importerBlock } from '../../../../scripts/lib/pnpmLockfile.mjs';

/**
 * The `web` service's async-context transform is compiled by the package named in
 * `BFWC_ASYNC_CONTEXT_LOWERING`. It is `@babel/standalone`: SWC 1.16.30 (`@swc/wasm`)
 * drops the return value of an async arrow that references `super`
 * (swc-project/swc#12883, unreleased fix), which made Next 15's dev server answer
 * every page with 404, while Babel's async-to-generator keeps it. Next's own SWC build
 * (`@next/swc-wasm-nodejs`) is not an option either: it unconditionally emits an external
 * `@swc/helpers/_/_overload_yield` import that the Next helper pin does not ship.
 * The manifest's provider must be a package the frontend install actually resolves — a
 * name that is not installed fails only at run time, inside the browser kernel.
 */
const FRONTEND = resolve(__dirname, '../../..');
const MANIFEST = resolve(FRONTEND, '../.builderforce/builderforce.json');

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const frontendPackage = JSON.parse(readFileSync(resolve(FRONTEND, 'package.json'), 'utf8'));
// A Windows checkout (core.autocrlf) turns the lockfile's LF into CRLF, which the
// line-anchored patterns below would not match.
// regression: single root pnpm workspace (2026-12-16) — the frontend is locked in the repo's ONE lockfile, as the
// `frontend` importer.
const lock = readFileSync(resolve(FRONTEND, '../pnpm-lock.yaml'), 'utf8').replace(/\r\n/g, '\n');
const frontendImporter = importerBlock(lock, 'frontend') ?? '';

const env: Record<string, string> = manifest.services.web.env;
const provider: string = env.BFWC_ASYNC_CONTEXT_LOWERING;
const declared: string | undefined =
  frontendPackage.devDependencies?.[provider] ?? frontendPackage.dependencies?.[provider];
const escape = (text: string) => text.replace(/[/@.^~-]/g, (c) => `\\${c}`);
const escaped = escape(provider);

describe('regression: the web service async-context lowering provider is installed by the frontend', () => {
  it('uses @babel/standalone through the provider-neutral variable, and not the SWC-named one', () => {
    expect(provider).toBe('@babel/standalone');
    expect(env).not.toHaveProperty('BFWC_ASYNC_CONTEXT_SWC');
  });

  it('is declared by the frontend at an EXACT version (the helper-name regex depends on Babel output)', () => {
    expect(declared).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('no longer depends on @swc/wasm just for the lowering', () => {
    expect(frontendPackage.dependencies?.['@swc/wasm']).toBeUndefined();
    expect(frontendPackage.devDependencies?.['@swc/wasm']).toBeUndefined();
  });

  it('is locked as a frontend importer for that spec', () => {
    const importer = new RegExp(`^ {6}'${escaped}':\\n {8}specifier: ${escape(declared!)}\\n {8}version: \\d+\\.\\d+\\.\\d+\\n`, 'm');
    // regression: single root pnpm workspace (2026-12-16) — matched inside the frontend importer's block only.
    expect(frontendImporter).toMatch(importer);
  });

  it('has a package entry and a snapshot in the lockfile', () => {
    expect(lock).toMatch(new RegExp(`^ {2}'${escaped}@\\d+\\.\\d+\\.\\d+':\\n {4}resolution: \\{integrity: sha512-`, 'm'));
    // The snapshot is `{}` for a package with no dependencies, or a block listing them.
    expect(lock).toMatch(new RegExp(`^ {2}'${escaped}@\\d+\\.\\d+\\.\\d+':( \\{\\}$|\\n {4}dependencies:)`, 'm'));
  });
});
