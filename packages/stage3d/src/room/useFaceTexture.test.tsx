import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const loads = vi.hoisted(() => ({
  made: [] as Array<{ url: string; texture: { dispose: ReturnType<typeof vi.fn>; colorSpace?: string }; done: () => void; fail: () => void }>,
}));

vi.mock('three', () => ({
  SRGBColorSpace: 'srgb',
  TextureLoader: class {
    setCrossOrigin() {}
    load(url: string, onLoad: (texture: unknown) => void, _progress?: unknown, onError?: () => void) {
      const texture = { dispose: vi.fn() };
      loads.made.push({ url, texture, done: () => onLoad(texture), fail: () => onError?.() });
    }
  },
}));

import { useFaceTexture } from './useFaceTexture';

describe('useFaceTexture', () => {
  it('returns the texture once its picture has loaded', () => {
    const { result } = renderHook(() => useFaceTexture('https://example.test/a.png'));
    expect(result.current).toBeNull();
    act(() => loads.made.at(-1)!.done());
    expect(result.current).toBe(loads.made.at(-1)!.texture);
  });

  it('regression: A -> none -> A never returns a disposed texture', () => {
    const { result, rerender } = renderHook(({ url }: { url: string | null }) => useFaceTexture(url), {
      initialProps: { url: 'https://example.test/a.png' as string | null },
    });
    const first = loads.made.at(-1)!;
    act(() => first.done());
    expect(result.current).toBe(first.texture);

    rerender({ url: null });
    expect(first.texture.dispose).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();

    // Back to the same picture: until its new load lands there is NO texture, and certainly not the disposed one.
    rerender({ url: 'https://example.test/a.png' });
    expect(result.current).not.toBe(first.texture);
    expect(result.current).toBeNull();
    const second = loads.made.at(-1)!;
    expect(second).not.toBe(first);
    act(() => second.done());
    expect(result.current).toBe(second.texture);
    expect(second.texture.dispose).not.toHaveBeenCalled();
  });

  it('regression: A -> B shows no picture until B has loaded, never A, and disposes A', () => {
    const { result, rerender } = renderHook(({ url }: { url: string }) => useFaceTexture(url), {
      initialProps: { url: 'https://example.test/a.png' },
    });
    const first = loads.made.at(-1)!;
    act(() => first.done());
    expect(result.current).toBe(first.texture);

    rerender({ url: 'https://example.test/b.png' });
    expect(first.texture.dispose).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
    const second = loads.made.at(-1)!;
    expect(second.url).toBe('https://example.test/b.png');
    act(() => second.done());
    expect(result.current).toBe(second.texture);
  });

  it('a picture that fails to load is simply no texture (never a throw)', () => {
    const { result } = renderHook(() => useFaceTexture('https://example.test/expired.png'));
    act(() => loads.made.at(-1)!.fail());
    expect(result.current).toBeNull();
  });

  it('regression: a failure after a good picture clears it, and a late load of a replaced picture is disposed unused', () => {
    const { result, rerender } = renderHook(({ url }: { url: string }) => useFaceTexture(url), {
      initialProps: { url: 'https://example.test/a.png' },
    });
    act(() => loads.made.at(-1)!.done());
    rerender({ url: 'https://example.test/b.png' });
    const failing = loads.made.at(-1)!;
    act(() => failing.fail());
    expect(result.current).toBeNull();

    // C is requested, then replaced by D before C answers: C's late answer must not be shown.
    rerender({ url: 'https://example.test/c.png' });
    const late = loads.made.at(-1)!;
    rerender({ url: 'https://example.test/d.png' });
    act(() => late.done());
    expect(late.texture.dispose).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
  });
});
