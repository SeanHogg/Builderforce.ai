import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { heartbeatPayloadChanged } from './heartbeatThrottle';
import { isAgentHostOnline } from '../../domain/agentHost/onlineStatus';

const h = vi.hoisted(() => ({ invalidated: [] as string[] }));
vi.mock('../llm/hostEgress', () => ({ invalidateOnlineAgentHost: async (_e: unknown, t: number) => { h.invalidated.push(`egress:${t}`); } }));
vi.mock('./agentHostDirectory', () => ({ invalidateAgentHostDirectory: async (_e: unknown, t: number) => { h.invalidated.push(`directory:${t}`); } }));

import { recordHostPresence } from './agentHostPresence';

function fakeDb() {
  const writes: Record<string, unknown>[] = [];
  const db = { update: () => ({ set: (v: Record<string, unknown>) => { writes.push(v); return { where: async () => undefined }; } }) };
  return { db: db as never, writes };
}

describe('recordHostPresence', () => {
  it('regression: attach is ONE update stamping connected, connectedAt and last_seen_at, then drops both caches', async () => {
    h.invalidated.length = 0;
    const { db, writes } = fakeDb();
    const now = new Date('2026-12-06T10:00:00Z');
    await recordHostPresence(db, {} as never, { id: 5, tenantId: 7 }, true, now);
    expect(writes).toEqual([{ connected: true, connectedAt: now, lastSeenAt: now }]);
    expect(h.invalidated).toEqual(['egress:7', 'directory:7']);
  });

  it('regression: detach is ONE update clearing connected and connectedAt, stamping last_seen_at', async () => {
    const { db, writes } = fakeDb();
    const now = new Date('2026-12-06T11:00:00Z');
    await recordHostPresence(db, {} as never, { id: 5, tenantId: 7 }, false, now);
    expect(writes).toEqual([{ connected: false, connectedAt: null, lastSeenAt: now }]);
  });
});

describe('heartbeatPayloadChanged', () => {
  it('a liveness-only beat writes nothing', () => {
    expect(heartbeatPayloadChanged(null, null)).toBe(false);
    expect(heartbeatPayloadChanged({ fingerprint: 'a', writtenAtMs: 1 }, null)).toBe(false);
  });
  it('a repeat of the stored payload writes nothing', () => {
    expect(heartbeatPayloadChanged({ fingerprint: 'a', writtenAtMs: 1 }, 'a')).toBe(false);
  });
  it('a new payload, or a payload with no known prior state, writes', () => {
    expect(heartbeatPayloadChanged({ fingerprint: 'a', writtenAtMs: 1 }, 'b')).toBe(true);
    expect(heartbeatPayloadChanged(null, 'a')).toBe(true);
  });
});

describe('regression: the heartbeat no longer writes core liveness', () => {
  const source = readFileSync(fileURLToPath(new URL('../../presentation/routes/agentHostRoutes.ts', import.meta.url).href), 'utf8');
  const start = source.indexOf("router.patch('/:id/heartbeat'");
  const handler = source.slice(start, source.indexOf("router.get('/:id/status'", start));

  it('the heartbeat handler never sets lastSeenAt or connected', () => {
    expect(start).toBeGreaterThan(-1);
    expect(handler).not.toMatch(/lastSeenAt\s*:/);
    expect(handler).not.toMatch(/connected(At)?\s*:/);
    expect(handler).not.toMatch(/heartbeatWriteDue/);
  });

  it('the upstream connect route no longer stamps presence (the relay DO does)', () => {
    const upstream = source.slice(source.indexOf("router.get('/:id/upstream'"), source.indexOf("router.post('/:id/presence'"));
    expect(upstream).not.toMatch(/\.update\(agentHosts\)/);
    expect(upstream).not.toMatch(/addEventListener\('close'/);
  });
});

describe('isAgentHostOnline with relay-held presence', () => {
  const now = Date.now();
  it('reads connected + last_seen_at, with no staleness window', () => {
    const longAgo = new Date(now - 6 * 60 * 60 * 1000);
    expect(isAgentHostOnline({ connected: true, connectedAt: longAgo, lastSeenAt: longAgo }, now)).toBe(true);
    expect(isAgentHostOnline({ connected: false, connectedAt: null, lastSeenAt: new Date(now) }, now)).toBe(false);
    expect(isAgentHostOnline({ connected: true, connectedAt: new Date(now), lastSeenAt: null }, now)).toBe(false);
  });
  it('a legacy row without `connected` keeps the old connectedAt + freshness rule', () => {
    expect(isAgentHostOnline({ connectedAt: new Date(now), lastSeenAt: new Date(now - 60_000) }, now)).toBe(true);
    expect(isAgentHostOnline({ connected: null, connectedAt: new Date(now), lastSeenAt: new Date(now - 60 * 60_000) }, now)).toBe(false);
  });
});
