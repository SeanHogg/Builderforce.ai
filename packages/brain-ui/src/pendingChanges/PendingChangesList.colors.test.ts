import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('PendingChangesList status colours', () => {
  it("regression: a deleted file's colour falls back --bf-danger -> --bf-error -> a literal, never --bf-danger twice", () => {
    const source = readFileSync(new URL('./PendingChangesList.tsx', import.meta.url), 'utf8');
    expect(source).toContain("deleted: 'var(--bf-danger, var(--bf-error, #d64545))'");
    expect(source).not.toContain('var(--bf-danger, var(--bf-danger');
  });
});
