// @vitest-environment jsdom
/** What went wrong with a board stays in the World until it is put right, each with its way on. */
import { useEffect, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { WorldNoticeRow, notOffered, type BoardWorld, type HostRoom, type HostWorldPorts, type InteriorSource, type WorldNotice } from '@builderforce/knowledge-graph-view';

const board = vi.hoisted(() => ({ conflicts: [] as { id: string }[], resolve: async () => undefined }));
vi.mock('@/components/canvas/useBoardConflicts', () => ({ useBoardConflicts: () => board }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/components/canvas/BoardConflictsCard', () => ({
  BoardConflictsCard: ({ conflicts, members }: { conflicts: readonly unknown[]; members?: readonly { displayName: string | null }[] }) =>
    <p data-testid="versions">{conflicts.length} {members?.map(({ displayName }) => displayName).join()}</p>,
}));

import { HostedWorldSurface } from '../hostWorld/HostedWorldSurface';
import { HostWorldProvider } from '../hostWorld/hostWorldContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { BoardNoticesProvider, useBoardNotices } from './boardNotices';
import { BoardProblemsProvider, useBoardProblemWriters, type BoardProblemWriters } from './boardProblems';

let writers: BoardProblemWriters;
let told: readonly WorldNotice[];
const setNotice = vi.fn();
const Writers = () => { const given = useBoardProblemWriters(); useEffect(() => { writers = given; }); return null; };
const Told = () => { const given = useBoardNotices(); useEffect(() => { told = given; }); return null; };
const ids = () => told.map(({ id }) => id);

/** A board with everything that tells of it, on the web or under a host that draws the World. */
function Board({ notice = '', children }: { notice?: string; children?: ReactNode }) {
  return <CanvasTestValues board={{ notice, setNotice } as never} runtime={{ allMembers: [{ userId: 'ann', displayName: 'Ann' }] } as never}>
    <BoardProblemsProvider><Writers /><BoardNoticesProvider><Told />{children}</BoardNoticesProvider></BoardProblemsProvider>
  </CanvasTestValues>;
}
const world = initialWorld(), log = emptyReplayLog();
const inHost = (ports: HostWorldPorts, tree: ReactNode) => <HostWorldProvider ports={ports} world={world} log={log}>{tree}</HostWorldProvider>;

beforeEach(() => { board.conflicts = []; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('regression: a save that failed stays until one got through, and can be tried again', () => {
  render(<Board />);
  expect(ids()).toEqual([]);
  const retry = vi.fn();
  act(() => writers.saveFailed({ text: 'Not saved', retry }));
  expect(told).toMatchObject([{ id: 'save', tone: 'problem', text: 'Not saved' }]);
  told[0]!.actions[0]!.run();
  expect(retry).toHaveBeenCalledTimes(1);
  act(() => writers.saved([]));
  expect(ids()).toEqual([]);
});

it('regression: a board that could not be opened says so until it is opened again', () => {
  render(<Board />);
  act(() => writers.openFailed({ text: 'Storage is not available', retry: vi.fn() }));
  expect(told).toMatchObject([{ id: 'open', tone: 'problem', text: 'Storage is not available', actions: [{ id: 'retry' }] }]);
  act(() => writers.opening());
  expect(ids()).toEqual([]);
});

it('regression: objects that cannot be shown are told, and the person can put that away', () => {
  render(<Board />);
  act(() => writers.rejected('1 object could not be shown'));
  expect(ids()).toEqual(['rejected']);
  act(() => told[0]!.actions[0]!.run());
  expect(ids()).toEqual([]);
});

it('regression: what waits for a saved object is called once, when a board that holds it is saved', () => {
  render(<Board />);
  const then = vi.fn();
  act(() => { writers.whenSaved('room-9', then); writers.saved(['plan']); });
  expect(then).not.toHaveBeenCalled();
  act(() => { writers.saved(['plan', 'room-9']); writers.saved(['room-9']); });
  expect(then).toHaveBeenCalledTimes(1);
});

it('regression: the passing line stands in the World only where there is no page header to say it, and never twice', () => {
  const { rerender } = render(<Board notice="Copied" />);
  expect(ids()).toEqual([]);
  rerender(inHost(hostWorldPorts(), <Board notice="Copied" />));
  expect(told).toMatchObject([{ id: 'outcome', text: 'Copied' }]);
  act(() => told[0]!.actions[0]!.run());
  expect(setNotice).toHaveBeenCalledWith('');
  act(() => writers.saveFailed({ text: 'Copied', retry: vi.fn() }));
  expect(ids()).toEqual(['save']);
});

it('regression: a host that draws the World shows a failed save with its retry, and a conflict with its versions', () => {
  board.conflicts = [{ id: 'c1' }, { id: 'c2' }];
  const publish = vi.fn<HostWorldPorts['publish']>();
  const room = { design: defaultCanvasRoomDesign(), onChange: vi.fn(), readModel: async () => new ArrayBuffer(0) } as unknown as HostRoom;
  render(inHost(hostWorldPorts({ publish }), <Board>
    <HostedWorldSurface projectId={null} room={room} roomDesigner={<p>room</p>} editing={notOffered('viewOnly')} interior={{ locale: 'en' } as unknown as InteriorSource} />
  </Board>));
  const retry = vi.fn();
  act(() => writers.saveFailed({ text: 'Not saved', retry }));
  const { notices } = (publish.mock.lastCall![0] as BoardWorld).contract;
  expect(notices.map(({ id }) => id)).toEqual(['save', 'conflicts']);
  // The host's own tree draws them, as the World does.
  render(<aside data-testid="host">{notices.map((notice) => <WorldNoticeRow key={notice.id} notice={notice} />)}</aside>);
  const host = within(screen.getByTestId('host'));
  fireEvent.click(host.getByRole('button', { name: /retry$/ }));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(host.queryByTestId('versions')).toBeNull();
  fireEvent.click(host.getByRole('button', { name: /review$/ }));
  // Drawn by the canvas, with the members of its board.
  expect(host.getByTestId('versions').textContent).toBe('2 Ann');
});
