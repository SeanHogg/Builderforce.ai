'use client';

import { loadCanvasWorldSurface } from './canvasLazyPanels';
import { startEarly } from './startEarly';

void startEarly('SessionWorldAhead', loadCanvasWorldSurface);

/** Draws nothing. `/create/<id>` carries it so that the session's World is on its way while the board is still being loaded. */
export function SessionWorldAhead() {
  return null;
}
