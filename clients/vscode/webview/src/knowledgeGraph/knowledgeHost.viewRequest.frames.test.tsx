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

const specA: ViewSpec = { title: 'A', view: 'map', pieces: [] };
const specB: ViewSpec = { title: 'B', view: 'list', pieces: [] };
const done = { applied: [], notFound: [], unsupported: [], drawn: 1 };

let latest: ViewRequest;
let root: Root;
let host: HTMLDivElement;
function Probe() { latest = useViewRequest(); return null; }

beforeEach(async () => {
  bridge.request.mockReset();
  bridge.post.mockReset();
  bridge.handlers.clear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  bridge.request.mockResolvedValueOnce(null);
  await act(async () => { root.render(<Probe />); });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const live = (frame: unknown) => act(async () => { bridge.handlers.get('knowledge.view')!(frame); });

describe('useViewRequest frames', () => {
  it('regression: exposes the root the ask named, so the view applies the spec only to that root', async () => {
    await live({ spec: specA, requestId: 'view-1', rootId: 'ws-B' });
    expect(latest.rootId).toBe('ws-B');
  });

  it('regression: a report answers the ask whose spec it applied, not the latest ask', async () => {
    await live({ spec: specA, requestId: 'view-1' });
    await live({ spec: specB, requestId: 'view-2' });
    act(() => latest.onApplied(done, specA));
    expect(bridge.post).toHaveBeenCalledWith('knowledge.viewApplied', { requestId: 'view-1', title: 'A', drawn: 1, missing: [] });
  });

  it('regression: the same ask delivered twice (takeView and the live post) is one ask', async () => {
    await live({ spec: specA, requestId: 'view-1' });
    const first = latest.spec;
    await live({ spec: { ...specA }, requestId: 'view-1' });
    expect(latest.spec).toBe(first);
  });
});

describe('appliedFrame', () => {
  it('carries pending refs and the error as their own fields', () => {
    const frame = appliedFrame('view-3', 'T', { applied: [], notFound: [], unsupported: [], drawn: 0, pending: ['src:ws::a.ts'], error: 'The folder is empty' });
    expect(frame.pending).toEqual(['src:ws::a.ts']);
    expect(frame.error).toBe('The folder is empty');
  });
});
