// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InitData } from '../bridge/vscodeBridge';
import type { ConnectionCard } from '../../../src/panels/connectionsProtocol';
import { act, cleanup, fireEvent, render, screen } from './reactHarness.test-util';
import { ConnectionsPlace } from './ConnectionsPlace';

const bridge = vi.hoisted(() => ({ replies: {} as Record<string, unknown>, token: null as string | null, tokenChanged: () => {}, request: vi.fn(), post: vi.fn() }));
vi.mock('../bridge/vscodeBridge', () => ({
  post: bridge.post, request: bridge.request, getToken: () => bridge.token, refreshToken: vi.fn(),
  onTokenChange: (run: () => void) => { bridge.tokenChanged = run; return () => {}; },
}));
vi.mock('../bridge/bridgeTransport', () => ({ onHostMessage: () => () => {} }));
const client = vi.hoisted(() => ({ start: vi.fn(), completePaste: vi.fn(), awaitDevice: vi.fn() }));
const openUrl = vi.hoisted(() => vi.fn());
const connections = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../auth/providerConnections', () => ({ editorConnections: () => connections.value }));

const card = (over: Partial<ConnectionCard>): ConnectionCard => ({ id: 'xai', label: 'xAI (Grok)', keyPlaceholder: 'xai-…', plan: 'paste', keyTargets: ['device', 'workspace'], deviceKey: false, hasKeyPage: true, ...over });
const initOf = (signedIn: boolean) => ({ signedIn, baseUrl: 'https://gw', tenantId: 1, labels: {} }) as unknown as InitData;
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
const page = (signedIn: boolean) => <ConnectionsPlace init={initOf(signedIn)} place={{ kind: 'connections' }} />;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const keyField = () => document.querySelector<HTMLInputElement>('input[type="password"]')!;
const type = (field: HTMLInputElement, text: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});

beforeEach(() => {
  vi.clearAllMocks();
  // A new client each time: the sign-in flow is kept per client, so one case never sees the last one's.
  connections.value = { client: { ...client }, openUrl };
  bridge.token = null;
  bridge.replies = { 'connections.device': { cards: [card({})] }, 'connections.workspace': { connections: [], canManage: true, canTest: true } };
  bridge.request.mockImplementation(async (name: string) => {
    const reply = bridge.replies[name];
    if (reply instanceof Error) throw reply;
    return reply;
  });
  client.start.mockResolvedValue({ grant: 'paste', authorizeUrl: 'https://accounts.x.ai/go', state: 's' });
});
afterEach(cleanup);

describe('signed out', () => {
  it('regression: an API key is entered on the page, and a refusal keeps what was typed and says why', async () => {
    render(page(false));
    await settle();
    fireEvent.click(button('Use an API key: xAI (Grok)'));
    type(keyField(), 'xai-typo');
    bridge.replies['connections.saveKey'] = { saved: false, reason: 'xAI (Grok) does not accept this key.', canSaveAnyway: false };
    fireEvent.click(button('Save'));
    await settle();
    expect(bridge.request).toHaveBeenCalledWith('connections.saveKey', { provider: 'xai', target: 'device', key: 'xai-typo', anyway: false });
    expect(document.querySelector('[role="alert"]')!.textContent).toBe('xAI (Grok) does not accept this key. The key was not saved.');
    expect(keyField().value).toBe('xai-typo');
    expect([...document.querySelectorAll('button')].some(one => one.textContent === 'Save anyway')).toBe(false);

    bridge.replies['connections.saveKey'] = { saved: true };
    bridge.replies['connections.device'] = { cards: [card({ deviceKey: true })] };
    type(keyField(), 'xai-right');
    fireEvent.click(button('Save'));
    await settle();
    expect(keyField()).toBeNull();
    expect(document.body.textContent).toContain('API key on this computer');
    expect(bridge.request).not.toHaveBeenCalledWith('connections.workspace');
  });

  it('a provider that could not answer leaves the choice to save the key anyway', async () => {
    render(page(false));
    await settle();
    fireEvent.click(button('Use an API key: xAI (Grok)'));
    type(keyField(), 'xai-1');
    bridge.replies['connections.saveKey'] = { saved: false, reason: 'No answer.', canSaveAnyway: true };
    fireEvent.click(button('Save'));
    await settle();
    fireEvent.click(button('Save anyway'));
    await settle();
    expect(bridge.request).toHaveBeenLastCalledWith('connections.saveKey', { provider: 'xai', target: 'device', key: 'xai-1', anyway: true });
  });

  it('regression: "Use my plan" signs in first and then goes on by itself, without a second click', async () => {
    const host = document.body.appendChild(document.createElement('div'));
    const { createRoot } = await import('react-dom/client');
    const root = createRoot(host);
    act(() => root.render(page(false)));
    await settle();
    fireEvent.click(button('Use my plan: xAI (Grok)'));
    expect(bridge.post).toHaveBeenCalledWith('signin');
    expect(document.body.textContent).toContain('Sign in, and the xAI (Grok) sign-in opens next.');
    expect(openUrl).not.toHaveBeenCalled();
    bridge.token = 'jwt';
    act(() => root.render(page(true)));
    await act(async () => { bridge.tokenChanged(); });
    await settle();
    expect(openUrl).toHaveBeenCalledWith('https://accounts.x.ai/go');
    expect(document.body.textContent).toContain('paste the code it shows');
    act(() => root.unmount());
    host.remove();
  });

  it('the maker\'s own agent is offered: to get it, or to sign in when it is installed', async () => {
    bridge.replies['connections.device'] = { cards: [card({ agent: { id: 'grok', label: 'Grok', available: false } }), card({ id: 'kimi', label: 'Kimi', agent: { id: 'kimi', label: 'Kimi Code', available: true } })] };
    render(page(false));
    await settle();
    fireEvent.click(button('Get Grok'));
    await settle();
    expect(bridge.request).toHaveBeenLastCalledWith('connections.openAgentPage', { agent: 'grok' });
    fireEvent.click(button('Sign in to Kimi Code'));
    await settle();
    expect(bridge.request).toHaveBeenLastCalledWith('connections.signInAgent', { agent: 'kimi' });
  });
});

describe('signed in', () => {
  beforeEach(() => { bridge.token = 'jwt'; });

  it('shows what the workspace holds, and that a connection it holds needs attention', async () => {
    bridge.replies['connections.workspace'] = { connections: [{ provider: 'xai', via: 'plan', working: false }], canManage: true, canTest: true };
    render(page(true));
    await settle();
    expect(document.querySelector('.bf-cx__state')!.textContent).toBe('Needs attention');
    bridge.replies['connections.test'] = { ok: false, message: 'Sign in again.' };
    fireEvent.click(button('Test: xAI (Grok), Your plan'));
    await settle();
    expect(document.querySelector('.bf-cx__note')!.textContent).toBe('Sign in again.');
    expect(button('Reconnect: xAI (Grok)').disabled).toBe(false);
  });

  it('regression: below Manager, a plan and the workspace\'s keys are closed and say why; a key on this computer is not', async () => {
    bridge.replies['connections.workspace'] = { connections: [{ provider: 'xai', via: 'key', working: true }], canManage: false, canTest: true };
    render(page(true));
    await settle();
    expect(button('Use my plan: xAI (Grok)').disabled).toBe(true);
    expect(button('Remove: xAI (Grok), API key in the workspace').disabled).toBe(true);
    expect(document.body.textContent).toContain('requires the workspace\'s Manager role');
    fireEvent.click(button('Use an API key: xAI (Grok)'));
    type(keyField(), 'xai-1');
    expect(button('Save').disabled).toBe(false);
    act(() => { document.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]!.click(); });
    expect(button('Save').disabled).toBe(true);
  });

  it('regression: a workspace that cannot be read never hides the keys on this computer', async () => {
    bridge.replies['connections.device'] = { cards: [card({ deviceKey: true })] };
    bridge.replies['connections.workspace'] = new Error('offline');
    render(page(true));
    await settle();
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('offline');
    expect(document.body.textContent).toContain('API key on this computer');
    fireEvent.click(button('Try again'));
    await settle();
    expect(bridge.request.mock.calls.filter(([name]) => name === 'connections.workspace')).toHaveLength(2);
  });
});
