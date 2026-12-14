/*
 * No `'use client'` here on purpose. Reached only through `canvasLazyPanels` (client-only,
 * `ssr: false`) from `CanvasSurfaceStage`, the same boundary as `CanvasKnowledgeSurface`.
 */
import { useState } from 'react';
import { AgentWorldSurface, focusFromViewSpec } from '@builderforce/knowledge-graph-view';
import { knowledgeViewFromQuery } from '@/lib/knowledge/knowledgeChipRoute';
import { CanvasKnowledgeSurface, type CanvasKnowledgeSurfaceProps } from './CanvasKnowledgeSurface';

import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useWorldApprovalInbox } from './useWorldApprovalInbox';
import { useWorldRun } from '@/lib/brain/useWorldRun';
import { useWorldWorkforce } from '../workforce/useWorldWorkforce';
import { canvasRunKey } from './brainTurn/canvasRunKey';

export interface CanvasWorldSurfaceProps extends CanvasKnowledgeSurfaceProps {
  sessionId?: string;
  workforceKey?: string;
}

/**
 * The web host of the one Agent World shell. The knowledge graph is the stage.
 * The canvas composer stays the one prompt — this surface does not mount a second one.
 */
export function CanvasWorldSurface({ sessionId, workforceKey, ...props }: CanvasWorldSurfaceProps) {
  const [spec] = useState(() => knowledgeViewFromQuery(typeof window === 'undefined' ? '' : window.location.search));
  const copy = useAgentWorldCopy();
  const focus = focusFromViewSpec(spec);
  const workforce = useWorldWorkforce(workforceKey ?? props.projectId?.toString());
  const runs = useWorldRun(sessionId ? canvasRunKey(sessionId) : null, workforce.world, workforce.onAnswer);
  const activity = useWorldApprovalInbox(runs);
  return (
    <AgentWorldSurface
      stage={<CanvasKnowledgeSurface {...props} />}
      {...activity}
      copy={copy}
      site={props.projectId === null ? { status: 'empty' } : undefined}
      listedAgentIds={workforce.world?.agents.map(agent => agent.id)}
      tabPanels={{ agents: workforce.controls }}
      chats={focus.chats}
      agents={focus.agents}
      replay={focus.replay}
      initialTab={focus.initialTab}
    />
  );
}
