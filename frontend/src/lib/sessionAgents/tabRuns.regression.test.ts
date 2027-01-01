// @vitest-environment jsdom
/** What only this tab knows of a session's agents: a wait that can be given up, and a run or a result that closing the tab would lose. */
import { expect, it, vi } from 'vitest';
import { addHosted, cancelStartsOf, endStart, forgetStartFailure, forgetUnsaved, removeHosted, saveUnsaved, setStarting, startFailureOf } from './tabRuns';

const RUN = { hear: async () => undefined, over: Promise.resolve() };
const closingIsHeld = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

it('regression: closing the tab is asked about while a run is hosted or its result is not stored, and only then', async () => {
  expect(closingIsHeld()).toBe(false);
  addHosted('s1', 'a', 7, RUN);
  expect(closingIsHeld()).toBe(true);
  removeHosted('s1', 'a', 7, null);
  expect(closingIsHeld()).toBe(false);

  const save = vi.fn(async () => false);
  addHosted('s1', 'a', 8, RUN);
  removeHosted('s1', 'a', 8, save);
  expect(closingIsHeld()).toBe(true);
  expect(await saveUnsaved('s1', 'a')).toBeNull();
  expect(closingIsHeld()).toBe(true);
  save.mockResolvedValue(true);
  expect(await saveUnsaved('s1', 'a')).toBe(8);
  expect(closingIsHeld()).toBe(false);
});

it('regression: a run the API has ended leaves no result to store', async () => {
  const save = vi.fn(async () => true);
  removeHosted('s1', 'b', 9, save);
  forgetUnsaved(10);
  expect(closingIsHeld()).toBe(true);
  forgetUnsaved(9);
  expect(closingIsHeld()).toBe(false);
  expect(await saveUnsaved('s1', 'b')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

it('regression: a board that closes gives up the waits of its own session only', () => {
  const ours = setStarting('s1', 'a', 'app');
  const other = setStarting('s10', 'a', 'app');
  cancelStartsOf('s1');
  expect(ours.aborted).toBe(true);
  expect(other.aborted).toBe(false);
  endStart('s1', 'a');
  endStart('s10', 'a');
});

it('a failed start stands until it is forgotten or another start begins', () => {
  const failure = { code: 'app_failed', error: new Error('app_failed') };
  endStart('s2', 'a', failure);
  expect(startFailureOf('s2', 'a')).toBe(failure);
  forgetStartFailure('s2', 'a');
  expect(startFailureOf('s2', 'a')).toBeNull();
});
