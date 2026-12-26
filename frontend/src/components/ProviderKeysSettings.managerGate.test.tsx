/**
 * Changing the workspace's model connections requires the Manager role on the server. The page
 * reads the ONE web gate (`useManagerGate`): below Manager every write is DISABLED and the role is
 * stated in words, while reading, opening a drawer and Test stay available.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '@/lib/builderforceApi';
import type { ProviderDiagnostic } from '@/lib/builderforceApi';
import { ApiRequestError } from '@/lib/apiClient';

const perm = vi.hoisted(() => ({ role: 'developer' as string | undefined }));

vi.mock('@/lib/rbac', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/rbac')>();
  return {
    ...real,
    usePermission: (cap: keyof typeof real.CAPABILITIES) => ({
      allowed: real.hasMinRole(perm.role, real.CAPABILITIES[cap]), role: perm.role, required: real.CAPABILITIES[cap],
    }),
  };
});
vi.mock('@/lib/useProviderModels', () => ({
  useProviderModels: () => ({
    view: { supported: true, accountChecked: false, maxSelected: 5, models: [{ id: 'model-a' }, { id: 'model-b' }] },
    draft: ['model-a'], setDraft: vi.fn(), error: null, saving: false, save: vi.fn(), dirty: true,
  }),
}));

import { ProviderKeysSettings } from './ProviderKeysSettings';

const HINT = 'common.requiresManagerRole';
const ANTHROPIC = 'Anthropic (Claude)';
const registration = { id: 1, label: 'Kimi route', models: ['moonshotai/kimi-k3'], hasKey: true, priority: 1 };

const card = (name: string) => screen.findByLabelText(name);
const cardAction = (key: 'connect' | 'disconnect', name: string) => screen.findByLabelText(`common.connectToggle.${key}Aria ${name}`);
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api.providerKeysApi, 'list').mockResolvedValue({
    providers: ['anthropic'], details: [{ provider: 'anthropic', authType: 'api_key', priority: 0 }],
  } as Awaited<ReturnType<typeof api.providerKeysApi.list>>);
  vi.spyOn(api.providerKeysApi, 'status').mockResolvedValue({
    provider: 'anthropic', configured: true, usable: true, status: 'ready',
    usage: { periodDays: 30, requests: 0, tokens: 0, lastUsedAt: null },
  } as ProviderDiagnostic);
  vi.spyOn(api.openRouterConnectionsApi, 'list').mockResolvedValue({ connections: [registration], usageWindowDays: 30 });
  vi.spyOn(api.openRouterConnectionsApi, 'catalog').mockResolvedValue({ data: [] });
  vi.spyOn(api.openRouterConnectionsApi, 'precedence').mockResolvedValue({
    entries: [
      { ref: 'anthropic', kind: 'provider', provider: 'anthropic', priority: 0 },
      { ref: 'openrouter:1', kind: 'connection', connection: registration, priority: 1 },
    ],
  } as Awaited<ReturnType<typeof api.openRouterConnectionsApi.precedence>>);
});
afterEach(() => { vi.restoreAllMocks(); });

describe('model connections below the Manager role', () => {
  beforeEach(() => { perm.role = 'developer'; });

  it('regression: the grid states the role and disables Disconnect, but Connect still opens the drawer', async () => {
    render(<ProviderKeysSettings />);
    const disconnect = await cardAction('disconnect', ANTHROPIC);
    expect(disconnect).toBeDisabled();
    expect(disconnect).toHaveAttribute('title', HINT);
    expect(await cardAction('disconnect', 'OpenRouter')).toBeDisabled();
    expect(await cardAction('connect', 'OpenAI')).toBeEnabled();
    expect(screen.getByRole('note')).toHaveTextContent(HINT);
  });

  it('regression: a provider drawer disables its writes and keeps Test', async () => {
    render(<ProviderKeysSettings />);
    fireEvent.click(await card(ANTHROPIC));
    expect(await screen.findByRole('button', { name: 'providerKeys.diagnostic.test' })).toBeEnabled();
    expect(button('providerKeys.remove')).toBeDisabled();
    expect(button('providerKeys.replace')).toBeDisabled();
    expect(button('providerKeys.models.save')).toBeDisabled();
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled();
  });

  it('regression: an OpenRouter registration can be tested but not added, edited or removed', async () => {
    render(<ProviderKeysSettings />);
    fireEvent.click(await card('OpenRouter'));
    expect(await screen.findByRole('button', { name: 'providerKeys.diagnostic.test' })).toBeEnabled();
    for (const name of ['providerKeys.openRouter.add', 'providerKeys.openRouter.edit', 'providerKeys.remove']) {
      expect(button(name)).toBeDisabled();
    }
  });

  it('regression: Save in an open OpenRouter drawer looks disabled once the role is lost', async () => {
    perm.role = 'manager';
    const view = render(<ProviderKeysSettings />);
    fireEvent.click(await card('OpenRouter'));
    fireEvent.click(await screen.findByRole('button', { name: 'providerKeys.openRouter.edit' }));
    expect(button('providerKeys.save')).toHaveStyle({ opacity: '1' });
    perm.role = 'developer';
    view.rerender(<ProviderKeysSettings />);
    expect(button('providerKeys.save')).toBeDisabled();
    expect(button('providerKeys.save')).toHaveStyle({ opacity: '0.5' });
  });

  it('regression: the precedence order is shown but cannot be changed', async () => {
    const setPriority = vi.spyOn(api.providerKeysApi, 'setPriority');
    render(<ProviderKeysSettings priorityOpen />);
    const moves = await screen.findAllByRole('button', { name: /precedence\.move(Up|Down)/ });
    expect(moves.length).toBe(4);
    for (const move of moves) expect(move).toBeDisabled();
    expect(document.querySelector('li[draggable="true"]')).toBeNull();
    expect(setPriority).not.toHaveBeenCalled();
  });
});

describe('testing a connection below the Developer role', () => {
  const DEVELOPER = 'common.requiresDeveloperRole';
  beforeEach(() => { perm.role = 'viewer'; });

  it.each([ANTHROPIC, 'OpenRouter'])('regression: %s shows Test disabled and says which role it needs', async (name) => {
    render(<ProviderKeysSettings />);
    fireEvent.click(await card(name));
    const test = await screen.findByRole('button', { name: 'providerKeys.diagnostic.test' });
    expect(test).toBeDisabled();
    expect(test).toHaveAttribute('title', DEVELOPER);
    expect(screen.getByText(new RegExp(DEVELOPER))).toBeVisible();
  });

  it('regression: Clear is shown disabled in the model picker, and a disabled Remove looks disabled', async () => {
    render(<ProviderKeysSettings />);
    fireEvent.click(await card(ANTHROPIC));
    const clear = await screen.findByRole('button', { name: 'providerKeys.models.clear' });
    expect(clear).toBeDisabled();
    expect(clear).toHaveAttribute('title', HINT);
    expect(button('providerKeys.remove')).toHaveStyle({ opacity: '0.5' });
  });
});

describe('a test the server paused', () => {
  it('regression: reads as a pause, not as a failed connection', async () => {
    perm.role = 'developer';
    vi.spyOn(api.providerKeysApi, 'test').mockRejectedValue(new ApiRequestError('server words', 429, 'connection_test_cooldown'));
    render(<ProviderKeysSettings />);
    fireEvent.click(await card(ANTHROPIC));
    fireEvent.click(await screen.findByRole('button', { name: 'providerKeys.diagnostic.test' }));
    const verdicts = await screen.findAllByText('providerKeys.diagnostic.cooldown');
    expect(verdicts.some((line) => line.getAttribute('role') === 'status')).toBe(true);
    expect(screen.queryByText('server words')).toBeNull();
  });
});

describe('model connections for a manager', () => {
  it('every write is available and no role is stated', async () => {
    perm.role = 'manager';
    render(<ProviderKeysSettings priorityOpen />);
    expect(await cardAction('disconnect', ANTHROPIC)).toBeEnabled();
    expect(screen.queryByRole('note')).toBeNull();
    await screen.findAllByRole('button', { name: /precedence\.move(Up|Down)/ });
    expect(document.querySelectorAll('li[draggable="true"]').length).toBe(2);
  });
});
