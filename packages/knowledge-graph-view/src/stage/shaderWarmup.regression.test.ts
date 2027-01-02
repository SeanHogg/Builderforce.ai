/** regression: a scene was drawn while its shaders were still being compiled, so the page stood still until they were. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ShaderWarmup, WARMUP_MOST_MS, type Shaders } from './shaderWarmup';

const again = vi.fn(), failed = vi.fn();
beforeEach(() => { vi.useFakeTimers(); again.mockReset(); failed.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

/** Two materials, ready when they are told to be. */
function slow() {
    const ready = new Set<string>();
    const shaders = { compile: vi.fn(() => ['wood', 'glass']), isReady: vi.fn((material: string) => ready.has(material)) } satisfies Shaders<string>;
    return { shaders, finish: (...materials: string[]) => { for (const material of materials) ready.add(material); vi.advanceTimersByTime(20); } };
}

it('regression: says no until every shader is ready, asks again once, and compiles once', () => {
    const warmup = new ShaderWarmup(), { shaders, finish } = slow();
    expect(warmup.ready(0, shaders, again, failed)).toBe(false);
    finish('wood');
    expect(warmup.ready(0, shaders, again, failed)).toBe(false);
    expect(again).not.toHaveBeenCalled();
    finish('glass');
    expect(again).toHaveBeenCalledTimes(1);
    expect(warmup.ready(0, shaders, again, failed)).toBe(true);
    expect([shaders.compile.mock.calls.length, failed.mock.calls.length, vi.getTimerCount()]).toEqual([1, 0, 0]);
});

it('says yes at once when there is nothing to wait for', () => {
    expect(new ShaderWarmup().ready(0, { compile: () => ['wood'], isReady: () => true }, again, failed)).toBe(true);
    expect([again.mock.calls.length, vi.getTimerCount()]).toEqual([0, 0]);
});

it('regression: what is asked about later waits for its own shaders', () => {
    const warmup = new ShaderWarmup(), first = slow(), second = slow();
    warmup.ready(0, first.shaders, again, failed);
    first.finish('wood', 'glass');
    expect(warmup.ready(1, second.shaders, again, failed)).toBe(false);
    second.finish('wood', 'glass');
    expect(warmup.ready(1, second.shaders, again, failed)).toBe(true);
});

it('waits no longer than the limit when the shaders never say that they are ready', () => {
    const warmup = new ShaderWarmup(), { shaders } = slow();
    warmup.ready(0, shaders, again, failed);
    vi.advanceTimersByTime(WARMUP_MOST_MS - 1);
    expect(again).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect([again.mock.calls.length, vi.getTimerCount()]).toEqual([1, 0]);
    expect(warmup.ready(0, shaders, again, failed)).toBe(true);
});

it('tells a failure of the compile or of a later look, and holds nothing for it', () => {
    const lost = new Error('context lost'), warmup = new ShaderWarmup();
    expect(warmup.ready(0, { compile: () => { throw lost; }, isReady: () => true }, again, failed)).toBe(true);
    expect(failed).toHaveBeenLastCalledWith(lost);
    const { shaders } = slow();
    warmup.ready(1, shaders, again, failed);
    shaders.isReady.mockImplementation(() => { throw lost; });
    vi.advanceTimersByTime(20);
    expect([failed.mock.calls.length, again.mock.calls.length, vi.getTimerCount()]).toEqual([2, 1, 0]);
    expect(warmup.ready(1, shaders, again, failed)).toBe(true);
});

it('regression: a scene that goes away leaves nothing running', () => {
    const warmup = new ShaderWarmup(), { shaders, finish } = slow();
    warmup.ready(0, shaders, again, failed);
    warmup.dispose();
    expect(vi.getTimerCount()).toBe(0);
    finish('wood', 'glass');
    expect(again).not.toHaveBeenCalled();
});
