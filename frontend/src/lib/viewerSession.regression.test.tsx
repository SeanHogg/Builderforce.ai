// @vitest-environment jsdom
/** Who is looking, on a surface whose host hands the session over: it follows the host for as long as the surface stands. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Such a surface has no `AuthProvider` over it; the test setup puts a signed-in one over every test.
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));

import { setEmbedAuth } from './auth';
import { useViewerSession } from './viewerSession';

const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;
/** Lets the announcement of a new token be heard. */
const hand = (next: string | null) => act(async () => { setEmbedAuth(next); });

beforeEach(() => localStorage.clear());
afterEach(async () => { await hand(null); localStorage.clear(); });

it('regression: signing in, switching the workspace and signing out in the host are seen by a surface that is already open', async () => {
  const { result } = renderHook(() => useViewerSession());
  expect(result.current).toEqual({ ready: true, hasTenant: false, tenantId: null, user: null });
  await hand(token({ tid: 7, sub: 'ann' }));
  expect(result.current).toMatchObject({ hasTenant: true, tenantId: '7', user: { id: 'ann' } });
  await hand(token({ tid: 8, sub: 'ann' }));
  expect(result.current.tenantId).toBe('8');
  await hand(null);
  expect(result.current).toMatchObject({ hasTenant: false, tenantId: null, user: null });
});

it('a token that was there before the surface is read as it opens', async () => {
  await hand(token({ tid: 7 }));
  expect(renderHook(() => useViewerSession()).result.current).toMatchObject({ ready: true, hasTenant: true, tenantId: '7' });
});
