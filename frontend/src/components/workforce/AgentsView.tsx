'use client';

/**
 * The preview's Agents view: the app's own agents (its manifest's `agents`), launched as a workforce INSIDE this
 * browser run — the web Studio's `/launch`. Before a launch it offers one (PLAY, `workspacePlay.ts`: launched, reviewed,
 * then kicked off on its objectives once accepted); after, it is the Agent World. An agent can launch the same workforce
 * (`runtime.workforce_launch`); this view then shows it, because both read the one registry.
 */
import type { RunSession } from '@/lib/runTarget/runTarget';
import { CanvasWorldSurface } from '../creation-canvas/canvasLazyPanels';
import { useLaunchedWorkforce } from './useLaunchedWorkforce';
import { WorkforceLaunch } from './WorkforceLaunch';

export function AgentsView({ projectId, session }: { projectId: string; session: RunSession }) {
  const launched = useLaunchedWorkforce(projectId);
  if (launched?.session === session) {
    const numericId = Number(projectId);
    return <CanvasWorldSurface projectId={Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null} workforceKey={projectId} />;
  }

  return <WorkforceLaunch projectId={projectId} />;
}
