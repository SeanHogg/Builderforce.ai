import { expect, test } from '@playwright/test';
import { resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptSource } from './moduleServer';
import { createResolver } from './resolve';

const FNV = resolvePath(fileURLToPath(new URL('.', import.meta.url)), '../../../../packages/code/src/hash/fnv.ts');

test('regression: a source-only package specifier resolves to its TypeScript file, so a page can import fnv1a32 instead of copying it', () => {
  const resolver = createResolver([], { '@builderforce/code/hash': FNV });
  const url = resolver('@builderforce/code/hash', '/anywhere');
  expect(url).toMatch(/^\/@fs\/.*packages\/code\/src\/hash\/fnv\.ts$/);
  expect(createResolver([])('@builderforce/code/hash', '/anywhere')).toBeUndefined();
});

test('scriptSource strips types from a .ts file and leaves JavaScript as written', () => {
  const stripped = scriptSource('.ts', 'export const x = (n: number): number => n + 1;');
  expect(stripped).not.toContain(': number');
  expect(stripped).toContain('export');
  const js = 'export const y = 1;';
  expect(scriptSource('.mjs', js)).toBe(js);
});
