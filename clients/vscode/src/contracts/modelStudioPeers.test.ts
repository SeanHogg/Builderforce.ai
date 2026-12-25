import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'jsonc-parser';
import { describe, expect, it } from 'vitest';
import { PINNED_INSTALL_PACKAGES } from '../../../../scripts/sourcePackages.mjs';
import { WEBVIEW_PINNED_PACKAGES } from '../../webview/vite.config';

/**
 * REGRESSION (Release, 2026-12-24): `@builderforce/model-studio` is compiled from
 * `packages/model-studio/src`, which has no install in CI. Its peers (`@seanhogg/builderforce-brain-ui`,
 * the memory-engine ROOT) therefore resolved to nothing: `tsc -p ./` and `tsc -p webview/tsconfig.json`
 * failed with TS2307, and the webview build with `Rollup failed to resolve import
 * "@seanhogg/builderforce-brain-ui"`. Each peer must resolve from the extension's own install.
 */
const EXTENSION = join(__dirname, '..', '..');
const STUDIO_MANIFEST = join(EXTENSION, '..', '..', 'packages', 'model-studio', 'package.json');

function pathsOf(tsconfig: string): Record<string, string[]> {
  const parsed = parse(readFileSync(join(EXTENSION, tsconfig), 'utf8')) as { compilerOptions?: { paths?: Record<string, string[]> } };
  return parsed.compilerOptions?.paths ?? {};
}

/** The Studio's npm peers: everything it peers on except React (deduped to one copy by the bundle). */
function studioNpmPeers(): string[] {
  const manifest = JSON.parse(readFileSync(STUDIO_MANIFEST, 'utf8')) as { peerDependencies?: Record<string, string> };
  return Object.keys(manifest.peerDependencies ?? {}).filter((name) => name !== 'react');
}

describe("the Model Studio's peers resolve from the extension install", () => {
  it('regression: the webview bundle pins every Studio peer, brain-ui included, beside the shared pins', () => {
    expect(WEBVIEW_PINNED_PACKAGES).toEqual(expect.arrayContaining([...PINNED_INSTALL_PACKAGES]));
    expect(WEBVIEW_PINNED_PACKAGES).toContain('@seanhogg/builderforce-brain-ui');
    for (const peer of studioNpmPeers()) expect(WEBVIEW_PINNED_PACKAGES, peer).toContain(peer);
  });

  it.each([
    ['tsconfig.json', './node_modules/'],
    ['webview/tsconfig.json', '../node_modules/'],
    ['webview/tsconfig.canvas.json', '../node_modules/'],
    ['harness/tsconfig.json', '../node_modules/'],
  ])('regression: %s maps the brain-ui and memory-engine roots onto its own install', (tsconfig, install) => {
    const paths = pathsOf(tsconfig);
    expect(paths['@seanhogg/builderforce-brain-ui']).toEqual([`${install}@seanhogg/builderforce-brain-ui/dist/index.d.ts`]);
    expect(paths['@seanhogg/builderforce-memory-engine']).toEqual([`${install}@seanhogg/builderforce-memory-engine/dist/index.d.ts`]);
  });
});
