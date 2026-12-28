import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import * as definitions from './builtin/definitions.js';

const repo = fileURLToPath(new URL('../../../', import.meta.url));

it('keeps the consolidated tool families in Agent Tools', () => {
  const dir = join(repo, 'packages/agent-tools');
  const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  for (const name of ['browser', 'builtin', 'workspace-mcp', 'run-guards', 'code-shield', 'run-delta']) {
    expect(existsSync(join(repo, 'packages', name, 'package.json')), name).toBe(false);
    expect(manifest.exports['./' + name]).toBe('./src/' + name + '/index.ts');
    expect(existsSync(join(dir, manifest.exports['./' + name]))).toBe(true);
  }
});

it('keeps literal API tool IDs in the shared catalog and binds each exactly once', () => {
  const ids = Object.values(definitions).flatMap(domain => Object.keys(domain));
  expect(new Set(ids).size).toBe(ids.length);
  const llm = join(repo, 'api/src/application/llm');
  const bound: string[] = [];
  for (const folder of ['', 'builtin', 'careerToolCatalog']) {
    const dir = join(llm, folder);
    for (const file of readdirSync(dir)) {
      if (!(folder ? /Tools\.ts$/ : /ToolCatalog\.ts$/).test(file)) continue;
      const source = readFileSync(join(dir, file), 'utf8');
      expect(source, file).not.toMatch(/\btool:\s*['"][a-z_]+\./);
      for (const match of source.matchAll(/\.\.\.definitions\[['"]([^'"]+)['"]\]/g)) bound.push(match[1]!);
    }
  }
  expect(bound.sort()).toEqual(ids.sort());
});
