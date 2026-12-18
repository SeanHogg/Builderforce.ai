import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROWTH_WORKFORCE } from './growthWorkforce';

/**
 * `c:\code\agentic\growth-workforce` is a sample project scaffolded from this kit part. The kit
 * (`growthWorkforce.ts`) is the source of truth; the sample's prompts must equal it. The sibling checkout is
 * reached by relative path and the test skips where it is not present (a lone Builderforce.ai clone).
 */
const SAMPLE_AGENTS_DIR = resolve(__dirname, '../../../../../../growth-workforce/agents');

describe.skipIf(!existsSync(SAMPLE_AGENTS_DIR))('growth-workforce sample project matches the kit part', () => {
  for (const [file, brief] of Object.entries(GROWTH_WORKFORCE.files ?? {})) {
    it(`regression: agents/${file} equals the kit's prompt`, () => {
      expect(readFileSync(resolve(SAMPLE_AGENTS_DIR, file), 'utf8')).toBe(brief);
    });
  }
});
