import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const config = readFileSync(join(__dirname, '../../next.config.js'), 'utf8').replace(/\r\n/g, '\n');

describe('default catalog alias in next.config.js', () => {
  it('regression: next.config.js never aliases the default catalog for any runtime, so the Node server and build-time prerender always bundle it', () => {
    expect(config).not.toMatch(/messages\/en\.json/);
    expect(config).not.toMatch(/unbundledCatalog|defaultCatalogEdgeAlias/);
    expect(config).not.toMatch(/nextRuntime === '(?:nodejs|edge)' \? default/);
  });
});
