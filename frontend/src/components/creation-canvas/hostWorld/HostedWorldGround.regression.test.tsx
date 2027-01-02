// @vitest-environment jsdom
/** The ground of a World its host draws: this device's sessions and the towns, signed out and without a board, by the web's own code. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorldGround } from '@builderforce/knowledge-graph-view';
import { setEmbedAuth } from '@/lib/auth';
import { hostWorldPorts } from '../testing/hostWorldPorts';

const seen = vi.hoisted(() => ({ push: vi.fn(), world: vi.fn(), drafts: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { push: seen.push };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
// A host's page has no sign-in of the web's own above it; the one every other test has is a signed-in person's.
vi.mock('@/lib/AuthContext', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/AuthContext')>()), useOptionalAuth: () => null }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world } };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingWork')>()),
  listPendingDrafts: seen.drafts, readHeldBoardNodes: async () => ({ nodes: new Map(), failed: [] }),
}));

import { HostedWorldGround } from './HostedWorldGround';

const row = { id: 'saved', title: 'Saved', createdAt: '2027-01-01', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: true };
const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;

async function ground(sessionId: string | undefined, readable = true) {
  const setGround = vi.fn<(ground: WorldGround | null) => void>();
  const ports = hostWorldPorts({ setGround });
  const view = render(<HostedWorldGround ports={ports} sessionId={sessionId} readable={readable}><p>board</p></HostedWorldGround>);
  // The drafts and the workspace's sessions are read.
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
  return { last: () => setGround.mock.lastCall![0], unmount: view.unmount };
}

beforeEach(() => {
  localStorage.clear();
  seen.push.mockClear();
  seen.world.mockReset().mockResolvedValue({ sessions: [row], taken: [] });
  seen.drafts.mockReset().mockResolvedValue([{ sessionId: 'd1', title: 'Draft', createdAt: '2027-01-02', updatedAt: '2027-01-02' }]);
});
afterEach(async () => { cleanup(); await act(async () => { setEmbedAuth(null); }); });

it('regression: signed out, this device\'s sessions and the towns stand, and nothing is asked of the workspace', async () => {
  const { last, unmount } = await ground(undefined);
  expect(last()!.sessions!.list.map(({ id }) => id)).toEqual(['d1']);
  expect(last()!.sessions!.entered).toBeNull();
  expect(last()!.towns.length).toBeGreaterThan(0);
  expect(seen.world).not.toHaveBeenCalled();
  unmount();
  expect(last()).toBeNull();
});

it('regression: with the workspace the host handed over its sessions stand too, and one is entered by its address', async () => {
  setEmbedAuth(token({ tid: 7, sub: 'ann' }));
  const { last } = await ground('saved');
  expect(last()!.sessions!.list.map(({ id }) => id).sort()).toEqual(['d1', 'saved']);
  expect(last()!.sessions!.entered).toBe('saved');
  last()!.sessions!.enter('d1');
  expect(seen.push).toHaveBeenCalledWith('/create/d1');
});

it('regression: while the workspace cannot be read no sessions are offered, so the World can say why; the towns stay', async () => {
  const { last } = await ground(undefined, false);
  expect(last()!.sessions).toBeNull();
  expect(last()!.towns.length).toBeGreaterThan(0);
});

it('regression: a town picked in the header is the flight the host\'s World makes, once', async () => {
  const { last } = await ground(undefined);
  const { stages, onStage } = last()!.flight;
  act(() => onStage!(stages![0]!.id));
  const { visit } = last()!.flight;
  expect(visit).toMatchObject({ town: stages![0]!.id });
  act(() => last()!.flight.onVisited!(visit!.nonce));
  expect(last()!.flight.visit).toBeUndefined();
  act(() => last()!.flight.onLeftTown!());
});
