// @vitest-environment jsdom
/** Whose answers the client cache holds: the stored workspace's and person's, and nobody's from before. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getOrSetClientCached, invalidateClientCache, readClientCached } from '@/infrastructure/http/readThrough';
import { clearEmulationToken, setEmulationToken } from './apiClient';
import { clearSession, patchStoredUser, persistSession, persistTenantSession, persistWebToken, setEmbedAuth } from './auth';
import type { AuthUser, Tenant } from './types';

const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
const user = (id: string): AuthUser => ({ id, email: `${id}@example.com`, name: id });
const tenant = (id: string): Tenant => ({ id, name: id });
const signIn = (person: string) => persistSession(token({ sub: person }), user(person));
const enter = (id: number, renewal = 0) => persistTenantSession(token({ tid: id, exp: renewal }), tenant(String(id)));

const KEY = 'test:workspace-answer';
const held = () => readClientCached<string>(KEY);
/** What a surface reads in the session of now; what another one left behind is never its answer. */
const read = (answer: string) => getOrSetClientCached(KEY, async () => answer);

beforeEach(async () => { localStorage.clear(); signIn('ada'); enter(7); invalidateClientCache(''); expect(await read('A')).toBe('A'); });
afterEach(() => { clearEmulationToken(); setEmbedAuth(null); clearSession(); });

describe('what was read under A', () => {
  it.each<[string, () => void]>([
    ['another workspace is chosen', () => enter(8)],
    ['another person signs in', () => signIn('bo')],
    ['the person signs out', () => clearSession()],
    ['a host hands over its token', () => setEmbedAuth(token({ tid: 8 }))],
    ['somebody is emulated', () => setEmulationToken(token({ tid: 8 }))],
    ['another tab chooses another workspace', () => {
      localStorage.setItem('bf_tenant_token', token({ tid: 8 }));
      localStorage.setItem('bf_tenant', JSON.stringify(tenant('8')));
      window.dispatchEvent(new StorageEvent('storage', { key: 'bf_tenant' }));
    }],
  ])('regression: is read afresh once %s', async (_what, change) => {
    change();
    expect(held()).toBeUndefined();
    expect(await read('B')).toBe('B');
  });

  it('regression: is not stored when it arrives after the switch', async () => {
    invalidateClientCache(KEY);
    let answer: (value: string) => void = () => undefined;
    const late = getOrSetClientCached(KEY, () => new Promise<string>((resolve) => { answer = resolve; }));
    enter(8);
    expect(await read('B')).toBe('B');
    answer('late A');
    expect(await late).toBe('late A');
    expect(held()).toBe('B');
  });

  it('stays through a renewed token and a changed name: the workspace and the person are the same', () => {
    enter(7, 2);
    persistWebToken(token({ sub: 'ada', exp: 2 }));
    patchStoredUser({ name: 'Ada L.' });
    window.dispatchEvent(new StorageEvent('storage', { key: 'bf_tenant_token' }));
    expect(held()).toBe('A');
  });

  it('a host\'s renewed token keeps it, and its token for another workspace does not', async () => {
    setEmbedAuth(token({ tid: 8, sub: 'ada', exp: 1 }));
    await read('B');
    setEmbedAuth(token({ tid: 8, sub: 'ada', exp: 2 }));
    expect(held()).toBe('B');
    setEmbedAuth(token({ tid: 9, sub: 'ada' }));
    expect(held()).toBeUndefined();
  });
});
