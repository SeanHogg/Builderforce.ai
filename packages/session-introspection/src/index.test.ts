import { describe, expect, it } from 'vitest';
import { MACHINE_SUBJECT_PREFIX, SESSION_INTROSPECT_CACHE_TTL, SESSION_INTROSPECT_PATH, isMachineSubject, sessionIntrospectCacheKey } from './index';

describe('session-introspection contract', () => {
  it('keys the verdict on the jti under one fixed prefix', () => {
    expect(sessionIntrospectCacheKey('abc-123')).toBe('auth:introspect:abc-123');
  });

  it('pins the path and the TTLs both ends rely on', () => {
    expect(SESSION_INTROSPECT_PATH).toBe('/api/auth/introspect');
    // KV cannot expire below 60s; the L1 window is the revoke-propagation bound.
    expect(SESSION_INTROSPECT_CACHE_TTL).toEqual({ kvTtlSeconds: 60, l1TtlMs: 30_000 });
  });
});

describe('machine subject', () => {
  it('regression: the prefix is the agentHost namespace and only that', () => {
    expect(MACHINE_SUBJECT_PREFIX).toBe('agentHost:');
    for (const sub of ['agentHost:5', 'agentHost:mcp']) expect(isMachineSubject(sub)).toBe(true);
    for (const sub of ['agenthost:5', 'u1', '', null, undefined]) expect(isMachineSubject(sub)).toBe(false);
  });
});
