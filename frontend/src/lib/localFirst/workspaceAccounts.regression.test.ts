// @vitest-environment jsdom
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock('@/lib/auth', () => ({ getStoredUser: () => world.user }));

const { accountHasWorkspaces, notedDestination } = await import('./workspaceAccounts');

const bound = (tenantId: string): EntityDestination => ({ kind: 'bound', tenantId });

afterEach(() => { localStorage.clear(); world.user = null; });

describe('regression: the Studio runtime notes who works in the workspace it writes to', () => {
  it('notes each workspace for the person signed in, and hands the destination on unchanged', () => {
    world.user = { id: 'ada' };
    for (const destination of [bound('1'), bound('2')]) expect(notedDestination(destination)).toBe(destination);
    expect(accountHasWorkspaces('ada', ['1', '2'])).toBe(true);
  });

  it('notes nothing for a guest\'s board, or with nobody signed in', () => {
    notedDestination(bound('1'));
    world.user = { id: 'ada' };
    notedDestination(UNBOUND_DESTINATION);
    expect(localStorage.length).toBe(0);
  });
});
