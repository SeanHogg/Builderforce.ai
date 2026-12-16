import { afterEach, describe, expect, it, vi } from 'vitest';
import { subscribePageErrors, type PageError } from './pageErrors';

function rejection(reason: unknown): Event {
  const ev = new Event('unhandledrejection') as Event & { reason?: unknown };
  ev.reason = reason;
  return ev;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('subscribePageErrors', () => {
  it('normalizes a window error event', () => {
    const seen: PageError[] = [];
    const stop = subscribePageErrors((e) => seen.push(e));
    const err = new Error('kaput');
    window.dispatchEvent(new ErrorEvent('error', { message: 'kaput', error: err, filename: 'https://x.test/a.js' }));
    stop();
    expect(seen).toEqual([{ message: 'kaput', stack: err.stack, error: err, filename: 'https://x.test/a.js' }]);
  });

  it('synthesizes an Error when the event carries none', () => {
    const seen: PageError[] = [];
    const stop = subscribePageErrors((e) => seen.push(e));
    window.dispatchEvent(new ErrorEvent('error', { message: 'Script error.' }));
    stop();
    expect(seen[0]!.error).toBeInstanceOf(Error);
    expect((seen[0]!.error as Error).message).toBe('Script error.');
    expect(seen[0]!.stack).toBeUndefined();
  });

  it('normalizes rejection reasons: Error, string, other, and none', () => {
    const seen: PageError[] = [];
    const stop = subscribePageErrors((e) => seen.push(e));
    const err = new Error('rejected');
    window.dispatchEvent(rejection(err));
    window.dispatchEvent(rejection('plain string'));
    window.dispatchEvent(rejection({ code: 7 }));
    window.dispatchEvent(rejection(undefined));
    stop();
    expect(seen[0]).toMatchObject({ message: 'rejected', stack: err.stack, error: err });
    expect(seen[1]).toMatchObject({ message: 'plain string', error: 'plain string' });
    expect(seen[2]).toMatchObject({ message: '{"code":7}', error: { code: 7 } });
    expect(seen[3]!.error).toBeInstanceOf(Error);
    expect((seen[3]!.error as Error).message).toBe('Unhandled promise rejection');
  });

  it('installs ONE listener pair however many subscribers, and removes it with the last', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const a = vi.fn();
    const b = vi.fn();
    const stopA = subscribePageErrors(a);
    const stopB = subscribePageErrors(b);
    const installed = (spy: typeof add) => spy.mock.calls.filter(([t]) => t === 'error' || t === 'unhandledrejection').length;
    expect(installed(add)).toBe(2);

    window.dispatchEvent(new ErrorEvent('error', { message: 'both', error: new Error('both') }));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);

    stopA();
    expect(installed(remove)).toBe(0);
    window.dispatchEvent(new ErrorEvent('error', { message: 'only b', error: new Error('only b') }));
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);

    stopB();
    expect(installed(remove)).toBe(2);
    window.dispatchEvent(new ErrorEvent('error', { message: 'nobody' }));
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('unsubscribing twice is harmless', () => {
    const stop = subscribePageErrors(vi.fn());
    const other = vi.fn();
    const stopOther = subscribePageErrors(other);
    stop();
    stop();
    window.dispatchEvent(new ErrorEvent('error', { message: 'x', error: new Error('x') }));
    expect(other).toHaveBeenCalledTimes(1);
    stopOther();
  });

  it('a throwing subscriber does not starve the others', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const good = vi.fn();
    const stopBad = subscribePageErrors(() => {
      throw new Error('subscriber bug');
    });
    const stopGood = subscribePageErrors(good);
    window.dispatchEvent(new ErrorEvent('error', { message: 'x', error: new Error('x') }));
    expect(good).toHaveBeenCalledTimes(1);
    stopBad();
    stopGood();
  });
});
