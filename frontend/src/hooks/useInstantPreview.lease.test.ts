import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const files = new Map<string, string>();
vi.mock('@seanhogg/builderforce-webcontainers', () => ({
  previewOriginTemplate: (template: string) => () => template,
  startPreviewRuntime: async () => ({
    url: 'https://preview.builderforce.ai/__bfwc/abc/',
    fs: {
      list: () => [...files.keys()],
      rm: (p: string) => files.delete(p),
      writeFile: vi.fn((p: string, c: string) => files.set(p, c)),
    },
    writeTree: (flat: Record<string, string>) => { for (const [p, c] of Object.entries(flat)) files.set(`/${p}`, c); },
    profile: () => ({ supported: true }),
    onError: () => () => undefined,
    onPreviewConsole: () => () => undefined,
    onCspViolation: () => () => undefined,
    listProcesses: () => [],
  }),
}));

const { useInstantPreview } = await import('./useInstantPreview');
const { bootSharedPreviewRuntime } = await import('@/lib/browserRuntime/previewRuntime');

describe('useInstantPreview and the runtime lease', () => {
  it('stops writing once a browser run takes the runtime', async () => {
    const { result } = renderHook(() => useInstantPreview());
    await act(async () => {
      expect(await result.current.start({ 'index.html': '<p/>' })).toMatchObject({ kind: 'ready' });
    });
    expect(result.current.write('index.html', '<p>1</p>')).toBe(true);
    await act(async () => { await bootSharedPreviewRuntime({ id: 'run-target' }); });
    expect(result.current.write('index.html', '<p>2</p>')).toBe(false);
    expect(files.get('index.html')).toBe('<p>1</p>');
  });

  it('regression: says once that the preview it shows was taken down, and nothing when it shows none', async () => {
    const taken = vi.fn();
    const { result } = renderHook(() => useInstantPreview('workspace', taken));
    await act(async () => { await result.current.start({ 'index.html': '<p/>' }); });
    await act(async () => { await bootSharedPreviewRuntime({ id: 'run-target' }, 'workspace'); });
    expect(taken).toHaveBeenCalledOnce();
    await act(async () => { await bootSharedPreviewRuntime(undefined, 'workspace'); });
    await act(async () => { await bootSharedPreviewRuntime({ id: 'run-target' }, 'workspace'); });
    expect(taken).toHaveBeenCalledOnce();
  });
});
