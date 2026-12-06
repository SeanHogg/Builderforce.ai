import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const requireFromHere = createRequire(import.meta.url);

describe('drei optimizePackageImports', () => {
  it('regression: next.config.js enables it for @react-three/drei', async () => {
    const loaded = requireFromHere('../../next.config.js');
    const config = typeof loaded === 'function' ? await loaded('phase-production-build', { defaultConfig: {} }) : loaded;
    expect(config.experimental?.optimizePackageImports).toContain('@react-three/drei');
  });
});
