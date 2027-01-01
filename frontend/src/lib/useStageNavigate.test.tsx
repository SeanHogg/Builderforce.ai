// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { groupsForStage, NAV_GROUPS } from './navGroups';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const { useStageNavigate } = await import('./useStageNavigate');

beforeEach(() => push.mockReset());

describe('useStageNavigate', () => {
  it("lands on the first destination of the picked stage", () => {
    const { result } = renderHook(() => useStageNavigate());
    result.current('make');
    expect(push).toHaveBeenCalledWith(groupsForStage(NAV_GROUPS, 'make')[0]!.href);
  });

  it('regression: Run lands on the Inbox, the first place the rail lists under it', () => {
    const { result } = renderHook(() => useStageNavigate());
    result.current('run');
    expect(push).toHaveBeenCalledWith('/inbox');
  });

  it('does nothing for a stage that has no destinations', () => {
    const { result } = renderHook(() => useStageNavigate());
    result.current('nonexistent' as never);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps one stable callback across renders', () => {
    const { result, rerender } = renderHook(() => useStageNavigate());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
