/** Why the server cannot be asked about the open session: "being saved" was said also of one the workspace had refused. */
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ planLimited: false, mayPush: true }));
vi.mock('@/components/canvas/useBoardSyncOutcome', () => ({ useBoardSyncOutcome: (_id: string, enabled: boolean) => ({ planLimited: enabled && h.planLimited }) }));
vi.mock('@/lib/localFirst/syncPushRole', () => ({ mayPushBoards: () => h.mayPush }));

import { isSessionHeld } from '@/lib/activeCanvasSyncStatus';
import type { ServerHold } from '@/lib/canvas/awaitingServer';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useAwaitingServer, useLoadOnceHeld } from './useAwaitingServer';

const open = (sessionId: string, persistence: 'local' | 'server', serverHold: ServerHold) => renderHook((hold: ServerHold) => useAwaitingServer(hold), {
  initialProps: serverHold,
  wrapper: ({ children }: { children: ReactNode }) => <CanvasTestValues session={{ sessionId, persistence }}>{children}</CanvasTestValues>,
});

beforeEach(() => { h.planLimited = false; h.mayPush = true; });

describe('why the server cannot be asked', () => {
  it('a session it holds, and a draft, have no reason; what waits is told when it is held', () => {
    expect(open('draft', 'local', 'saving').result.current).toBeNull();
    expect(isSessionHeld('draft')).toBe(true);
    const page = open('s1', 'server', 'saving');
    expect(page.result.current).toBe('saving');
    expect(isSessionHeld('s1')).toBe(false);
    page.rerender('held');
    expect(page.result.current).toBeNull();
    expect(isSessionHeld('s1')).toBe(true);
  });

  it('regression: a create the plan refused, or that this role may not send, is refused and not being saved', () => {
    h.planLimited = true;
    expect(open('s2', 'server', 'saving').result.current).toBe('refused');
    h.planLimited = false;
    h.mayPush = false;
    expect(open('s3', 'server', 'saving').result.current).toBe('refused');
  });

  it.each(['opening', 'unreadable', 'unreachable'] as const)('a session that is %s is that, whatever the plan allows', (hold) => {
    h.planLimited = true;
    h.mayPush = false;
    expect(open(`s-${hold}`, 'server', hold).result.current).toBe(hold);
  });
});

it('regression: a panel opened too early loads once the session is held, and only then', () => {
  const load = vi.fn();
  const page = renderHook(({ shown, awaiting }) => useLoadOnceHeld(shown, awaiting, load), { initialProps: { shown: false, awaiting: true } });
  page.rerender({ shown: true, awaiting: true });
  expect(load).not.toHaveBeenCalled();
  page.rerender({ shown: true, awaiting: false });
  page.rerender({ shown: true, awaiting: false });
  expect(load).toHaveBeenCalledTimes(1);
  // Closed while it waited, or opened when nothing was waited for (its own opening asks): nothing is owed.
  page.rerender({ shown: true, awaiting: true });
  page.rerender({ shown: false, awaiting: true });
  page.rerender({ shown: false, awaiting: false });
  page.rerender({ shown: true, awaiting: false });
  expect(load).toHaveBeenCalledTimes(1);
});
