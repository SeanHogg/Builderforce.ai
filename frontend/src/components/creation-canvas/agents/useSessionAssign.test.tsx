import type { ReactNode } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ComposerCommandsProvider, useComposerCommandContributions } from '@seanhogg/builderforce-brain-embedded';
import type { TeamRosterMember } from '@/lib/kernel/kernelApi';
import { assignment } from '@/lib/sessionAgents/sessionAgentTestkit';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: api }));
const roster = vi.hoisted(() => ({ members: [] as unknown[] }));
const readTeam = vi.hoisted(() => vi.fn());
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: (read?: boolean) => { readTeam(read); return roster; } }));

import { useAssignIn, useSessionAssign, type AssignBoard } from './useSessionAssign';

const member = (id: string, name: string, seat: string | null) => ({
  kind: 'agent', id, name, role: null, availability: 'available', avatarUrl: null, seat, domain: null, alwaysOn: false, locked: false,
}) as TeamRosterMember;
const run = vi.fn();
let count = 0;

function show(patch: Partial<CanvasBoardBridge> = {}) {
  const board = {
    sessionId: `assign-${++count}`, title: 'Launch plan', persistence: 'server', objects: [], agentNodes: [], edits: {}, notice: vi.fn(), ...patch,
  } as unknown as CanvasBoardBridge;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ComposerCommandsProvider><CanvasBoardBridgeProvider value={board}>{children}</CanvasBoardBridgeProvider></ComposerCommandsProvider>
  );
  return renderHook(() => ({ menu: useSessionAssign(run), commands: useComposerCommandContributions() }), { wrapper }).result;
}

beforeEach(() => {
  run.mockReset();
  api.list.mockReset().mockResolvedValue([]);
  api.save.mockReset().mockImplementation(async (_session: string, agent: object) => assignment(agent));
  Object.assign(roster, { members: [member('seat:finance', 'CFO', 'CFO'), member('seat:growth', 'CMO', 'CMO')], loading: false, failed: false });
});
afterEach(cleanup);

it('regression: the menu lists who has a job here and who can get one, and a pick runs the command the chat records', async () => {
  api.list.mockResolvedValue([assignment({ agentKind: 'builtin', agentRef: 'seat:finance', name: 'CFO' })]);
  const result = show();
  await waitFor(() => expect(result.current.menu).toBeDefined());
  expect(result.current.menu).toMatchObject({
    assignedTitle: 'In Launch plan', assignTitle: 'Assign to Launch plan',
    assigned: [{ ref: 'seat:finance', name: 'CFO', detail: 'Measure' }], others: [{ ref: 'seat:growth', name: 'CMO', detail: 'Reach' }],
  });
  result.current.menu!.onAssign('seat:growth');
  expect(run).toHaveBeenCalledExactlyOnceWith('/assign CMO');
});

it('regression: /assign saves the assignment and answers, and a second one changes nothing', async () => {
  const result = show();
  await waitFor(() => expect(result.current.commands.executors.assign).toBeDefined());
  expect(result.current.commands.agents).toEqual([{ value: 'CFO' }, { value: 'CMO' }]);
  const assign = () => act(() => result.current.commands.executors.assign!({ agent: 'CMO' }));
  expect(await assign()).toEqual({ kind: 'text', tone: 'info', lines: ['CMO is assigned to Launch plan.'] });
  expect(api.save).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^assign-/), expect.objectContaining({ agentRef: 'seat:growth' }));
  api.list.mockResolvedValue([assignment({ agentRef: 'seat:growth' })]);
  expect(await assign()).toEqual({ kind: 'text', tone: 'info', lines: ['CMO already has a job in Launch plan.'] });
  expect(api.save).toHaveBeenCalledOnce();
});

it('an assignment the API refused is answered with its reason', async () => {
  api.save.mockRejectedValue(new Error('offline'));
  const result = show();
  await waitFor(() => expect(result.current.commands.executors.assign).toBeDefined());
  expect(await act(() => result.current.commands.executors.assign!({ agent: 'CMO' }))).toEqual({ kind: 'text', tone: 'error', lines: ['CMO was not assigned: offline'] });
});

it('a draft and a viewer are told why nobody can be assigned', () => {
  const draft = show({ persistence: 'local' });
  expect(draft.current.commands.executors.assign).toBeUndefined();
  expect(draft.current.menu?.unavailableReason).toMatch(/Save it to your workspace/);
  expect(show({ edits: null }).current.commands.unavailable.assign).toBe("You can't edit this session");
});

it('regression: a name two agents share assigns nobody and is answered with the choices; the menu shows the same names', async () => {
  roster.members = [{ ...member('w-1', 'Ada', null), area: 'idea' }, { ...member('w-2', 'Ada', null), area: 'reach' }];
  const result = show();
  await waitFor(() => expect(result.current.menu).toBeDefined());
  expect(result.current.commands.agents!.filter(({ hidden }) => !hidden)).toEqual([{ value: 'Ada (Idea)' }, { value: 'Ada (Reach)' }]);
  expect(result.current.commands.agents).toEqual(expect.arrayContaining([{ value: 'Ada', hidden: true }, { value: 'Ada (2)', hidden: true }]));
  const assign = (agent: string) => act(() => result.current.commands.executors.assign!({ agent }));
  expect(await assign('Ada')).toEqual({ kind: 'text', tone: 'error', lines: ['More than one agent is called Ada. Nobody was assigned. Choose one:', '/assign Ada (Idea)', '/assign Ada (Reach)'] });
  // A numbered name from the history does not say who was meant: the same answer.
  expect(await assign('Ada (2)')).toEqual(await assign('Ada'));
  expect(api.save).not.toHaveBeenCalled();

  expect(result.current.menu!.others).toMatchObject([{ ref: 'w-1', label: 'Ada (Idea)' }, { ref: 'w-2', label: 'Ada (Reach)' }]);
  result.current.menu!.onAssign('w-2');
  expect(run).toHaveBeenCalledExactlyOnceWith('/assign Ada (Reach)');
  expect(await assign('Ada (Reach)')).toMatchObject({ lines: ['Ada (Reach) is assigned to Launch plan.'] });
  expect(api.save).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ agentRef: 'w-2' }));
});

it.each([
  ['loading', { loading: true }, /still loading/, ['assign']],
  ['not loaded', { failed: true }, /could not be loaded/, undefined],
])('regression: while the team is %s, /assign says so and names nobody, and a line waits only while it loads', async (_state, reading, said, settling) => {
  Object.assign(roster, { members: [], ...reading });
  const result = show();
  await waitFor(() => expect(result.current.commands.unavailable.assign).toMatch(said));
  expect(result.current.commands.agents).toEqual([]);
  expect(result.current.commands.settling).toEqual(settling);
  expect(result.current.commands.executors.assign).toBeUndefined();
});

it('regression: a change to the board that this does not read leaves the menu and the command as they are', async () => {
  let board = { sessionId: `assign-${++count}`, title: 'Launch plan', persistence: 'server', objects: [], agentNodes: [], edits: {}, notice: vi.fn() } as unknown as CanvasBoardBridge;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ComposerCommandsProvider><CanvasBoardBridgeProvider value={board}>{children}</CanvasBoardBridgeProvider></ComposerCommandsProvider>
  );
  const { result, rerender } = renderHook(() => useSessionAssign(run), { wrapper });
  await waitFor(() => expect(result.current).toBeDefined());
  const before = result.current;
  board = { ...board, notice: vi.fn() };
  rerender();
  expect(result.current).toBe(before);
});

const beside = (patch: Partial<AssignBoard>): AssignBoard => ({
  sessionId: `beside-${++count}`, title: 'Launch plan', persistence: 'server', agentNodes: [], edits: {}, knownNames: ['CMO'], ...patch,
});
const showBeside = (board: AssignBoard) => renderHook(() => ({ menu: useAssignIn(board, run), commands: useComposerCommandContributions() }), { wrapper: ComposerCommandsProvider }).result;

it('regression: a chat beside the board gives the job in the session it names', async () => {
  const board = beside({}), result = showBeside(board);
  await waitFor(() => expect(result.current.commands.executors.assign).toBeDefined());
  await act(() => result.current.commands.executors.assign!({ agent: 'CMO' }));
  expect(api.save).toHaveBeenCalledExactlyOnceWith(board.sessionId, expect.objectContaining({ agentRef: 'seat:growth' }));
});

it('regression: where the session is not within reach nothing is read, and only the names that are known anyway are names', () => {
  readTeam.mockClear();
  const away = showBeside(beside({ unavailable: { reason: 'not now' } })).current;
  expect(away.commands).toMatchObject({ unavailable: { assign: 'not now' }, agents: [{ value: 'CMO' }] });
  expect(away.commands.settling).toBeUndefined();
  expect(away.menu).toBeUndefined();
  const asking = showBeside(beside({ unavailable: { reason: 'a moment', settling: true } })).current;
  expect(asking.commands).toMatchObject({ settling: ['assign'], agents: [] });
  expect(readTeam).not.toHaveBeenCalledWith(true);
  expect(api.list).not.toHaveBeenCalled();
});

it('regression: a team that could not be read leaves the names that are known anyway', () => {
  Object.assign(roster, { members: [], failed: true });
  expect(showBeside(beside({})).current.commands.agents).toEqual([{ value: 'CMO' }]);
});
