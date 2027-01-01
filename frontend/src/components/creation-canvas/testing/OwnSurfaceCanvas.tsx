import type { ComponentProps } from 'react';
import { CreationCanvas } from '../CreationCanvas';

/**
 * TEST-ONLY: a canvas whose surface is drawn on its own, with no World behind it to hold its tools. That is where the command bar
 * is: over the World its actions stand in the World (`WorldObjectBar`, `WorldToolsMenu`).
 */
export function OwnSurfaceCanvas(props: Pick<ComponentProps<typeof CreationCanvas>, 'sessionId'>) {
  return <CreationCanvas {...props} persistence="local" initialSurface="room" hostSurfaces={{ room: <div data-testid="own-surface" /> }} />;
}
