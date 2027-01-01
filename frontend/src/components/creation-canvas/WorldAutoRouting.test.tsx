import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WorldAutoRouting } from './WorldAutoRouting';

vi.mock('next-intl', () => ({ useTranslations: () => (id: string) => id }));
vi.mock('@/lib/storage', () => {
  const store = new Map<string, string>();
  return {
    readLocal: (key: string) => store.get(key) ?? null,
    writeLocal: (key: string, value: string) => Boolean(store.set(key, value)),
  };
});
vi.mock('@/lib/auth', () => ({
  getStoredTenantToken: () => 'x.' + btoa(JSON.stringify({ tid: 'tenant', sub: 'user' })) + '.x',
}));
vi.mock('@/lib/localFirst/webInferenceMode', () => ({
  readStoredInferenceMode: () => 'hybrid', subscribeWebInferenceMode: () => () => {},
}));
vi.mock('@/lib/localFirst/webRequestGate', () => ({
  webInferencePolicyFor: () => ({ snapshot: { gatewayInference: true } }),
}));

afterEach(cleanup);

it('regression: project Auto explains sharing before consent and allows revocation during a run', () => {
  const view = (running: boolean, auto = true) =>
    <WorldAutoRouting signedIn auto={auto} projectId={74} running={running} />;
  const { rerender } = render(view(false));
  fireEvent.click(screen.getByText('worldHybrid'));
  expect(screen.getByText('worldFreeDisclosure')).toBeTruthy();
  fireEvent.click(screen.getByText('worldFreeAllow'));
  expect(screen.getByText('worldFree')).toBeTruthy();
  rerender(view(true));
  fireEvent.click(screen.getByRole('button', { name: 'worldDevice' }));
  expect((screen.getByText('worldFreeAllow') as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByText('worldFree')).toBeNull();
  rerender(view(false, false));
  expect(screen.queryByText('worldFreeAllow')).toBeNull();
});
