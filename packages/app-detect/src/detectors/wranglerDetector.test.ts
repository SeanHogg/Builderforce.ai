import { describe, expect, it } from 'vitest';
import { detectFromWrangler } from './wranglerDetector';

describe('Wrangler TOML detection', () => {
  it('reads each table array binding under its application name', () => {
    const content = [
      'name = "preview-application"',
      'main = "src/index.ts"',
      '[[kv_namespaces]]',
      'binding = "CACHE"',
      'id = "internal-kv-id"',
      '[[kv_namespaces]] # the second binding remains distinct',
      'binding = "SESSIONS"',
      'id = "internal-sessions-id"',
      '[[r2_buckets]]',
      'binding = "ASSETS"',
      'bucket_name = "project-assets"',
      '[[durable_objects.bindings]]',
      'name = "EVENTS"',
      'class_name = "EventLog"',
      '[[d1_databases]]',
      'binding = "DB"',
      'database_id = "internal-db-id"',
      '[[queues.producers]]',
      'binding = "OUTBOX"',
      'queue = "events"',
      '[triggers]',
      'crons = [',
      '  "*/10 * * * *", # sync recently saved items',
      '  "0 1 * * *",',
      ']',
      '[vars]',
      'BASE_URL = "https://example.com/#project"',
      '[ai]',
      'binding = "MODEL"',
    ].join('\r\n');
    const result = detectFromWrangler(content);
    expect(result.services).toEqual([expect.objectContaining({ kind: 'worker', ports: [8787] })]);
    expect(result.bindings).toEqual(expect.arrayContaining([
      { name: 'CACHE', kind: 'kv', required: true },
      { name: 'SESSIONS', kind: 'kv', required: true },
      { name: 'ASSETS', kind: 'r2', required: true },
      { name: 'EVENTS', kind: 'durableObject', className: 'EventLog', required: true },
      { name: 'DB', kind: 'd1', required: true },
      { name: 'OUTBOX', kind: 'queue', required: true },
      { name: 'CRON', kind: 'cron', cron: '*/10 * * * *,0 1 * * *', required: false },
      { name: 'MODEL', kind: 'ai', required: false },
    ]));
    expect(result.bindings).toHaveLength(8);
    expect(result.vars).toEqual([{ name: 'BASE_URL', defaultValue: 'https://example.com/#project' }]);
  });

  it('recognizes a Worker without treating a name, entry point or comment as an AI declaration', () => {
    const content = [
      'name = "plain-mail"',
      'main = "src/main.ts"',
      '# kv_namespaces = [{ id = "example" }]',
      '[env.preview.ai]',
      'binding = "PREVIEW_ONLY"',
      '[env.preview]',
      'kv_namespaces = [{ binding = "PREVIEW_CACHE", id = "preview" }]',
    ].join('\n');
    const result = detectFromWrangler(content);
    expect(result.services).toEqual([expect.objectContaining({ kind: 'worker' })]);
    expect(result.bindings).toEqual([]);
  });

  it('preserves an inline id fallback and prefers a declared binding name', () => {
    const content = 'kv_namespaces = [{ id = "legacy" }, { id = "opaque", binding = "MODERN" }]';
    expect(detectFromWrangler(content).bindings).toEqual([
      { name: 'legacy', kind: 'kv', required: true },
      { name: 'MODERN', kind: 'kv', required: true },
    ]);
  });
});
