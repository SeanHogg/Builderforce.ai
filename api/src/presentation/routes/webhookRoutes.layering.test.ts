import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./webhookRoutes.ts', import.meta.url), 'utf8');

describe('webhookRoutes layering', () => {
  it('regression: the route imports no infrastructure', () => {
    expect(source).not.toMatch(/from '[./]+\/infrastructure/);
  });

  it('regression: the route carries no event.type if-chain (the registry owns dispatch)', () => {
    expect(source).not.toMatch(/event\.type\s*===\s*'/);
  });
});
