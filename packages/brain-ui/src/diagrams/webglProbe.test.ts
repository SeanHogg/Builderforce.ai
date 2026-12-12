import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetWebglProbe, webglAvailable } from './webglProbe';

afterEach(() => {
  vi.restoreAllMocks();
  resetWebglProbe();
});

describe('webglAvailable', () => {
  it('regression: the WebGL probe runs once and is released', () => {
    const loseContext = vi.fn();
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({ getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext } : null) } as never);
    expect(webglAvailable()).toBe(true);
    expect(webglAvailable()).toBe(true);
    expect(webglAvailable()).toBe(true);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('regression: a probe that throws is logged with its reason and reads as unavailable', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('gpu blocked');
    });
    expect(webglAvailable()).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toContain('gpu blocked');
  });
});
