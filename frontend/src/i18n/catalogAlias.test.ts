import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const config = readFileSync(join(__dirname, '../../next.config.js'), 'utf8');

describe('default catalog alias in next.config.js', () => {
  it("regression: the unbundled-catalog alias applies to the Node server compile (OpenNext routes), not the edge-only middleware", () => {
    expect(config).toMatch(/nextRuntime === 'nodejs' \? defaultCatalogEdgeAlias : \{\}/);
    expect(config).not.toMatch(/nextRuntime === 'edge' \? defaultCatalogEdgeAlias/);
  });
});
