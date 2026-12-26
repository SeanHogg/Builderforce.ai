// @vitest-environment jsdom
import { createMemoryLocalFirstStore, createPlatformPolicy } from '@builderforce/local-first';
import { expect, it } from 'vitest';
import { createWebSyncDriver } from './webSyncDriver';

it('regression: browser adoption screens private models in usage and chat provenance before sending', async () => {
  const store = createMemoryLocalFirstStore();
  const destination = { kind: 'bound', platformInstance: 'https://api.example', tenantId: '8' } as const;
  const model = 'local/bfi/tenant-private';
  const metadata = JSON.stringify({ provenance: { model, requestedModel: 'tenant_model:private', traceId: 'secret-trace' } });
  const rows = { usage: { model, promptTokens: 12 }, message: { message: { metadata, content: 'hello' } } };
  await store.transact(async (tx) => {
    for (const entityType of ['usage', 'message'] as const) {
      await tx.append({
        idempotencyKey: crypto.randomUUID(), clientEntityId: crypto.randomUUID(), entityType, operation: 'import',
        schemaVersion: 1, occurredAt: new Date().toISOString(), dependsOn: [], destination, payload: rows[entityType],
      });
    }
  });
  let sent = '';
  const driver = createWebSyncDriver({
    store, deviceId: crypto.randomUUID(), destination: () => destination, policy: createPlatformPolicy({ synchronize: true }),
    baseUrl: 'https://api.example', headers: {}, fetch: async (_url, init) => {
      sent = init.body;
      return { ok: true, status: 200, json: async () => ({ receipts: [] }) };
    },
  });
  await driver.syncNow();
  expect(sent).toContain('hello');
  expect(sent).toContain('promptTokens');
  expect(sent.match(/local\/bfi\/unknown/g)).toHaveLength(2);
  expect(sent).not.toMatch(/private|secret-trace/);
});
