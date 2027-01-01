// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const confirm = vi.hoisted(() => vi.fn(async (_options: unknown) => true));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => confirm }));

const { useLeaveBoardGuard } = await import('./useLeaveBoardGuard');
const mayStop = (stops: boolean) => renderHook(() => useLeaveBoardGuard()).result.current(stops);

beforeEach(() => { confirm.mockReset().mockResolvedValue(true); });

describe('useLeaveBoardGuard', () => {
  it('regression: asks nothing when nothing would stop', async () => {
    expect(await mayStop(false)).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it('regression: says that work in progress would stop, and answers what the person chose', async () => {
    expect(await mayStop(true)).toBe(true);
    expect(confirm).toHaveBeenCalledWith({
      title: 'sessions.stopWork.title', message: 'sessions.stopWork.message', confirmLabel: 'sessions.stopWork.confirm',
    });
    confirm.mockResolvedValue(false);
    expect(await mayStop(true)).toBe(false);
  });
});
