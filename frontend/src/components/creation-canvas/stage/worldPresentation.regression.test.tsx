// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { brainChatShown, composerShown } from '../hooks/brainChatShown';
import { BoardAgentWorld } from './BoardAgentWorld';
import { presentationPlace } from './useWorldPresentationPanel';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';

vi.mock('./CanvasDockContent', () => ({ CanvasDockContent: () => null }));
vi.mock('../canvasLazyPanels', () => ({ CanvasWorldSurface: () => null }));

const step = (index: number, nodeId: string) => ({ index, nodeId, title: nodeId, bounds: { x: 0, y: 0, width: 1, height: 1 } });

describe('regression: presenting keeps the Brain, and shows the presentation in the World\'s panel', () => {
  it.each([true, false])('regression: the Brain conversation stays exactly as open as its dock (presenting: %s)', (presenting) => {
    expect(brainChatShown({ dockOpen: true, presenting })).toBe(true);
    expect(brainChatShown({ dockOpen: false, presenting })).toBe(false);
  });

  it.each([true, false])('regression: the ONE composer stays where it is placed (presenting: %s)', (presenting) => {
    expect(composerShown({ placement: 'docked', presenting })).toBe(true);
    expect(composerShown({ placement: 'float', presenting })).toBe(true);
    expect(composerShown({ placement: 'closed', presenting })).toBe(false);
  });

  it('the presentation shows the current step\'s object, and nothing while not presenting or with no step', () => {
    const steps = [step(1, 'a'), step(2, 'b')];
    expect(presentationPlace(true, steps, 1)).toBe(objectPlaceId('b'));
    expect(presentationPlace(false, steps, 1)).toBeNull();
    expect(presentationPlace(true, [], 0)).toBeNull();
  });

  it('regression: presenting from the World opens the step\'s object through the World\'s own open (a site, in its panel)', () => {
    const setSurface = vi.fn();
    render(
      <CanvasTestValues
        board={{ nodes: [{ id: 'yard', data: { kind: 'website', title: 'Yard' } }] } as never}
        boardState={{ setSurface, presentMode: true }}
        sessionState={{ setDockPanel: vi.fn(), presentStep: 0 }}
        controls={{ connectedAccountGate: vi.fn() }}
        actions={{ handlers: {} as never, editing: { presentationSteps: [step(1, 'yard')] } as never }}
        runtime={{ sessionApp: { apps: [], selectApp: vi.fn(), startNewApp: vi.fn() } } as never}
      >
        <BoardAgentWorld reading="room" background={false} projectId={35} />
      </CanvasTestValues>,
    );
    expect(setSurface).toHaveBeenCalledWith('site', 'yard', 'room');
  });
});
