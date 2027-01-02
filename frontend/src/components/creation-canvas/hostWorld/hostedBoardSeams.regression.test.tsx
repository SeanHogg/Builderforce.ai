// @vitest-environment jsdom
/** Where the canvas differs under a host that draws the World: who draws it, whose box it stands in, and where a conversation opens. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import type { CanvasWorldSurfaceProps } from '../CanvasWorldSurface';
import { BoardAgentWorld } from '../stage/BoardAgentWorld';
import { CanvasBoardStage } from '../stage/CanvasBoardStage';
import { askForSessionChat } from '@/lib/canvas/sessionChatAsked';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { hostWorldPorts } from '../testing/hostWorldPorts';
import { HostWorldProvider } from './hostWorldContext';

vi.mock('../stage/CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({
  WorldRoomDesignTab: () => null,
  CanvasWorldSurface: () => <p data-testid="own-world" />,
  HostedWorldSurface: ({ places, onPlace, onClosePlace, privatePlaces }: CanvasWorldSurfaceProps) => <div data-testid="host-world" data-private={[...privatePlaces ?? []].join()}>
    {places?.map(place => <button key={place.id} data-testid={place.id} onClick={() => onPlace?.(place.id)}>{place.title}</button>)}
    <button data-testid="close" onClick={() => onClosePlace?.()}>close</button>
  </div>,
}));

const world = initialWorld(), log = emptyReplayLog();
afterEach(cleanup);

it('regression: the World goes to the host, and a Brain object opens its conversation there, never a chat in the World', () => {
  const ports = hostWorldPorts(), setDockPanel = vi.fn(), setOpenCardId = vi.fn(), openBrainDock = vi.fn();
  render(<HostWorldProvider ports={ports} world={world} log={log}><CanvasTestValues
    board={{ nodes: [{ id: 'brain', data: { kind: 'chat', title: 'Brain' } }] } as never}
    boardState={{ setSurface: vi.fn() }}
    sessionState={{ dockPanel: 'files', setDockPanel, openCardId: null, setOpenCardId } as never}
    actions={{ handlers: {}, interaction: { openBrainDock } } as never}
    controls={{ connectedAccountGate: vi.fn(() => true) }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  ><BoardAgentWorld reading="knowledge" projectId={35} /></CanvasTestValues></HostWorldProvider>);
  expect(screen.queryByTestId('own-world')).toBeNull();
  expect(screen.queryByTestId('canvas:chat')).toBeNull();
  fireEvent.click(screen.getByTestId('object:brain'));
  expect(ports.openChat).toHaveBeenCalledWith('brain');
  expect(openBrainDock).not.toHaveBeenCalled();
  setDockPanel.mockClear();
  fireEvent.click(screen.getByTestId('close'));
  expect(setOpenCardId).toHaveBeenCalledWith(null);
  expect(setDockPanel).toHaveBeenCalledWith(null);
});

it('regression: a session\'s chat asked for in the World opens where the host keeps conversations', () => {
  const ports = hostWorldPorts(), openBrainDock = vi.fn();
  askForSessionChat('s1');
  render(<HostWorldProvider ports={ports} world={world} log={log}><CanvasTestValues
    board={{ nodes: [] } as never} boardState={{ setSurface: vi.fn() }}
    sessionState={{ dockPanel: null, setDockPanel: vi.fn(), openCardId: null, setOpenCardId: vi.fn() } as never}
    actions={{ handlers: {}, interaction: { openBrainDock } } as never} controls={{ connectedAccountGate: vi.fn(() => true) }}
    runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
  ><BoardAgentWorld reading="knowledge" projectId={35} sessionId="s1" /></CanvasTestValues></HostWorldProvider>);
  expect(ports.openChat).toHaveBeenCalledExactlyOnceWith();
  expect(openBrainDock).not.toHaveBeenCalled();
});

it('regression: the host\'s element is the board\'s box: it gets the pointer and what is dropped, until the board goes', () => {
  const ports = hostWorldPorts(), onDrop = vi.fn();
  const { unmount } = render(<HostWorldProvider ports={ports} world={world} log={log}><CanvasTestValues
    actions={{ interaction: { onDrop } } as never}
  ><CanvasBoardStage><p data-testid="inside" /></CanvasBoardStage></CanvasTestValues></HostWorldProvider>);
  expect(screen.getByTestId('inside')).toBeTruthy();
  expect(document.querySelector('[data-tour="creation-board"]')).toBeNull();
  expect(ports.setBox).toHaveBeenLastCalledWith(expect.objectContaining({ onDrop, onDragOver: expect.any(Function) }));
  unmount();
  expect(ports.setBox).toHaveBeenLastCalledWith(null);
});
