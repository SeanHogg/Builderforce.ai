import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = (relative: string) => readFileSync(resolve(__dirname, '..', relative), 'utf8');
const staticImportOf = (text: string, specifier: RegExp) =>
  text.split('\n').some((line) => /^\s*import\s+(?!type\b)/.test(line) && specifier.test(line));

describe('modules kept off the root layout first paint', () => {
  it('regression: the transport loads the role-refusal sentence on demand, not statically', () => {
    const apiClient = source('lib/apiClient.ts');
    expect(staticImportOf(apiClient, /['"]\.\/errors\/roleRefusal['"]/)).toBe(false);
    expect(apiClient).toMatch(/import\(['"]\.\/errors\/roleRefusal['"]\)/);
  });

  it('regression: a role-refusal chunk that fails to load is recorded and falls back to the API error (null), never a chunk-load error', () => {
    const apiClient = source('lib/apiClient.ts');
    expect(apiClient).toMatch(/import\(['"]\.\/errors\/roleRefusal['"]\)\.catch\(/);
    expect(apiClient).toMatch(/recordedFailure\('Loading the role-refusal sentence', null\)\(caught\)/);
    // The reporter is loaded on demand too: reportError imports this transport.
    expect(staticImportOf(apiClient, /['"]\.\/reportError['"]/)).toBe(false);
  });

  it('regression: the shell loads the team roster (and its avatar sizing) with next/dynamic', () => {
    const shell = source('components/AppShell.tsx');
    expect(staticImportOf(shell, /['"]\.\/team\/TeamBar['"]/)).toBe(false);
    expect(shell).toMatch(/dynamic\(\(\) => import\(['"]\.\/team\/TeamBar['"]\)/);
  });
});
