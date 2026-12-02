'use client';

import { useState, type ComponentProps } from 'react';
import { BuildCanvasRedirect } from '@/components/creation-canvas/BuildCanvasRedirect';
import { StudioProject } from './StudioProject';

/**
 * One URL per project: a plain `/studio/project/<id>` link opens the project's board in the
 * Studio lens. When the board can't be resolved (no permission to bind, a network failure)
 * the IDE page renders instead, so the person never meets a dead end.
 */
export function StudioProjectRoute(props: ComponentProps<typeof StudioProject>) {
  const [unresolved, setUnresolved] = useState(false);
  if (unresolved) return <StudioProject {...props} />;
  return <BuildCanvasRedirect projectRef={String(props.projectId)} lens="studio" onUnresolved={() => setUnresolved(true)} />;
}
