import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The `web` service's async-context transform is compiled by the SWC package
 * named in `BFWC_ASYNC_CONTEXT_SWC`. Next's own SWC build (`@next/swc-wasm-nodejs`)
 * is specialised for Next and unconditionally emits an external
 * `@swc/helpers/_/_overload_yield` import that the Next helper pin does not ship,
 * so generating the web app failed. The standard `@swc/wasm` inlines its helpers
 * (async generators included). The manifest's provider must therefore be a package
 * the frontend install actually resolves — a name that is not installed fails only
 * at run time, inside the browser kernel.
 */
const FRONTEND = resolve(__dirname, '../../..');
const MANIFEST = resolve(FRONTEND, '../.builderforce/builderforce.json');

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const frontendPackage = JSON.parse(readFileSync(resolve(FRONTEND, 'package.json'), 'utf8'));
// A Windows checkout (core.autocrlf) turns the lockfile's LF into CRLF, which the
// line-anchored patterns below would not match.
const lock = readFileSync(resolve(FRONTEND, 'pnpm-lock.yaml'), 'utf8').replace(/\r\n/g, '\n');

const provider: string = manifest.services.web.env.BFWC_ASYNC_CONTEXT_SWC;
const declared: string | undefined =
  frontendPackage.devDependencies?.[provider] ?? frontendPackage.dependencies?.[provider];
const escaped = provider.replace(/[/@.-]/g, (c) => `\\${c}`);

describe('regression: the web service async-context SWC provider is installed by the frontend', () => {
  it('uses the standard @swc/wasm, not the Next-specialised build', () => {
    expect(provider).toBe('@swc/wasm');
  });

  it('is declared by the frontend at an exact version', () => {
    expect(declared).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('is locked as a frontend importer at that version', () => {
    const importer = new RegExp(
      `^ {6}'${escaped}':\\n {8}specifier: ${declared!.replace(/\./g, '\\.')}\\n {8}version: ${declared!.replace(/\./g, '\\.')}\\n`,
      'm',
    );
    expect(lock).toMatch(importer);
  });

  it('has a package entry and a snapshot in the lockfile', () => {
    expect(lock).toContain(`  '${provider}@${declared}':\n    resolution: {integrity: sha512-`);
    expect(lock).toMatch(new RegExp(`^ {2}'${escaped}@${declared!.replace(/\./g, '\\.')}': \\{\\}$`, 'm'));
  });
});
