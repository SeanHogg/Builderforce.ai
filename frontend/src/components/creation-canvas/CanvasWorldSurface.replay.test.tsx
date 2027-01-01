// @vitest-environment jsdom
/** The web World is given its past: what was recorded for the project, and who stands where by the active room design. */
import { render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { defaultCanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { AgentWorldSurfaceProps } from '@builderforce/knowledge-graph-view';

const seen = vi.hoisted(() => ({ props: undefined as unknown }));
const read = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams('') }));
vi.mock('@/lib/worldReplayApi', () => ({ worldReplayApi: { read } }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: () => <canvas data-testid="world-graph" />,
  AgentWorldSurface: (props: unknown) => { seen.props = props; return <div data-testid="agent-world-surface" />; },
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: () => ({ dispose: vi.fn() }),
}));

import { CanvasWorldSurface } from './CanvasWorldSurface';

const props = () => seen.props as AgentWorldSurfaceProps;
beforeEach(() => { read.mockReset().mockReturnValue(new Promise(() => undefined)); });

it('D4: a board of a project can be rewound and replayed by date, and reads nothing until somebody looks', () => {
  render(<CanvasWorldSurface projectId={7} />);
  expect(props().rewind).toBeTypeOf('function');
  expect(props().recorded?.read({ from: 0, to: 1_000 })).toMatchObject({ loading: true, failed: false });
  expect(props().recorded?.formatMoment?.(0)).toBeTruthy();
  expect(read).not.toHaveBeenCalled();
});

it('with neither a project nor a saved board there are no dates to offer', () => {
  render(<CanvasWorldSurface projectId={null} />);
  expect(props().rewind).toBeTypeOf('function');
  expect(props().recorded).toBeUndefined();
});

it('people stand at the desks the active room design binds to them', () => {
  const room = { readModel: async () => new ArrayBuffer(0), modelProblem: () => null, design: { ...defaultCanvasRoomDesign(), schemaVersion: 3, furniture: [{ id: 'desk-1', kind: 'desk' as const, position: [0, 0, 0] as [number, number, number], yaw: 0, scale: [1, 1, 1] as [number, number, number], binding: { kind: 'person' as const, id: 'ann' } }] } };
  render(<CanvasWorldSurface projectId={7} room={room} occupants={[{ userId: 'ann', displayName: 'Ann' }]} />);
  expect(props().people).toEqual([{ id: 'person:ann', title: 'Ann', at: 'piece:desk-1' }]);
});
