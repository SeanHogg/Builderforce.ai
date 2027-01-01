// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

/* regression: what a person made before signing in stayed on the device for good, and nothing said so. */

interface Board { title?: string; nodes: { data: { kind: string } }[]; timeline?: unknown[]; tenant: number | null }
const h = vi.hoisted(() => ({
  token: null as string | null, changed: new Set<() => void>(), post: vi.fn(), request: vi.fn(),
  boards: new Map<string, Board>(), claim: vi.fn(), report: vi.fn(async () => undefined),
  watched: { boardId: '', enabled: false, accepted: (_id: string): void => undefined }, planLimited: false, mayPush: true,
}));
const tenant = () => (h.token ? (JSON.parse(atob(h.token.split('.')[1]!)) as { tid: number }).tid : null);
const bind = (id: string) => { const board = h.boards.get(id); if (board && board.tenant === null) board.tenant = tenant(); };
vi.mock('../bridge/vscodeBridge', () => ({
  getToken: () => h.token, post: h.post, request: h.request,
  onTokenChange: (run: () => void) => { h.changed.add(run); return () => { h.changed.delete(run); }; },
}));
vi.mock('@/lib/pendingWork', () => ({
  claimPendingDrafts: h.claim, reportStudioFailure: h.report,
  bindLocalBoard: async (id: string) => bind(id),
  listWorkspaceBoards: async () => [...h.boards].filter(([, board]) => board.tenant === tenant()).map(([sessionId]) => ({ sessionId })),
  readLocalCreationSession: async (id: string) => h.boards.get(id) ?? null,
}));
vi.mock('@/components/canvas/useBoardSyncOutcome', () => ({
  useBoardSyncOutcome: (boardId: string, enabled: boolean, accepted: (id: string) => void) => { h.watched = { boardId, enabled, accepted }; return { planLimited: h.planLimited }; },
}));
vi.mock('@/lib/localFirst/syncPushRole', () => ({ mayPushBoards: () => h.mayPush }));

import { addHostDraft, draftTouched } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { useDraftClaim } from './useDraftClaim';

const token = (tid: number, exp = 1) => `h.${btoa(JSON.stringify({ tid, exp }))}.s`;
const issue = (next: string | null) => act(async () => { h.token = next; for (const run of h.changed) run(); });
const SAVED = { id: 'saved', title: 'Saved', webOrigin: '', durable: true };
/** The draft of this test: what is known of a draft is kept for as long as the page is open. */
let draft = { id: '', title: 'Draft', webOrigin: '', durable: false };
let drafts = 0;
const nextDraft = () => {
  const next = { ...draft, id: `draft-${drafts += 1}` };
  addHostDraft(next.id);
  return next;
};
const init = (over: Partial<InitData> = {}) => ({ labels: {}, tenantId: 7, signedIn: true, session: draft, ...over }) as unknown as InitData;
/** A person's first object on the draft, saved on this device. */
const putSomethingOn = (id: string) => {
  h.boards.set(id, { nodes: [{ data: { kind: 'sticky' } }], tenant: null });
  draftTouched(id);
};

/** The screen; `push` is the host's next frame. */
function openScreen(first: InitData) {
  const shown = { current: undefined as unknown as ReturnType<typeof useDraftClaim> };
  let show = (_init: InitData): void => undefined;
  function Screen() {
    const [now, setNow] = useState(first);
    show = setNow;
    shown.current = useDraftClaim(now);
    return null;
  }
  render(<Screen />);
  return { shown, push: (next: InitData) => act(async () => show(next)) };
}
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 0)); });
const steps = () => h.post.mock.calls.map(([, message]) => message as { step: string; savedId?: string });
/** The host's answer, given when the test says so. */
function answerLater() {
  let answer = (_last: { id: string } | null): void => undefined;
  h.request.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  return (last: { id: string } | null) => act(async () => answer(last));
}

beforeEach(() => {
  Object.assign(h, { token: null, boards: new Map(), planLimited: false, mayPush: true });
  draft = nextDraft();
  h.request.mockReset().mockResolvedValue(null);
  h.claim.mockReset().mockImplementation(async () => {
    for (const [id, { nodes }] of h.boards) if (nodes.length) bind(id);
    return { claimed: [], failed: 0 };
  });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('regression: signing in takes the draft to the workspace once, and the host is told when the workspace has it', async () => {
  putSomethingOn(draft.id);
  const { shown, push } = openScreen(init({ signedIn: false }));
  await settle();
  expect(h.claim).not.toHaveBeenCalled();
  await issue(token(7));
  await push(init());
  await settle();
  expect(h.claim).toHaveBeenCalledTimes(1);
  expect(h.request).not.toHaveBeenCalled();
  expect(h.watched).toMatchObject({ boardId: draft.id, enabled: true });
  expect(steps()).toEqual([{ step: 'held' }, { step: 'bound' }]);
  act(() => h.watched.accepted(draft.id));
  expect(steps().at(-1)).toEqual({ step: 'saved', savedId: draft.id });

  await issue(token(7, 2));
  await push(init({ session: { ...draft, durable: true } }));
  await settle();
  expect(h.claim).toHaveBeenCalledTimes(1);
  expect(shown.current.problem).toBeNull();

  await push(init({ signedIn: false, session: nextDraft() }));
  await push(init());
  await settle();
  expect(h.claim).toHaveBeenCalledTimes(2);
});

it('regression: nothing is claimed while the token is another workspace\'s, or the selected one cannot be worked in', async () => {
  h.token = token(8);
  const { push } = openScreen(init());
  await settle();
  await push(init({ workspacePark: {} as InitData['workspacePark'] }));
  await issue(token(7));
  await settle();
  expect(h.claim).not.toHaveBeenCalled();
  await push(init());
  await settle();
  expect(h.claim).toHaveBeenCalledTimes(1);
});

it('regression: a draft nothing was put on gives way to the last saved session, which the host is asked for, and the others are claimed', async () => {
  h.token = token(7);
  h.boards.set('older', { nodes: [{ data: { kind: 'sticky' } }], tenant: null });
  h.request.mockResolvedValue({ id: 'saved' });
  const { shown, push } = openScreen(init());
  await settle();
  expect(h.request.mock.calls).toEqual([['session.lastSaved']]);
  expect(steps()).toEqual([{ step: 'left', savedId: 'saved' }]);
  await push(init({ session: SAVED }));
  await settle();
  expect(h.claim).toHaveBeenCalledTimes(1);
  expect(h.boards.get('older')?.tenant).toBe(7);
  expect(h.boards.has(draft.id)).toBe(false);
  expect(shown.current.problem).toBeNull();
});

it('regression: an object added between the request and the reply wins: the draft stays, and is the workspace\'s', async () => {
  h.token = token(7);
  const answer = answerLater();
  openScreen(init());
  await settle();
  expect(h.request).toHaveBeenCalledTimes(1);
  act(() => putSomethingOn(draft.id));
  await answer({ id: 'saved' });
  await settle();
  expect(steps()).toEqual([{ step: 'held' }, { step: 'bound' }]);
  expect(h.boards.get(draft.id)?.tenant).toBe(7);
  expect(h.watched).toMatchObject({ boardId: draft.id, enabled: true });
});

it('regression: an object added after the panel said it leaves, before the other session is there, keeps the draft, which is the workspace\'s', async () => {
  h.token = token(7);
  h.request.mockResolvedValue({ id: 'saved' });
  openScreen(init());
  await settle();
  expect(steps()).toEqual([{ step: 'left', savedId: 'saved' }]);
  act(() => putSomethingOn(draft.id));
  await settle();
  expect(steps()).toEqual([{ step: 'left', savedId: 'saved' }, { step: 'held' }, { step: 'bound' }]);
  expect(h.boards.get(draft.id)?.tenant).toBe(7);
  expect(h.watched).toMatchObject({ boardId: draft.id, enabled: true });
});

it('regression: a last save that comes in with the other session on screen is said to the host, and the draft it brings back is watched', async () => {
  h.token = token(7);
  h.request.mockResolvedValue({ id: 'saved' });
  const { shown, push } = openScreen(init());
  await settle();
  await push(init({ session: SAVED }));
  act(() => putSomethingOn(draft.id));
  await settle();
  expect(steps()).toEqual([{ step: 'left', savedId: 'saved' }, { step: 'held' }]);
  expect(h.watched.enabled).toBe(false);
  await push(init());
  await settle();
  expect(steps().at(-1)).toEqual({ step: 'bound' });
  expect(h.boards.get(draft.id)?.tenant).toBe(7);
  expect(h.watched).toMatchObject({ boardId: draft.id, enabled: true });
  expect(shown.current.problem).toBeNull();
});

it('regression: a name the person gave the draft counts as something on it', async () => {
  h.token = token(7);
  h.request.mockResolvedValue({ id: 'saved' });
  h.boards.set(draft.id, { title: 'Plans', nodes: [], tenant: null });
  openScreen(init());
  await settle();
  expect(h.request).not.toHaveBeenCalled();
  expect(h.boards.get(draft.id)?.tenant).toBe(7);
});

it('regression: a frame the host sends again while it is asked, for another theme or model, answers nothing', async () => {
  h.token = token(7);
  const answer = answerLater();
  const { push } = openScreen(init());
  await settle();
  await push(init());
  await push(init({ labels: { changed: 'yes' } }));
  await settle();
  expect(h.request).toHaveBeenCalledTimes(1);
  expect(h.post).not.toHaveBeenCalled();
  expect(h.watched.enabled).toBe(false);
  await answer({ id: 'saved' });
  await settle();
  expect(steps()).toEqual([{ step: 'left', savedId: 'saved' }]);
});

it('regression: where the host has no session to go to the draft stays, and goes to the workspace once something is on it', async () => {
  h.token = token(7);
  const { shown } = openScreen(init());
  await settle();
  expect(steps()).toEqual([{ step: 'bound' }]);
  expect(h.boards.size).toBe(0);
  expect(h.watched).toMatchObject({ boardId: draft.id, enabled: true });
  expect(shown.current.problem).toBeNull();
});

it('regression: a draft that could not be taken is said, and can be tried again', async () => {
  h.token = token(7);
  putSomethingOn(draft.id);
  h.claim.mockResolvedValueOnce({ claimed: [], failed: 1 });
  const { shown } = openScreen(init());
  await settle();
  expect(shown.current.problem).toBe('failed');
  const failure = new Error('store closed');
  h.claim.mockRejectedValueOnce(failure);
  act(() => shown.current.retry());
  await settle();
  expect(h.report).toHaveBeenCalledWith('draftClaim', failure);
  expect(shown.current.problem).toBe('failed');
  act(() => shown.current.retry());
  await settle();
  expect(shown.current.problem).toBeNull();
  expect(h.watched.enabled).toBe(true);
});

it('regression: a plan with no room for it, or a role that saves nothing, is said for as long as the draft waits', async () => {
  h.token = token(7);
  putSomethingOn(draft.id);
  h.planLimited = true;
  const plan = openScreen(init());
  await settle();
  expect(plan.shown.current.problem).toBe('plan');
  cleanup();

  h.planLimited = false;
  h.mayPush = false;
  const role = openScreen(init());
  await settle();
  expect(role.shown.current.problem).toBe('role');
});

it('regression: a draft one workspace took and has no room for is said to be that one\'s in another, where a new draft can be started', async () => {
  h.token = token(7);
  putSomethingOn(draft.id);
  h.planLimited = true;
  const { shown, push } = openScreen(init());
  await settle();
  expect(shown.current.problem).toBe('plan');

  await issue(token(8));
  await push(init({ tenantId: 8 }));
  await settle();
  expect(shown.current.problem).toBe('elsewhere');
  expect(h.boards.get(draft.id)?.tenant).toBe(7);
  expect(h.watched.enabled).toBe(false);

  h.planLimited = false;
  h.post.mockClear();
  act(() => shown.current.startNew());
  expect(steps()).toEqual([{ step: 'new' }]);
  const fresh = nextDraft();
  await push(init({ tenantId: 8, session: fresh }));
  await settle();
  expect(shown.current.problem).toBeNull();
  expect(steps().at(-1)).toEqual({ step: 'bound' });
  expect(h.watched).toMatchObject({ boardId: fresh.id, enabled: true });
});
