// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it } from 'vitest';
import { getStoredTenant, setEmbedAuth } from './auth';
import { studioDestination } from './pendingWork';

/* regression: a host that hands over a token gave this page no workspace, so its boards had nowhere to sync to. */

const STORED = JSON.stringify({ id: 'stored', name: 'Stored' });
const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;

beforeEach(() => { localStorage.clear(); localStorage.setItem('bf_tenant', STORED); });
afterEach(() => { setEmbedAuth(null); localStorage.clear(); });

it('regression: the workspace is the one the host\'s token names, through a renewal, a switch and a sign-out', () => {
  localStorage.clear();
  expect(studioDestination().kind).toBe('unbound');
  setEmbedAuth(token({ tid: 7, role: 'contributor', exp: 1 }));
  expect(getStoredTenant()).toEqual({ id: '7', name: '', role: 'contributor' });
  expect(studioDestination()).toEqual({ kind: 'bound', tenantId: '7' });
  setEmbedAuth(token({ tid: 7, role: 'contributor', exp: 2 }));
  expect(studioDestination()).toEqual({ kind: 'bound', tenantId: '7' });
  setEmbedAuth(token({ tid: 8 }));
  expect(studioDestination()).toEqual({ kind: 'bound', tenantId: '8' });
  setEmbedAuth(null);
  expect(studioDestination().kind).toBe('unbound');
  expect(localStorage.length).toBe(0);
});

it('regression: what this browser stored never answers for the host, nor is it written', () => {
  setEmbedAuth(token({ tid: '7' }));
  expect(getStoredTenant()?.id).toBe('7');
  setEmbedAuth(token({ sub: 'me' }));
  expect(getStoredTenant()).toBeNull();
  expect(studioDestination().kind).toBe('unbound');
  expect(localStorage.getItem('bf_tenant')).toBe(STORED);
});
