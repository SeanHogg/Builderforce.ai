/*
 * No `'use client'` here on purpose. Reached only through `canvasLazyPanels` (client-only,
 * `ssr: false`) from `CanvasSurfaceStage`, the same boundary as `CanvasKnowledgeSurface`.
 */
import { useState } from 'react';
import { AgentWorldSurface, focusFromViewSpec } from '@builderforce/knowledge-graph-view';
import { knowledgeViewFromQuery } from '@/lib/knowledge/knowledgeChipRoute';
import { CanvasKnowledgeSurface, type CanvasKnowledgeSurfaceProps } from './CanvasKnowledgeSurface';

export type CanvasWorldSurfaceProps = CanvasKnowledgeSurfaceProps;

/**
 * The web host of the one Agent World shell. The knowledge graph is the stage.
 * The canvas composer stays the one prompt — this surface does not mount a second one.
 */
export function CanvasWorldSurface(props: CanvasWorldSurfaceProps) {
  const [spec] = useState(() => knowledgeViewFromQuery(typeof window === 'undefined' ? '' : window.location.search));
  const focus = focusFromViewSpec(spec);
  return (
    <AgentWorldSurface
      stage={<CanvasKnowledgeSurface {...props} />}
      chats={focus.chats}
      agents={focus.agents}
      replay={focus.replay}
      initialTab={focus.initialTab}
    />
  );
}
