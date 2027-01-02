// @vitest-environment jsdom
/** `/assign` in the editor's chat: the web's command, in the session the window is in. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ComposerCommandsProvider, createComposerDraftStore, type BrainMessage, type ComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import messages from '@/i18n/messages/en.json';
import type { InitData } from '../bridge/vscodeBridge';
import { act, cleanup, render } from '../visualization/reactHarness.test-util';

const bridge = vi.hoisted(() => ({
  post: vi.fn(), request: vi.fn(), token: null as string | null, frames: new Map<string, Set<(frame: object) => void>>(),
}));
vi.mock('../bridge/vscodeBridge', () => ({
  post: bridge.post, request: bridge.request, getToken: () => bridge.token, refreshToken: vi.fn(), onTokenChange: () => () => undefined, onIntent: () => () => undefined,
  onHostMessage: (type: string, listener: (frame: object) => void) => {
    const heard = bridge.frames.get(type) ?? new Set();
    bridge.frames.set(type, heard.add(listener));
    return () => { heard.delete(listener); };
  },
}));
const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: api }));
const team = vi.hoisted(() => ({ read: vi.fn(), loading: false }));
vi.mock('@/lib/team/useTeamRoster', () => ({
  useTeamRoster: (read: boolean) => { team.read(read); return { members: read && !team.loading ? [{ kind: 'agent', id: 'seat:growth', name: 'CMO', role: null, seat: 'CMO' }] : [], loading: read && team.loading, failed: false }; },
}));

import { useComposerActions } from '../chat/useComposerActions';
import { CanvasIntlProvider } from './CanvasIntlProvider';
import { useChatSessionAgents } from './useChatSessionAgents';
import { usePageCommands } from './usePageCommands';

const PORT = { useCommands: usePageCommands, useSessionAgents: useChatSessionAgents };
const OPEN = { id: 'open', title: 'Launch plan', durable: true };
let count = 0;

interface Shown { box: ComposerDraftStore; submit: () => void; rows: { role: string; content: string }[]; sent: ReturnType<typeof vi.fn>; now: () => ReturnType<typeof useComposerActions> }

async function chat(init: Partial<InitData> = {}): Promise<Shown> {
  const rows: Shown['rows'] = [], sent = vi.fn(), box = createComposerDraftStore();
  const persistence = { sendMessages: vi.fn(async (_chat: number, added: Shown['rows']) => { rows.push(...added); return []; }) };
  const whole = { signedIn: true, tenantId: 7, labels: {}, composerCommands: { help: { entries: [] } }, ...init } as unknown as InitData;
  const none: BrainMessage[] = [], nothing = () => undefined, ensure = async () => 4, link = async () => undefined, t = (_key: string, text: string) => text;
  let now!: ReturnType<typeof useComposerActions>;
  function Chat() {
    now = useComposerActions({
      init: whole, pageCommands: PORT, draftStore: box, persistence: persistence as never, t, openChat: nothing, reloadChats: nothing, inviteAgent: link, linkTicket: link,
      submit: sent, queueAfter: nothing, replayMessage: nothing, seed: box.set, ensureChatId: ensure, reloadMessages: nothing, messages: none, activeChatId: 4,
    });
    return null;
  }
  render(<CanvasIntlProvider locale="en" messages={messages as never}><ComposerCommandsProvider><Chat /></ComposerCommandsProvider></CanvasIntlProvider>);
  await settle();
  return { box, rows, sent, submit: () => now.commands.submit(), now: () => now };
}
/** Each answer starts the next read: the session, then who has a job in it, then the command. */
const settle = async () => { for (let round = 0; round < 4; round += 1) await act(async () => { await new Promise((done) => setTimeout(done, 0)); }); };
const say = async (shown: Shown, line: string) => { act(() => shown.box.set(line)); act(() => shown.submit()); await settle(); };

beforeEach(() => {
  vi.clearAllMocks();
  bridge.frames.clear();
  bridge.token = `h.${btoa(JSON.stringify({ tid: 7 }))}.s`;
  team.loading = false;
  const open = { ...OPEN, id: `open-${++count}` };
  bridge.request.mockImplementation(async (type: string) => (type === 'session.open' ? open : { handled: false }));
  api.list.mockResolvedValue([]);
  api.save.mockImplementation(async (_session: string, agent: object) => ({ id: 'a1', ...agent }));
});
afterEach(cleanup);

it.each(['/assign CMO', 'Assign CMO'])('regression: "%s" stands in the chat, then gives the agent a job in the open session, and the answer is the next row', async (line) => {
  const shown = await chat();
  await say(shown, line);
  expect(api.save).toHaveBeenCalledExactlyOnceWith(`open-${count}`, expect.objectContaining({ agentRef: 'seat:growth' }));
  expect(shown.rows.map(({ role, content }) => [role, content])).toEqual([['user', '/assign CMO'], ['assistant', 'CMO is assigned to Launch plan.']]);
  expect(shown.sent).not.toHaveBeenCalled();
  expect(bridge.request).not.toHaveBeenCalledWith('composer.input', expect.anything());
});

it('regression: the menu lists who can get a job here, and a pick is the same command', async () => {
  const shown = await chat();
  const menu = shown.now().sessionAgents!;
  expect(menu).toMatchObject({ assignTitle: 'Assign to Launch plan', others: [{ ref: 'seat:growth', name: 'CMO' }] });
  act(() => menu.onAssign('seat:growth'));
  await settle();
  expect(shown.rows[0]).toMatchObject({ role: 'user', content: '/assign CMO' });
  menu.onOpen!('seat:growth');
  expect(bridge.post).toHaveBeenCalledWith('visualization.open', { kind: 'agents' });
});

it('regression: another sentence that begins with the word is a message', async () => {
  const shown = await chat();
  await say(shown, 'Assign the result to a variable');
  expect(shown.sent).toHaveBeenCalledOnce();
  expect(shown.rows).toEqual([]);
});

it.each([
  ['signed out', { signedIn: false }, undefined, /draft on this device/],
  ['with no session open', {}, null, /No session is open/],
  ['with the workspace out of reach', {}, new Error('offline'), /cannot be reached/],
])('regression: %s the reason is the answer, nothing of the workspace is read, and other sentences stay messages', async (_state, init, answer, reason) => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  if (answer !== undefined) bridge.request.mockImplementation(async () => { if (answer instanceof Error) throw answer; return answer; });
  const shown = await chat(init);
  await say(shown, 'Assign CMO');
  expect(shown.rows[0]).toMatchObject({ role: 'user', content: '/assign CMO' });
  expect(shown.rows[1]!.content).toMatch(reason);
  expect(api.list).not.toHaveBeenCalled();
  expect(team.read).not.toHaveBeenCalledWith(true);
  await say(shown, 'Assign the result to a variable');
  expect(shown.sent).toHaveBeenCalledOnce();
  vi.restoreAllMocks();
});

it('regression: signed out the host is not asked which session is open', async () => {
  await chat({ signedIn: false });
  expect(bridge.request).not.toHaveBeenCalled();
});

it('regression: the window goes to another session: the next job is given there', async () => {
  const shown = await chat();
  const next = { ...OPEN, id: `next-${count}`, title: 'Other plan' };
  bridge.request.mockImplementation(async () => next);
  act(() => { for (const listener of bridge.frames.get('session.opened')!) listener({}); });
  await settle();
  await say(shown, '/assign CMO');
  expect(api.save).toHaveBeenCalledExactlyOnceWith(next.id, expect.anything());
  expect(shown.rows[1]!.content).toBe('CMO is assigned to Other plan.');
});
