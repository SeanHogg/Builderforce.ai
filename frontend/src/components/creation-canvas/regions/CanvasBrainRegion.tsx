import { CanvasBrainDockHost } from '../stage/CanvasBrainDockHost';

/** The Brain on the edge of the board: the docked conversation (with the prompt as its last row when the prompt is docked). The header's Brain button opens it. No props: it reads its own context. */
export function CanvasBrainRegion() {
  return <CanvasBrainDockHost />;
}
