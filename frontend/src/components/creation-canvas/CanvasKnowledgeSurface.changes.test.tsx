import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

// What is under test is the wiring only: the port is built per project, handed to the view as
// `changes` when a project exists (and omitted when not), and disposed on change / unmount.
const mocks = vi.hoisted(() => ({
  viewProps: [] as Array<Record<string, unknown>>,
  createPort: vi.fn(),
}));

vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  KnowledgeGraphView: (props: Record<string, unknown>) => { mocks.viewProps.push(props); return null; },
}));
vi.mock('@builderforce/knowledge-browser', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-browser')>()),
  createKnowledgeSource: vi.fn(() => ({ dispose: vi.fn(async () => undefined) })),
}));
vi.mock('@/lib/knowledge/webKnowledgeClient', () => ({ createWebKnowledgeClient: vi.fn(() => ({ judgeEstimate: vi.fn() })) }));
vi.mock('@/lib/knowledge/webDirectoryProviders', () => ({ webDirectoryProviders: vi.fn(async () => []) }));
vi.mock('@/lib/knowledge/cloudChangesPort', () => ({ createCloudChangesPort: mocks.createPort }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { CanvasWorldSurface as CanvasKnowledgeSurface } from './CanvasWorldSurface';

const fakePort = () => ({ current: () => null, subscribe: () => () => {}, dispose: vi.fn() });

beforeEach(() => {
  mocks.viewProps.length = 0;
  mocks.createPort.mockReset();
  mocks.createPort.mockImplementation(fakePort);
});

describe('CanvasKnowledgeSurface changes port', () => {
  it('regression: passes the cloud changes port to the view when the board has a project', () => {
    render(<CanvasKnowledgeSurface projectId={7} onExit={vi.fn()} />);
    expect(mocks.createPort).toHaveBeenCalledWith(7);
    const created = mocks.createPort.mock.results[0]!.value;
    expect(mocks.viewProps.at(-1)!.changes).toBe(created);
  });

  it('regression: builds no port and passes no `changes` when the board has no project', () => {
    render(<CanvasKnowledgeSurface projectId={null} onExit={vi.fn()} />);
    expect(mocks.createPort).not.toHaveBeenCalled();
    expect(mocks.viewProps).toHaveLength(0);
  });

  it('disposes the port on unmount and replaces it when the project changes', () => {
    const { rerender, unmount } = render(<CanvasKnowledgeSurface projectId={7} onExit={vi.fn()} />);
    const first = mocks.createPort.mock.results[0]!.value as ReturnType<typeof fakePort>;
    rerender(<CanvasKnowledgeSurface projectId={8} onExit={vi.fn()} />);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(mocks.createPort).toHaveBeenLastCalledWith(8);
    const second = mocks.createPort.mock.results[1]!.value as ReturnType<typeof fakePort>;
    unmount();
    expect(second.dispose).toHaveBeenCalledTimes(1);
  });
});
