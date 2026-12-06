import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OPERATIONS } from './operationRegistry';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/**
 * `ai-brief` is advanced by `maybeAdvanceBrief` behind its own isolate memo, KV done-flag and Postgres
 * day lease (wired by `buildDailyBrief.lazyBriefTriggerFor`); it runs the same leased runner as the
 * operation's "Run now". It is the one site that does not go through `triggerOperation`.
 */
const OWN_GATE = new Set(['ai-brief']);

const IMPORTS_TRIGGER = /import\s*\{[^}]*\btriggerOperation\w*\b[^}]*\}\s*from\s*'[^']*triggerOperation'/;

describe('every event and lazy operation is actually triggered', () => {
  const triggered = OPERATIONS.filter((op) => op.mode !== 'manual' && !OWN_GATE.has(op.key));

  it.each(triggered.map((op) => [op.key, op.triggeredBy!] as const))('%s: %s imports triggerOperation', (_key, file) => {
    const source = readFileSync(resolve(REPO, file), 'utf8');
    expect(source).toMatch(IMPORTS_TRIGGER);
  });

  it('keeps the own-gate exemption honest: the file exists and is a lazy operation', () => {
    for (const key of OWN_GATE) {
      const op = OPERATIONS.find((o) => o.key === key)!;
      expect(op.mode).toBe('lazy');
      expect(() => readFileSync(resolve(REPO, op.triggeredBy!), 'utf8')).not.toThrow();
    }
  });

  it('registers tenant-storage-usage as manual maintenance and no longer registers ai-credit-reconcile', () => {
    const keys = OPERATIONS.map((o) => o.key);
    expect(OPERATIONS.find((o) => o.key === 'tenant-storage-usage')).toMatchObject({ group: 'maintenance', mode: 'manual' });
    expect(keys).not.toContain('ai-credit-reconcile');
  });
});
