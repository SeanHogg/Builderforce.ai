import type { ComponentProps, ReactNode } from 'react';
import { DockedBrainProvider } from '@/lib/brain/dockedBrain';
import { seedCanvasComposer } from '@/lib/brain/canvasComposerSeed';
import { TeamAgentAreas } from './agents/TeamAgentAreas';
import { useHostWorldPorts } from './hostWorld/hostWorldContext';
import { CanvasDiagnosticsProvider } from './canvasDiagnosticsContext';
import { CanvasSurfaceProvider } from './canvasSurfaceContext';
import { CardActProvider } from './cardActRunner';
import { CanvasBoardBridgeProvider } from './canvasBoardBridge';
import { CanvasSpacePresenceProvider } from './canvasSpacePresence';

/**
 * The context providers around the canvas shell — published once, read where they are needed, so a
 * deep consumer never needs one more entry in a prop list that already carries fifty.
 *
 * - the surface: the Brain surface's controls render in three places and each needs the same answer
 *   to "is there a board to move this conversation into?";
 * - the card-act runner: a card's action button is drawn deep in the inspector;
 * - the board bridge, space presence and diagnostics: read by chrome and panels;
 * - the areas of the workspace's own agents: every avatar on the canvas wears its area's colour;
 * - the DOCKED Brain: the canvas's Brain has no registered docked composer, so `ask` goes through
 *   `startCanvasTurn` — the canvas's ONE turn door (assistant gate, Stop, hold-while-running) — and
 *   `seedComposer` puts the text in the canvas prompt through its composer-seed channel.
 */
export function CanvasProviders({ surface, runner, boardBridge, spacePresence, diagnostics, openBrainDock, startCanvasTurn, children }: {
  surface: ComponentProps<typeof CanvasSurfaceProvider>['value'];
  runner: ComponentProps<typeof CardActProvider>['runner'];
  boardBridge: ComponentProps<typeof CanvasBoardBridgeProvider>['value'];
  spacePresence: ComponentProps<typeof CanvasSpacePresenceProvider>['value'];
  diagnostics: ComponentProps<typeof CanvasDiagnosticsProvider>['value'];
  openBrainDock: () => void;
  startCanvasTurn: (text?: string) => void;
  children: ReactNode;
}) {
  return (
    <CanvasSurfaceProvider value={surface}>
      <CardActProvider runner={runner}>
        <CanvasBoardBridgeProvider value={boardBridge}>
          <CanvasSpacePresenceProvider value={spacePresence}>
            <CanvasDiagnosticsProvider value={diagnostics}>
              <DockedBrainProvider reveal={openBrainDock} send={startCanvasTurn} seed={seedCanvasComposer} handsOver={useHostWorldPorts() !== null}>
                <TeamAgentAreas>{children}</TeamAgentAreas>
              </DockedBrainProvider>
            </CanvasDiagnosticsProvider>
          </CanvasSpacePresenceProvider>
        </CanvasBoardBridgeProvider>
      </CardActProvider>
    </CanvasSurfaceProvider>
  );
}
