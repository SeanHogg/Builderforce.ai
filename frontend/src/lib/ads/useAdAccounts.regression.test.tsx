// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const accounts = vi.hoisted(() => vi.fn());
vi.mock('@/lib/adsApi', () => ({ adsApi: { accounts, networks: async () => ({ networks: [] }) } }));
const message = vi.hoisted(() => () => 'failed');
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => message }));

import { startClientCacheSession } from '@/infrastructure/http/readThrough';
import { useAdAccounts } from './useAdAccounts';

it('regression: ad accounts asked for in one workspace are not shown in the next when they arrive late', async () => {
  const answers: ((id: string) => void)[] = [];
  accounts.mockImplementation(() => new Promise((resolve) => {
    answers.push((id) => resolve({ accounts: [{ id, ready: true }] }));
  }));
  renderHook(() => useAdAccounts()).unmount();
  await act(async () => startClientCacheSession());
  const { result } = renderHook(() => useAdAccounts());
  const shown = () => result.current.accounts.map(({ id }) => id);
  await act(async () => answers[0]!('A'));
  expect(shown()).toEqual([]);
  await act(async () => answers[1]!('B'));
  expect(shown()).toEqual(['B']);
});
