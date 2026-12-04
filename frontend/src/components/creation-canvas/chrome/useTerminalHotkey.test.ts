import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const send = vi.hoisted(() => vi.fn());
vi.mock('@/lib/workspace/workspaceCommands', () => ({ sendWorkspaceCommand: send }));

import { useTerminalHotkey } from './useTerminalHotkey';

const press = (init: KeyboardEventInit) => document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backquote', bubbles: true, ...init }));

beforeEach(() => send.mockClear());

describe('useTerminalHotkey', () => {
  it('toggles the terminal on the App surface', () => {
    const openApp = vi.fn();
    renderHook(() => useTerminalHotkey({ enabled: true, appId: 7, surface: 'app', openApp }));
    press({ ctrlKey: true });
    expect(send).toHaveBeenCalledWith(7, { type: 'togglePanel', panel: 'terminal' });
    expect(openApp).not.toHaveBeenCalled();
  });

  it('opens the App surface on the terminal from another view', () => {
    const openApp = vi.fn();
    renderHook(() => useTerminalHotkey({ enabled: true, appId: 7, surface: 'graph', openApp }));
    press({ metaKey: true });
    expect(openApp).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(7, { type: 'showPanel', panel: 'terminal' }, { whenReady: true });
  });

  it('does nothing without an app, without the modifier, or with Shift', () => {
    renderHook(() => useTerminalHotkey({ enabled: true, appId: null, surface: 'app', openApp: vi.fn() }));
    renderHook(() => useTerminalHotkey({ enabled: true, appId: 7, surface: 'app', openApp: vi.fn() }));
    press({});
    press({ ctrlKey: true, shiftKey: true });
    expect(send).not.toHaveBeenCalled();
  });
});
