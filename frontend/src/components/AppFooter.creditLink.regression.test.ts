import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');

describe('footer credit link', () => {
  it('regression: is underlined at rest, not told apart from its sentence by colour alone', () => {
    const rule = /\.global-footer-credit a \{([^}]*)\}/.exec(css)?.[1];
    expect(rule).toMatch(/text-decoration:\s*underline/);
  });
});
