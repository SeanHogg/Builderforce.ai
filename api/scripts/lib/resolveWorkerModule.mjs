import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function resolveModule(fromFile, spec) {
  if (!spec.startsWith('.')) return null; // packages are not first-party regions
  const base = resolve(dirname(fromFile), spec);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, base.replace(/\.js$/, '.ts'), resolve(base, 'index.ts')]) {
    if (existsSync(candidate) && candidate.endsWith('.ts')) return candidate;
  }
  return null;
}
