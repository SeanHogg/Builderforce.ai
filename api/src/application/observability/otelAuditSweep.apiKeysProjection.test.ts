import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * regression: the audit sweep's api-key reader projects its audit fields explicitly. A bare `select()` read every
 * schema column, so adding `tenant_api_keys.admin_issued` (migration 1415) broke the sweep against any table without
 * it, and the reader pulled `key_hash` it never exports.
 */
const SOURCE = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'otelAuditSweep.ts'), 'utf8');

function bodyOf(name: string): string {
  const start = SOURCE.indexOf(`async function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const end = SOURCE.indexOf('\nasync function ', start + 1);
  return SOURCE.slice(start, end === -1 ? undefined : end);
}

describe('otel audit sweep: api-key reader projection', () => {
  it('regression: readApiKeys selects named columns, never the whole row or the key hash', () => {
    const body = bodyOf('readApiKeys');
    expect(body).not.toMatch(/\.select\(\s*\)/);
    expect(body).toContain('tenantApiKeys.createdAt');
    expect(body).not.toMatch(/keyHash|adminIssued/);
  });
});
