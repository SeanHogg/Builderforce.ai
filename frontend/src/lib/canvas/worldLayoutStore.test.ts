// @vitest-environment jsdom
/** The one layout of the World: what a step shows before and after the workspace answers, and where it is kept. */
import { beforeEach, expect, it, vi } from 'vitest';
import { DESIGN_LAYOUT, patchedLayout, type WorldLayout, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';

const api = vi.hoisted(() => ({ read: vi.fn(), change: vi.fn() }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, worldLayout: api.read, changeWorldLayout: api.change } };
});

const reported = vi.hoisted(() => vi.fn());
// `recordedFailure` reports from inside its own module (its test is `lib/reportError.test.ts`): what the store hands it is asked here.
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()),
  recordedFailure: <T,>(what: string, fallback: T) => (caught: unknown): T => { reported(what, caught); return fallback; },
}));

import { ApiRequestError } from '@/lib/apiClient';
import { changeWorldLayout, followWorldLayout, openWorldLayout, readLayoutAgain, standsSo, subscribeWorldLayout, worldLayoutState } from './worldLayoutStore';

const lamp = (x: number): WorldLayout['decor'][string] => ({ kind: 'lamp', x, z: 1 });
const shown = () => worldLayoutState().layout;

/** What the workspace keeps, by the same rule of a patch. */
let stored: WorldLayout;
let person = 0;
let whose = '';

beforeEach(async () => {
  localStorage.clear();
  reported.mockReset();
  stored = DESIGN_LAYOUT;
  api.read.mockReset().mockImplementation(async () => ({ layout: stored, canEdit: true }));
  api.change.mockReset().mockImplementation(async (patch: WorldLayoutPatch) => { stored = patchedLayout(stored, patch); return { layout: stored, canEdit: true }; });
  whose = `p${person += 1}:1`;
  openWorldLayout(whose);
  await readLayoutAgain(whose);
});

it('regression: a step is shown as it will be kept, so nothing moves when the workspace answers', async () => {
  const step = changeWorldLayout({ decor: { 'd-1': lamp(4.12345) } });
  const before = shown();
  expect(before.decor).toEqual({ 'd-1': lamp(4.12) });
  expect(api.change).not.toHaveBeenCalled();
  expect(await step).toEqual({ ok: true });
  expect(api.change).toHaveBeenCalledWith({ decor: { 'd-1': lamp(4.12) } });
  expect(shown()).toBe(before);
});

it('what the workspace answers is what stands, with what somebody else did meanwhile', async () => {
  stored = { ...DESIGN_LAYOUT, decor: { 'd-theirs': lamp(9) } };
  await changeWorldLayout({ decor: { 'd-1': lamp(4) } });
  expect(shown().decor).toEqual({ 'd-theirs': lamp(9), 'd-1': lamp(4) });
});

it('two steps go one after the other, and an answer to the first does not take the second off the ground', async () => {
  const seen: string[][] = [], stop = subscribeWorldLayout(() => { seen.push(Object.keys(shown().decor)); });
  await Promise.all([changeWorldLayout({ decor: { 'd-1': lamp(1) } }), changeWorldLayout({ decor: { 'd-2': lamp(5) } })]);
  stop();
  expect(seen.slice(1).every((ids) => ids.length === 2)).toBe(true);
  expect(Object.keys(stored.decor)).toEqual(['d-1', 'd-2']);
});

it('regression: refused ground puts the thing back, says what is in the way, and reads the ground again', async () => {
  const refusal = { reason: 'taken', id: 'd-1', by: 'session' } as const;
  api.change.mockRejectedValue(new ApiRequestError('taken', 409, 'world_layout_refused', { refusal }));
  stored = { ...DESIGN_LAYOUT, decor: { 'd-theirs': lamp(9) } };
  expect(await changeWorldLayout({ decor: { 'd-1': lamp(1) } })).toEqual({ ok: false, refusal });
  await readLayoutAgain(whose);
  expect(shown().decor).toEqual({ 'd-theirs': lamp(9) });
});

it('who may not change the ground changes nothing', async () => {
  api.read.mockResolvedValue({ layout: stored, canEdit: false });
  await readLayoutAgain(whose);
  expect(await changeWorldLayout({ decor: { 'd-1': lamp(1) } })).toEqual({ ok: false, refusal: null });
  expect(api.change).not.toHaveBeenCalled();
  expect(shown()).toEqual(DESIGN_LAYOUT);
});

it('regression: without a workspace this device keeps the person\'s own World, and nothing is asked of a server', async () => {
  api.read.mockClear();
  openWorldLayout(null);
  expect(worldLayoutState()).toMatchObject({ known: true, canEdit: true, layout: DESIGN_LAYOUT });
  expect(await changeWorldLayout({ scenery: { 'pine:3': { off: true } } })).toEqual({ ok: true });
  openWorldLayout(whose);
  expect(shown().scenery).toEqual({});
  openWorldLayout(null);
  expect(shown().scenery).toEqual({ 'pine:3': { off: true } });
  expect(api.read).not.toHaveBeenCalled();
  expect(api.change).not.toHaveBeenCalled();
});

it('regression: without a workspace a step is put on what another page of this browser kept meanwhile', async () => {
  const key = 'builderforce:world:layout:device', theirs = { ...DESIGN_LAYOUT, decor: { 'd-theirs': lamp(9) } };
  openWorldLayout(null);
  localStorage.setItem(key, JSON.stringify(theirs));
  expect(await changeWorldLayout({ decor: { 'd-1': lamp(1) } })).toEqual({ ok: true });
  expect(shown().decor).toEqual({ 'd-theirs': lamp(9), 'd-1': lamp(1) });
  expect(JSON.parse(localStorage.getItem(key)!).decor).toEqual(shown().decor);

  // A thing the other page moved since is not put back from how it stood here.
  localStorage.setItem(key, JSON.stringify({ ...theirs, decor: { 'd-1': lamp(5) } }));
  expect(await changeWorldLayout({ decor: { 'd-1': lamp(2) } }, { expected: { decor: { 'd-1': lamp(1) } } })).toEqual({ ok: false, refusal: { reason: 'changed', id: 'd-1' } });
  expect(shown().decor).toEqual({ 'd-1': lamp(5) });
});

it('regression: a step says how the ground should stand only when it is told to, and is not sent when this page knows better', async () => {
  const from = { decor: { 'd-1': lamp(1) } }, to = { decor: { 'd-1': lamp(2) } };
  await changeWorldLayout(from);
  expect(api.change).toHaveBeenLastCalledWith(from);
  expect(await changeWorldLayout(to, { expected: from })).toEqual({ ok: true });
  expect(api.change).toHaveBeenLastCalledWith({ ...to, expected: from });
  expect(await changeWorldLayout(to, { expected: from })).toEqual({ ok: false, refusal: { reason: 'changed', id: 'd-1' } });
  expect(api.change).toHaveBeenCalledTimes(2);
  expect([standsSo(to), standsSo(from)]).toEqual([true, false]);
});

it('regression: a step is told what it is put on, without the one before it that was refused', async () => {
  api.change.mockRejectedValueOnce(new ApiRequestError('taken', 409, 'world_layout_refused', { refusal: { reason: 'water', id: 'd-1' } }));
  const on: (number | undefined)[] = [], puttingOn = (layout: WorldLayout) => { on.push(layout.decor['d-1']?.x); };
  await Promise.all([changeWorldLayout({ decor: { 'd-1': lamp(1) } }, { puttingOn }), changeWorldLayout({ decor: { 'd-1': lamp(2) } }, { puttingOn })]);
  expect(on).toEqual([undefined, undefined]);
});

it('regression: who may not change the ground any more is told by the workspace, and the ground is read again', async () => {
  api.read.mockClear().mockResolvedValue({ layout: stored, canEdit: false });
  api.change.mockRejectedValueOnce(new ApiRequestError('no', 403));
  expect(await changeWorldLayout({ decor: { 'd-1': lamp(1) } })).toEqual({ ok: false, refusal: null });
  await vi.waitFor(() => expect(worldLayoutState().canEdit).toBe(false));
  expect(api.read).toHaveBeenCalledOnce();
});

it('the last layout read opens again at once, before the workspace answers', async () => {
  await changeWorldLayout({ decor: { 'd-1': lamp(4) } });
  openWorldLayout('somebody:else');
  expect(worldLayoutState()).toMatchObject({ known: false, canEdit: false, layout: DESIGN_LAYOUT });
  openWorldLayout(whose);
  expect(worldLayoutState()).toMatchObject({ known: true, canEdit: false });
  expect(shown().decor).toEqual({ 'd-1': lamp(4) });
});

it('regression: back at the window the ground is read again; when that fails it is reported, and what was shown stays', async () => {
  await changeWorldLayout({ decor: { 'd-1': lamp(4) } });
  const down = new Error('down'), now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
  const stop = followWorldLayout(whose);
  try {
    await readLayoutAgain(whose);
    expect(reported).not.toHaveBeenCalled();
    api.read.mockClear().mockRejectedValue(down);
    now.mockReturnValue(Date.now() + 60_000);
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(reported).toHaveBeenCalledWith('Reading where the things of the World stand', down));
    expect(api.read).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(worldLayoutState()).toMatchObject({ known: true, canEdit: true }));
    expect(shown().decor).toEqual({ 'd-1': lamp(4) });
  } finally { stop(); now.mockRestore(); }
});

it('regression: a step that fails for another reason than the ground is reported, taken back, and names nothing in the way', async () => {
  const refusal = { reason: 'taken', id: 'd-1', by: 'session' }, unread = new ApiRequestError('taken', 409, 'world_layout_refused', { refusal: { reason: 'moon' } });
  for (const error of [new Error('down'), new ApiRequestError('broken', 500, 'internal', { refusal }), unread]) {
    api.change.mockRejectedValueOnce(error);
    expect(await changeWorldLayout({ decor: { 'd-1': lamp(1) } })).toEqual({ ok: false, refusal: null });
    expect(reported).toHaveBeenLastCalledWith('Moving a thing of the World', error);
    expect(shown().decor).toEqual({});
  }
});

it('regression: one that cannot be read leaves the World as it was designed, and known', async () => {
  api.read.mockRejectedValue(new ApiRequestError('down', 503));
  openWorldLayout('late:1');
  await readLayoutAgain('late:1');
  expect(worldLayoutState()).toMatchObject({ known: true, canEdit: false, layout: DESIGN_LAYOUT });
});
