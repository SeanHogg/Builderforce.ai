// @vitest-environment jsdom
/** What a page that was cut off leaves of a rename, and whom the next page may finish it for. */
import { beforeEach, expect, it, vi } from 'vitest';

const world = { update: vi.fn<(boardId: string, patch: { title?: string }) => Promise<void>>() };
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

const ME = { id: 'me' };
const T1 = { id: 't1' };
const nextPage = async () => { vi.resetModules(); return import('./boardRenames'); };
const keyOf = (owner: string) => `builderforce:create:rename:${owner}:board`;
const leave = (owner: string, note: object) => sessionStorage.setItem(keyOf(owner), JSON.stringify(note));

beforeEach(() => {
  sessionStorage.clear();
  world.update.mockReset().mockResolvedValue(undefined);
});

it.each([['neither', 'A'], ['only the first', 'B']])('regression: renamed twice, with %s written when the page was left, the last title is kept', async (_written, stored) => {
  world.update.mockReturnValue(new Promise(() => undefined));
  const page = await nextPage();
  void page.saveRename('guest', 'board', { previous: 'A', title: 'B' }, world.update);
  void page.saveRename('guest', 'board', { previous: 'A', title: 'C' }, world.update);

  const next = await nextPage();
  expect(next.titleWithRename('guest', 'board', stored)).toBe('C');
  expect(next.renameToReplay('guest', 'board', stored)).toMatchObject({ title: 'C' });
});

it('regression: a title neither rename replaced is a newer one, and wins', async () => {
  world.update.mockReturnValue(new Promise(() => undefined));
  const page = await nextPage();
  void page.saveRename('guest', 'board', { previous: 'A', title: 'B' }, world.update);
  void page.saveRename('guest', 'board', { previous: 'B', title: 'C' }, world.update);
  expect((await nextPage()).renameToReplay('guest', 'board', 'Another tab\'s')).toBeNull();
  expect(sessionStorage.getItem(keyOf('guest'))).toBeNull();
});

it('reads a note in the shape it had before', async () => {
  leave('guest', { previous: 'A', title: 'B' });
  expect((await nextPage()).renameToReplay('guest', 'board', 'A')).toEqual({ previous: 'A', title: 'B' });
});

it('regression: the first name of a session nobody named is finished whatever language its default is listed in', async () => {
  leave('guest', { previous: 'Untitled session', title: 'B' });
  const page = await nextPage();
  expect(page.titleWithRename('guest', 'board', 'Unbenannte Sitzung')).toBe('B');
  expect(page.renameToReplay('guest', 'board', 'Unbenannte Sitzung')).toMatchObject({ title: 'B' });
});

it('regression: a rename that failed is left to the next page, not tried after every commit', async () => {
  world.update.mockRejectedValue(new Error('disk full'));
  leave('guest', { previous: 'A', title: 'B' });
  const page = await nextPage();
  await expect(page.saveRename('guest', 'board', page.renameToReplay('guest', 'board', 'A')!, world.update)).rejects.toThrow('disk full');
  expect(page.renameToReplay('guest', 'board', 'A')).toBeNull();
  expect(page.titleWithRename('guest', 'board', 'A')).toBe('B');
  expect((await nextPage()).renameToReplay('guest', 'board', 'A')).toMatchObject({ title: 'B' });
});

it.each([['a guest', 'guest'], ['the same person without a workspace', 'none:me']])('regression: a rename by %s follows the board into the workspace it was bound to', async (_who, owner) => {
  leave(owner, { previous: 'A', title: 'B' });
  const page = await nextPage();
  page.adoptRename(ME, T1, 'board');
  expect(page.renameToReplay('t1:me', 'board', 'A')).toEqual({ previous: 'A', title: 'B' });
  expect(sessionStorage.getItem(keyOf(owner))).toBeNull();
});

it.each(['none:them', 't1:them', 't2:me'])('regression: a rename under %s is not adopted', async (owner) => {
  leave(owner, { previous: 'A', title: 'B' });
  const page = await nextPage();
  page.adoptRename(ME, T1, 'board');
  expect(page.renameToReplay('t1:me', 'board', 'A')).toBeNull();
  expect(sessionStorage.getItem(keyOf(owner))).not.toBeNull();
});

it('regression: a rename whose new note storage refuses keeps the old one', async () => {
  leave('guest', { previous: 'A', title: 'B' });
  const page = await nextPage();
  const refuse = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
  try {
    page.adoptRename(ME, T1, 'board');
  } finally {
    refuse.mockRestore();
  }
  expect(sessionStorage.getItem(keyOf('guest'))).not.toBeNull();
  page.adoptRename(ME, T1, 'board');
  expect(page.renameToReplay('t1:me', 'board', 'A')).toMatchObject({ title: 'B' });
});

it('regression: a rename still being saved when its board is bound is not left behind when that save fails', async () => {
  let fail: (error: Error) => void = () => undefined;
  world.update.mockReturnValueOnce(new Promise((_resolve, reject) => { fail = reject; }));
  const page = await nextPage();
  const saving = page.saveRename('guest', 'board', { previous: 'A', title: 'B' }, world.update);
  page.adoptRename(ME, T1, 'board');
  fail(new Error('disk full'));
  await expect(saving).rejects.toThrow('disk full');
  expect(sessionStorage.getItem(keyOf('guest'))).toBeNull();
  expect(page.renameToReplay('t1:me', 'board', 'A')).toMatchObject({ title: 'B' });
});

it('a rename whose save lands after its board was bound is not made twice', async () => {
  const page = await nextPage();
  const saving = page.saveRename('guest', 'board', { previous: 'A', title: 'B' }, world.update);
  page.adoptRename(ME, T1, 'board');
  await saving;
  expect(page.renameToReplay('t1:me', 'board', 'B')).toBeNull();
  expect(sessionStorage.length).toBe(0);
});
