// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { PromptOptionsFailover } from '@seanhogg/builderforce-brain-ui';

const request = vi.fn();
vi.mock('../bridge/vscodeBridge', () => ({ request: (...a: unknown[]) => request(...a) }));

import { useFailoverControl } from './useFailoverControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: PromptOptionsFailover;
let root: Root;
let host: HTMLDivElement;

function Probe() {
  latest = useFailoverControl({});
  return null;
}

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  request.mockReset();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

async function mount(initial: unknown) {
  request.mockResolvedValueOnce(initial);
  await act(async () => { root.render(<Probe />); });
  await settle();
}

describe('useFailoverControl', () => {
  it('reads the saved preference from the host', async () => {
    await mount({ autoSelectOnFailover: true, failoverModels: ['or/a'] });
    expect(latest.settings).toEqual({ autoSelectOnFailover: true, failoverModels: ['or/a'] });
  });

  it('a change sends only the changed keys and reconciles with what the host saved', async () => {
    await mount({ autoSelectOnFailover: false, failoverModels: [] });
    request.mockResolvedValueOnce({ autoSelectOnFailover: true, failoverModels: ['or/x'] });
    await act(async () => { latest.onChange({ autoSelectOnFailover: true, failoverModels: [] }); });
    await settle();
    expect(request).toHaveBeenLastCalledWith('failover.set', { autoSelectOnFailover: true });
    // The host's answer replaces the optimistic value.
    expect(latest.settings).toEqual({ autoSelectOnFailover: true, failoverModels: ['or/x'] });
    expect(latest.error).toBeNull();
  });

  it('regression: a failed save reverts the control and shows the reason', async () => {
    await mount({ autoSelectOnFailover: false, failoverModels: [] });
    request.mockRejectedValueOnce(new Error('HTTP 500'));
    await act(async () => { latest.onChange({ autoSelectOnFailover: true, failoverModels: [] }); });
    await settle();
    expect(latest.settings.autoSelectOnFailover).toBe(false);
    expect(latest.error).toContain('HTTP 500');
  });

  it('regression: a failed read shows the reason instead of a silent default', async () => {
    request.mockRejectedValueOnce(new Error('bridge down'));
    await act(async () => { root.render(<Probe />); });
    await settle();
    expect(latest.error).toContain('bridge down');
    expect(latest.settings).toEqual({ autoSelectOnFailover: false, failoverModels: [] });
  });
});
