// @vitest-environment jsdom
/** What leaves this page while nobody is signed in: the World's own readers, through the real token bridge, API client and gate. */
import { useEffect } from 'react';
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest';
import { policyForInferenceMode } from '@builderforce/local-first';
import { initialWorld } from '@builderforce/agent-world';
import messages from '@/i18n/messages/en.json';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

const API = 'https://api.builderforce.ai';
/** Every request that reached the network. */
const sent: { path: string; credential: string | null }[] = [];
vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, request?: RequestInit) => {
  sent.push({ path: new URL(input instanceof Request ? input.url : String(input)).pathname, credential: new Headers(request?.headers).get('Authorization') });
  return new Response(JSON.stringify({ members: [{ kind: 'agent', id: 'w-1', name: 'Ada' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}));
const sockets: string[] = [];
vi.stubGlobal('WebSocket', class { constructor(url: string) { sockets.push(url); } });

import { useSessionAgentWorld } from '@/components/creation-canvas/agents/useSessionAgentWorld';
import { useAreaLeads } from '@/lib/sessionAgents/useAreaLeads';
import { useTeamRoster, type TeamRosterReading } from '@/lib/team/useTeamRoster';
import { useViewerSession } from '@/lib/viewerSession';
import type { InitData } from '../bridge/vscodeBridge';
import { CanvasIntlProvider } from '../canvas/CanvasIntlProvider';
import { useTokenBridge } from '../canvas/useTokenBridge';
import { installWebviewPlatformPolicy, webviewPlatformRequestAccount } from './platformPolicy';

installWebviewPlatformPolicy();

const TOKEN = `h.${btoa(JSON.stringify({ tid: 7, sub: 'me', role: 'owner' }))}.s`;
const ROSTER = '/api/roster/team';
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 20); }); });

/** The host's frame, as it is posted on every change of the account. */
async function host(signedIn: boolean, mode: 'hybrid' | 'local-only' = signedIn ? 'hybrid' : 'local-only'): Promise<void> {
  const frame = {
    type: 'init', baseUrl: API, signedIn, token: signedIn ? TOKEN : null, labels: {},
    platformPolicy: policyForInferenceMode(mode), inferenceMode: mode,
  } as unknown as InitData & { type: string };
  act(() => { window.dispatchEvent(new MessageEvent('message', { data: frame })); });
  await settle();
}

let team: TeamRosterReading;
/** What the World reads for itself wherever it stands: who is on the team, their areas and who leads each. */
function WorldReaders() {
  useSessionAgentWorld(WORLD);
  useAreaLeads(useViewerSession());
  team = useTeamRoster();
  return null;
}
const WORLD = initialWorld();
function Screen() {
  useTokenBridge();
  return <CanvasIntlProvider locale="en" messages={messages}><WorldReaders /></CanvasIntlProvider>;
}
const open = async () => { const shown = render(<Screen />); await settle(); return shown; };
const refused = () => webviewPlatformRequestAccount().recent.filter(({ outcome }) => outcome === 'blocked').map(({ url }) => url);

beforeEach(async () => { await host(false); sent.length = 0; sockets.length = 0; });
afterEach(() => { cleanup(); });
afterAll(() => vi.unstubAllGlobals());

it('regression: signed out, an open World sends nothing, and shows an empty team rather than one that could not be read', async () => {
  const before = refused().length;
  await open();
  expect(sent).toEqual([]);
  // It was asked for, and answered here.
  expect(refused().slice(before)).toContain(`${API}${ROSTER}`);
  expect(team).toEqual({ members: [], loading: false, failed: false });
});

it('regression: signing in with the World open starts its reads, and signing out ends them', async () => {
  await open();
  await host(true);
  expect(sent).toContainEqual({ path: ROSTER, credential: `Bearer ${TOKEN}` });
  expect(team.members.map(({ name }) => name)).toEqual(['Ada']);
  sent.length = 0;
  await host(false);
  expect(sent).toEqual([]);
  expect(team).toEqual({ members: [], loading: false, failed: false });
});

it('signed in, an opened World reads its team', async () => {
  await host(true);
  await open();
  expect(sent).toContainEqual({ path: ROSTER, credential: `Bearer ${TOKEN}` });
});

it('regression: an account\'s request is answered "signed out" in every mode, and its socket is not opened', async () => {
  for (const mode of ['local-only', 'hybrid'] as const) {
    await host(false, mode);
    const answer = await fetch(`${API}/api/projects`);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toMatchObject({ code: 'signed_out' });
    expect(() => new WebSocket('wss://api.builderforce.ai/api/workspace/events/ws')).toThrow();
  }
  expect(sent).toEqual([]);
  expect(sockets).toEqual([]);
});

it('signed out, signing in, an open page and a request with its own credential still go', async () => {
  function Act() {
    useEffect(() => {
      void fetch(`${API}/api/auth/login`, { method: 'POST' });
      void fetch(`${API}/marketplace/skills`);
      void fetch(new Request(`${API}/api/exports/pdf`, { headers: { Authorization: 'Bearer guest' } }));
    }, []);
    return null;
  }
  render(<Act />);
  await settle();
  expect(sent.map(({ path }) => path)).toEqual(['/api/auth/login', '/marketplace/skills', '/api/exports/pdf']);
});
