import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { runSecurityAction, sanitizeTotp } from './securityAction';
import { useMfaForm } from './useMfaForm';

const deps = () => ({ setMessage: vi.fn(), errorText: (e: unknown) => `E:${(e as Error).message}`, onDone: vi.fn() });

describe('runSecurityAction', () => {
  it('clears the banner, runs the action, then refreshes', async () => {
    const d = deps();
    const order: string[] = [];
    d.setMessage.mockImplementation((m: string) => order.push(`msg:${m}`));
    d.onDone.mockImplementation(() => order.push('done'));
    await runSecurityAction(d, async () => { order.push('action'); });
    expect(order).toEqual(['msg:', 'action', 'done']);
  });

  it('reports the error text and does not refresh on failure', async () => {
    const d = deps();
    await runSecurityAction(d, async () => { throw new Error('boom'); });
    expect(d.setMessage).toHaveBeenLastCalledWith('E:boom');
    expect(d.onDone).not.toHaveBeenCalled();
  });
});

describe('sanitizeTotp / useMfaForm', () => {
  it('keeps digits only, capped at six', () => {
    expect(sanitizeTotp('12a3-45678')).toBe('123456');
  });

  it('routes input and credential by the active mode', () => {
    const { result } = renderHook(() => useMfaForm());
    act(() => result.current.setActiveValue('12ab34'));
    expect(result.current.code).toBe('1234');
    expect(result.current.credential()).toEqual({ code: '1234' });
    act(() => result.current.setMode('recovery'));
    act(() => result.current.setActiveValue('abcd-efgh'));
    expect(result.current.recoveryCode).toBe('abcd-efgh');
    expect(result.current.credential()).toEqual({ recoveryCode: 'abcd-efgh' });
  });
});
