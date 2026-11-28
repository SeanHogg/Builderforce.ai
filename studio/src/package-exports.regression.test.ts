import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')) as {
  exports: Record<string, string | { types?: string; import?: string; require?: string }>;
  peerDependencies: Record<string, string>;
  peerDependenciesMeta: Record<string, { optional?: boolean }>;
};

describe('studio package exports', () => {
  it('regression: package exports expose ./voice, ./react and ./styles.css', () => {
    expect(pkg.exports['./voice']).toEqual({
      types: './dist/voice.d.ts',
      import: './dist/voice.mjs',
      require: './dist/voice.cjs',
    });
    expect(pkg.exports['./react']).toEqual({
      types: './dist/react.d.ts',
      import: './dist/react.mjs',
      require: './dist/react.cjs',
    });
    expect(pkg.exports['./styles.css']).toBe('./dist/styles.css');
    // The root and capabilities entries are untouched.
    expect(Object.keys(pkg.exports)).toEqual(expect.arrayContaining(['.', './capabilities']));
  });

  it('regression: react and react-dom are optional peers, so /voice and the engine never require them', () => {
    expect(pkg.peerDependencies.react).toBe('>=18');
    expect(pkg.peerDependencies['react-dom']).toBe('>=18');
    expect(pkg.peerDependenciesMeta.react?.optional).toBe(true);
    expect(pkg.peerDependenciesMeta['react-dom']?.optional).toBe(true);
  });

  it('regression: the engine peers are required, not optional', () => {
    for (const name of ['onnxruntime-web', '@huggingface/transformers', '@seanhogg/builderforce-sdk']) {
      expect(pkg.peerDependencies[name]).toBeDefined();
      expect(pkg.peerDependenciesMeta[name]?.optional).not.toBe(true);
    }
  });
});
