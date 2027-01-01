import { afterEach, describe, expect, it, vi } from 'vitest';
import { yieldUnthrottled } from './index';

afterEach(() => { vi.unstubAllGlobals(); });

/** A message channel that delivers after the running code, as a browser's does, and remembers whether it was closed. */
function channel() {
  const closed = vi.fn();
  class Channel {
    port1 = { onmessage: null as (() => void) | null, postMessage: () => undefined, close: closed };
    port2 = { onmessage: null, postMessage: () => { void Promise.resolve().then(() => this.port1.onmessage?.()); }, close: () => undefined };
  }
  return { Channel, closed };
}

describe('yieldUnthrottled', () => {
  it('regression: waits for no timer in a page, as a hidden tab holds those back', async () => {
    const { Channel, closed } = channel();
    const timer = vi.fn();
    vi.stubGlobal('setImmediate', undefined);
    vi.stubGlobal('MessageChannel', Channel);
    vi.stubGlobal('setTimeout', timer);
    await yieldUnthrottled();
    expect(timer).not.toHaveBeenCalled();
    // An open port would keep what it holds alive.
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('takes the immediate where there is one', async () => {
    const immediate = vi.fn((done: () => void) => { done(); });
    const Channel = vi.fn();
    vi.stubGlobal('setImmediate', immediate);
    vi.stubGlobal('MessageChannel', Channel);
    await yieldUnthrottled();
    expect(immediate).toHaveBeenCalledTimes(1);
    expect(Channel).not.toHaveBeenCalled();
  });

  it('takes a timer where there is neither', async () => {
    const timer = vi.fn((done: () => void) => { done(); });
    vi.stubGlobal('setImmediate', undefined);
    vi.stubGlobal('MessageChannel', undefined);
    vi.stubGlobal('setTimeout', timer);
    await yieldUnthrottled();
    expect(timer).toHaveBeenCalledTimes(1);
  });
});
