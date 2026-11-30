import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHARS_PER_TOKEN } from './caps';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('chars-per-token', () => {
  it('regression: CHARS_PER_TOKEN is a plain constant owned here (4), with no memory import', () => {
    expect(CHARS_PER_TOKEN).toBe(4);
    const caps = readFileSync(resolve(HERE, 'caps.ts'), 'utf8');
    const container = readFileSync(resolve(HERE, '../../../api/container/toolOutputPolicy.mjs'), 'utf8');
    expect(caps).not.toContain('@seanhogg/builderforce-memory');
    expect(container).not.toContain('@seanhogg/builderforce-memory');
  });
});
