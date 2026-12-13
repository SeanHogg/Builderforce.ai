import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HERE = path.dirname(fileURLToPath(import.meta.url));

describe('PendingChangesList status colours', () => {
  it("regression: a deleted file's colour is the canonical --bf-danger token with a literal fallback, never a retired spelling", () => {
    const source = readFileSync(path.join(HERE, 'PendingChangesList.tsx'), 'utf8');
    expect(source).toContain("deleted: 'var(--bf-danger, #d64545)'");
    expect(source).not.toContain('var(--bf-danger, var(--bf-danger');
    expect(source).not.toMatch(/--bf-err(?:or)?(?![\w-])/);
  });
});
