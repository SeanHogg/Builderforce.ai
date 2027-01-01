// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestLocks } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

/** A fresh copy of the module is another tab, or this one after a reload: storage and locks are shared, memory is not. */
const openTab = async () => { vi.resetModules(); return import('./hostedRunMark'); };

beforeEach(() => window.localStorage.clear());

describe('hostedRunMark', () => {
  it('a run another tab still works on was not left behind', async () => {
    const locks = openTestLocks();
    (await openTab()).markHosted(7, locks);
    expect(await (await openTab()).wasLeftBehind(7, locks)).toBe(false);
  });

  it('regression: after a reload the run reads as left behind, until it is forgotten', async () => {
    (await openTab()).markHosted(7, openTestLocks());
    // The browser dropped the old page's locks.
    const reloaded = await openTab();
    expect(await reloaded.wasLeftBehind(7, openTestLocks())).toBe(true);
    reloaded.forgetRun(7);
    expect(await reloaded.wasLeftBehind(7, openTestLocks())).toBe(false);
  });

  it('a run that ended here leaves nothing behind', async () => {
    const tab = await openTab();
    const release = tab.markHosted(7, openTestLocks());
    expect(await tab.wasLeftBehind(7, openTestLocks())).toBe(false);
    release();
    expect(await (await openTab()).wasLeftBehind(7, openTestLocks())).toBe(false);
  });

  it('regression: a run whose end was never stored keeps its note, so it reads as left behind', async () => {
    const tab = await openTab();
    tab.markHosted(7, openTestLocks())(true);
    expect(await tab.wasLeftBehind(7, openTestLocks())).toBe(true);
    tab.forgetRun(7);
    expect(await tab.wasLeftBehind(7, openTestLocks())).toBe(false);
  });

  it('a run this browser never worked on is the API\'s to judge', async () => {
    expect(await (await openTab()).wasLeftBehind(99, openTestLocks())).toBe(false);
  });
});
