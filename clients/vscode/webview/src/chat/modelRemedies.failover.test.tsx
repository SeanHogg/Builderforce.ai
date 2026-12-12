// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { useComposerMenuRequest } from '@seanhogg/builderforce-brain-ui';

// The bridge needs the VS Code API at import.
vi.mock('../bridge/vscodeBridge', () => ({ post: vi.fn(), request: vi.fn() }));

import { modelRemedies } from './inferenceModeOption';

/** Minimal renderHook (this package does not depend on @testing-library/react). Uses flushSync, not act: the React build vitest resolves has no act. */
function renderHook<T>(hook: () => T): { result: { current: T }; unmount: () => void } {
  const result = { current: undefined as unknown as T };
  const Probe = () => { result.current = hook(); return null; };
  const root = createRoot(document.createElement('div'));
  flushSync(() => root.render(createElement(Probe)));
  return { result, unmount: () => flushSync(() => root.unmount()) };
}

/** A store change re-renders the subscriber on a later tick; let it land. */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('modelRemedies - failover', () => {
  it('regression: VSIX failover-settings button opens the failover section', async () => {
    const onDismiss = vi.fn();
    const menu = renderHook(() => useComposerMenuRequest('vsix-failover'));
    const remedies = modelRemedies(undefined, 'vsix-failover', onDismiss);
    remedies.onPickModel!('failover');
    await settle();
    expect(menu.result.current).toMatchObject({ tab: 'agents', section: 'failover' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    remedies.onPickModel!();
    await settle();
    // A plain "Pick a model" opens the Agents tab on its coordinator (where the model list lives).
    expect(menu.result.current).toMatchObject({ tab: 'agents', section: 'coordinator' });
    menu.unmount();
  });
});
