// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ViewSpec } from '@builderforce/knowledge-graph-view';

const bridge = vi.hoisted(() => ({
  request: vi.fn(),
  post: vi.fn(),
  handlers: new Map<string, (frame: unknown) => void>(),
}));
vi.mock('../bridge/vscodeBridge', () => ({
  request: (...args: unknown[]) => bridge.request(...args),
  post: (...args: unknown[]) => bridge.post(...args),
  onHostMessage: (type: string, cb: (frame: unknown) => void) => { bridge.handlers.set(type, cb); return () => { bridge.handlers.delete(type); }; },
}));

import { appliedFrame, useViewRequest, type ViewRequest } from './knowledgeHost';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const spec: ViewSpec = { title: 'Where login lives', view: 'map', highlight: ['src:ws::auth/login.ts'], pieces: [] };

let latest: ViewRequest;
let root: Root;
let host: HTMLDivElement;

function Probe() {
  latest = useViewRequest();
  return null;
}

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  bridge.request.mockReset();
  bridge.post.mockReset();
  bridge.handlers.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function mount(taken: unknown) {
  bridge.request.mockResolvedValueOnce(taken);
  await act(async () => { root.render(<Probe />); });
  await settle();
}

describe('appliedFrame', () => {
  it('names what the graph lacks, and the fields the view cannot show, in `missing`', () => {
    const frame = appliedFrame('view-1', 'T', { applied: ['view'], notFound: ['select:src:ws::gone.ts'], unsupported: ['pieces'], drawn: 2 });
    expect(frame).toEqual({ requestId: 'view-1', title: 'T', drawn: 2, missing: ['select:src:ws::gone.ts', 'pieces (not shown)'] });
  });

  it('carries an apply error in `error` only (not repeated in `missing`), so the ask is answered', () => {
    const frame = appliedFrame('view-2', 'T', { applied: [], notFound: [], unsupported: [], drawn: 0, error: 'boom' });
    expect(frame.error).toBe('boom');
    expect(frame.missing).toEqual([]);
  });
});

describe('useViewRequest', () => {
  it('regression: asks the host for a view requested before the webview listened (takeView) on mount', async () => {
    await mount({ spec, requestId: 'view-1' });
    expect(bridge.request).toHaveBeenCalledWith('knowledge.call', { op: 'takeView' });
    expect(latest.spec).toEqual(spec);
  });

  it('has no spec when the host holds none', async () => {
    await mount(null);
    expect(latest.spec).toBeUndefined();
  });

  it('regression: a `knowledge.view` message sets the spec and the applied report posts `knowledge.viewApplied` for THAT ask', async () => {
    await mount(null);
    await act(async () => { bridge.handlers.get('knowledge.view')!({ type: 'knowledge.view', spec, requestId: 'view-7', rootId: 'ws' }); });
    expect(latest.spec).toEqual(spec);
    act(() => latest.onApplied({ applied: ['view', 'highlight'], notFound: [], unsupported: [], drawn: 1 }));
    expect(bridge.post).toHaveBeenCalledWith('knowledge.viewApplied', { requestId: 'view-7', title: 'Where login lives', drawn: 1, missing: [] });
  });

  it('posts nothing when no view was asked for', async () => {
    await mount(null);
    act(() => latest.onApplied({ applied: [], notFound: [], unsupported: [], drawn: 0 }));
    expect(bridge.post).not.toHaveBeenCalled();
  });

  it('reports a failed takeView instead of swallowing it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bridge.request.mockRejectedValueOnce(new Error('no host'));
    await act(async () => { root.render(<Probe />); });
    await settle();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});
