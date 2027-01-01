// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { ReactNode } from 'react';
import { afterAll, afterEach, expect, it, vi } from 'vitest';
import { policyForInferenceMode } from '@builderforce/local-first';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

/* regression: the editor gave its boards no workspace and no leave to sync, so a saved session could not be read in and no edit left the device. */

const passThrough = vi.hoisted(() => ({ children }: { children: ReactNode }) => children);
vi.mock('@seanhogg/builderforce-brain-embedded', async (original) => ({ ...(await original<object>()), BrainProvider: passThrough }));
vi.mock('@/components/ToastProvider', () => ({ ToastProvider: passThrough }));
vi.mock('@/components/ConfirmProvider', () => ({ ConfirmProvider: passThrough }));
vi.mock('../engines/pageEngines', () => ({ webviewLocalFetch: vi.fn() }));
vi.mock('../bridge/hostPersistence', () => ({ createHostPersistence: () => ({}) }));
vi.mock('../run/hostRunDriver', () => ({ installHostRunDriver: () => () => undefined }));
vi.mock('./hostActions', () => ({ installCanvasHost: vi.fn() }));

/** What reached the server, by route. */
const sent: { path: string; body: { destination?: object; boardIds?: string[]; events?: { eventId: string; clientEntityId: string }[] } }[] = [];
vi.stubGlobal('fetch', vi.fn(async (input: string, request?: RequestInit) => {
  const body = request?.body ? JSON.parse(String(request.body)) : {};
  sent.push({ path: new URL(String(input)).pathname, body });
  const answer = body.events
    ? { receipts: body.events.map(({ eventId }: { eventId: string }) => ({ eventId, status: 'accepted', receivedAt: new Date().toISOString(), serverVersion: 1 })) }
    : { records: [] };
  return new Response(JSON.stringify(answer), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));

import { getStudioRuntime, resetStudioRuntime, studioDestination } from '@/lib/localFirst/studioRuntime';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { pullBoardSnapshots } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { installWebviewPlatformPolicy } from '../platform/platformPolicy';
import type { InitData } from '../bridge/vscodeBridge';
import { CanvasScreenProviders } from './CanvasScreenProviders';

installWebviewPlatformPolicy();

const BOUND = { kind: 'bound', tenantId: '7' };
const token = (tid: number) => `h.${btoa(JSON.stringify({ tid, sub: 'me', role: 'owner' }))}.s`;
const fromHost = (frame: Partial<InitData> & { type: string }) => window.dispatchEvent(new MessageEvent('message', { data: frame }));

/** The screen as the host opens it: a saved session of workspace 7, with a token for workspace `tid`. */
function openScreen(tid: number, mode: 'hybrid' | 'local-only' = 'hybrid') {
  const init = {
    type: 'init', baseUrl: 'https://api.builderforce.ai', token: token(tid), tenantId: 7, signedIn: true, hasWorkspace: true, labels: {},
    platformPolicy: policyForInferenceMode(mode), inferenceMode: mode, session: { id: crypto.randomUUID(), title: 'Session', webOrigin: 'https://builderforce.ai' },
  } as unknown as InitData & { type: string };
  fromHost(init);
  // Read while the screen is first drawn: a board asks for its workspace before anything else has run.
  const seen: object[] = [];
  const Board = () => { seen.push(studioDestination()); return null; };
  render(<CanvasScreenProviders init={init}><Board /></CanvasScreenProviders>);
  return { boardId: init.session!.id, first: seen[0] };
}

const requests = (route: string) => sent.filter(({ path }) => path.endsWith(`/sync/v1/${route}`)).map(({ body }) => body);

afterEach(async () => { cleanup(); await resetStudioRuntime(); sent.length = 0; });
afterAll(() => vi.unstubAllGlobals());

it('regression: a saved session has a bound destination from the first draw, is pulled from it and pushed to it', async () => {
  const { boardId, first } = openScreen(7);
  expect(first).toEqual(BOUND);
  const runtime = (await getStudioRuntime())!;
  await pullBoardSnapshots({ transport: runtime.transport, destination: studioDestination() }, [boardId]);
  expect(requests('pull')).toEqual([expect.objectContaining({ destination: BOUND, boardIds: [boardId] })]);

  await createBoard(runtime.ctx, { boardId, destination: studioDestination(), header: { title: 'Session' } });
  await vi.waitFor(() => expect(requests('push').flatMap(({ events }) => events!.map(({ clientEntityId }) => clientEntityId))).toContain(boardId), { timeout: 10_000 });
  expect(requests('push')[0]).toMatchObject({ destination: BOUND });
}, 20_000);

it('regression: with a token for another workspace the screen has no destination, until the right one comes', () => {
  const { first } = openScreen(8);
  expect(first).toEqual({ kind: 'unbound' });
  act(() => { fromHost({ type: 'token', token: token(7) }); });
  expect(studioDestination()).toEqual(BOUND);
  act(() => { fromHost({ type: 'token', token: null }); });
  expect(studioDestination()).toEqual({ kind: 'unbound' });
});

it('regression: a person who keeps everything on this device has nothing pulled for them', async () => {
  const { boardId } = openScreen(7, 'local-only');
  const runtime = (await getStudioRuntime())!;
  await expect(pullBoardSnapshots({ transport: runtime.transport, destination: studioDestination() }, [boardId])).rejects.toThrow();
  expect(requests('pull')).toEqual([]);
});
