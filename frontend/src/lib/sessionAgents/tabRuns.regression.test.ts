// @vitest-environment jsdom
/** What only this tab knows of a session's agents: a wait that can be given up, and a run or a result that closing the tab would lose. */
import { expect, it, vi } from 'vitest';
import { addHosted, cancelStartsOf, discardResult, endStart, forgetStartFailure, forgetUnsaved, removeHosted, saveUnsaved, setStarting, settleFailures, startFailureOf, tabNeedsRuntime } from './tabRuns';

const RUN = { hear: async () => undefined, working: () => true,over: Promise.resolve() };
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

it('regression: a result that turns out to be lost is not offered again, and is not taken for a stored one', async () => {
  const save = vi.fn(async () => { discardResult('s1', 'c', 12, new Error('gone')); return true; });
  removeHosted('s1', 'c', 12, save);
  expect(await saveUnsaved('s1', 'c')).toBeNull();
  expect(closingIsHeld()).toBe(false);
  expect(await saveUnsaved('s1', 'c')).toBeNull();
  expect(save).toHaveBeenCalledOnce();
});

it('regression: a try that throws can be made again', async () => {
  const save = vi.fn(async () => true).mockRejectedValueOnce(new Error('offline'));
  removeHosted('s1', 'd', 13, save);
  await expect(saveUnsaved('s1', 'd')).rejects.toThrow('offline');
  expect(await saveUnsaved('s1', 'd')).toBe(13);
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

it('regression: a start in progress counts as work, and needs the runtime only once its app is up', () => {
  setStarting('s3', 'a', 'app');
  expect(closingIsHeld()).toBe(true);
  expect(tabNeedsRuntime()).toBe(false);
  setStarting('s3', 'a', 'run');
  expect(tabNeedsRuntime()).toBe(true);
  endStart('s3', 'a');
  expect(closingIsHeld()).toBe(false);
  expect(tabNeedsRuntime()).toBe(false);
});

it('regression: a run that is only finishing does not hold the runtime', () => {
  let working = true;
  addHosted('s3', 'b', 11, { ...RUN, working: () => working });
  expect(tabNeedsRuntime()).toBe(true);
  working = false;
  expect(tabNeedsRuntime()).toBe(false);
  removeHosted('s3', 'b', 11, null);
});

it('regression: a failure from before the runs were read gets the newest run then known, once', () => {
  endStart('s4', 'a', { code: null, error: new Error('offline') });
  endStart('s40', 'a', { code: null, error: new Error('offline') });
  settleFailures('s4', () => 5);
  settleFailures('s4', () => 9);
  expect(startFailureOf('s4', 'a')?.afterRun).toBe(5);
  expect(startFailureOf('s40', 'a')?.afterRun).toBeUndefined();
  endStart('s4', 'a');
  endStart('s40', 'a');
});

it('a failed start stands until it is forgotten or another start begins', () => {
  const failure = { code: 'app_failed', error: new Error('app_failed') };
  endStart('s2', 'a', failure);
  expect(startFailureOf('s2', 'a')).toBe(failure);
  forgetStartFailure('s2', 'a');
  expect(startFailureOf('s2', 'a')).toBeNull();
});
