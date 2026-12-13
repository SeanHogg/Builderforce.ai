// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolveSitePublishTarget, useSitePublish } from './useSitePublish';

const build = (id: string, extra: Record<string, unknown> = {}) => ({ id, data: { kind: 'build', title: id, localAppKey: `local-${id}`, ...extra } });
const website = (id: string) => ({ id, data: { kind: 'website', title: id } });

describe('resolveSitePublishTarget', () => {
  it('an explicit id wins over the primary app', () => {
    const nodes = [build('b1', { appPrimary: true }), website('w1')];
    expect(resolveSitePublishTarget(nodes, 'w1')).toEqual({ kind: 'website', nodeId: 'w1' });
    expect(resolveSitePublishTarget(nodes, 'b1')).toEqual({ kind: 'app', nodeId: 'b1' });
  });

  it('with no id it takes the primary app, then a website, then a build with no workspace', () => {
    expect(resolveSitePublishTarget([website('w1'), build('b2', { appPrimary: true }), build('b1')])).toEqual({ kind: 'app', nodeId: 'b2' });
    expect(resolveSitePublishTarget([website('w1')])).toEqual({ kind: 'website', nodeId: 'w1' });
    expect(resolveSitePublishTarget([{ id: 'b0', data: { kind: 'build' } }])).toEqual({ kind: 'app', nodeId: 'b0' });
  });

  it('is null when the board holds nothing a site could come from', () => {
    expect(resolveSitePublishTarget([{ id: 'n', data: { kind: 'sticky' } }])).toBeNull();
  });
});

describe('useSitePublish — the one publish flow', () => {
  function setup(nodes: ReturnType<typeof build | typeof website>[]) {
    const deps = { publishApp: vi.fn(), publishWebsite: vi.fn(), openReleases: vi.fn() };
    const { result } = renderHook(() => useSitePublish({ nodes, ...deps }));
    return { publish: result.current, ...deps };
  }

  it('an app opens its own Publish panel', () => {
    const { publish, publishApp, publishWebsite, openReleases } = setup([build('b1')]);
    publish('b1');
    expect(publishApp).toHaveBeenCalledWith('b1');
    expect(publishWebsite).not.toHaveBeenCalled();
    expect(openReleases).not.toHaveBeenCalled();
  });

  it('a website publishes through the website flow', () => {
    const { publish, publishApp, publishWebsite } = setup([website('w1')]);
    publish();
    expect(publishWebsite).toHaveBeenCalledWith('w1');
    expect(publishApp).not.toHaveBeenCalled();
  });

  it('regression: it is the ONLY dispatcher — a Brain or inspector publish of a website reaches publishWebsite through it, and its identity is stable across board changes', () => {
    const deps = { publishApp: vi.fn(), publishWebsite: vi.fn(), openReleases: vi.fn() };
    const { result, rerender } = renderHook(({ nodes }) => useSitePublish({ nodes, ...deps }), { initialProps: { nodes: [website('w1')] } });
    const first = result.current;
    rerender({ nodes: [website('w1'), build('b1')] });
    expect(result.current).toBe(first);
    first('w1');
    expect(deps.publishWebsite).toHaveBeenCalledWith('w1');
    first('b1');
    expect(deps.publishApp).toHaveBeenCalledWith('b1');
  });

  it('a board with nothing to publish falls back to the release lifecycle', () => {
    const { publish, openReleases } = setup([]);
    publish();
    expect(openReleases).toHaveBeenCalledTimes(1);
  });
});
