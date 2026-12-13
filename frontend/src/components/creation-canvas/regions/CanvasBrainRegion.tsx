import { CanvasBrainDockHost } from '../stage/CanvasBrainDockHost';
import { CanvasBrainLauncher } from '../stage/CanvasBrainLauncher';

/** The Brain on the edge of the board: the docked conversation (with the prompt as its last row when the prompt is docked) and the launcher that opens it. No props — each reads its own context. */
export function CanvasBrainRegion() {
  return <>
    <CanvasBrainDockHost />
    <CanvasBrainLauncher />
  </>;
}
