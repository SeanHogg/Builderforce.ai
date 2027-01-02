// @vitest-environment jsdom
/** What is on the page is read again when the window is back: once for all who show it, and not at every glance away. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readOnReturn } from './readOnReturn';

const back = () => window.dispatchEvent(new Event('focus'));
const stops: (() => void)[] = [];

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
afterEach(() => { for (const stop of stops.splice(0)) stop(); vi.useRealTimers(); });

it('regression: reads when the window is back, and only while somebody shows it', () => {
  const read = vi.fn(), store = readOnReturn(read);
  back();
  expect(read).not.toHaveBeenCalled();
  const stop = store.follow();
  back();
  expect(read).toHaveBeenCalledTimes(1);
  stop();
  back();
  expect(read).toHaveBeenCalledTimes(1);
});

it('regression: two Worlds on the page read once, and the one that is left goes on reading', () => {
  const read = vi.fn(), store = readOnReturn(read), stop = store.follow();
  stops.push(store.follow());
  back();
  expect(read).toHaveBeenCalledTimes(1);
  stop();
  back();
  expect(read).toHaveBeenCalledTimes(2);
});

it('regression: a return soon after it was read waits, whatever the reading was for; ten seconds on it is read again', () => {
  const read = vi.fn(), store = readOnReturn(read);
  stops.push(store.follow());
  store.begun();
  vi.advanceTimersByTime(9_999);
  back();
  expect(read).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  back();
  expect(read).toHaveBeenCalledTimes(1);
});
