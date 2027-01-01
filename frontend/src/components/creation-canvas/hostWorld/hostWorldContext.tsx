import { useMemo, type ReactNode } from 'react';
import type { ReplayLog, WorldState } from '@builderforce/agent-world';
import type { HostWorldPorts } from '@builderforce/knowledge-graph-view';
import { createOptionalContext } from '../canvasSliceContext';

/**
 * A HOST THAT DRAWS THE WORLD ITSELF (`HostWorldPorts`). The board under it is the same `CreationCanvas` as on the web: the one
 * difference is its last step, where everything it computed for its World is handed to the host instead of being drawn by
 * `CanvasWorldSurface`. Outside such a host both hooks are null and the canvas draws its own World.
 */

/**
 * The host's World as it is now: its agents, and the log of its runs. Its calls name board objects, not places (`agent.tool`'s
 * `objects`): the board says where each one is worked at, now and in the past (`placeCalls`).
 */
export interface HostWorldNow {
  world: WorldState;
  log: ReplayLog;
}

const [PortsProvider, useHostWorldPorts] = createOptionalContext<HostWorldPorts>();
const [NowProvider, useHostWorldNow] = createOptionalContext<HostWorldNow>();
export { useHostWorldPorts, useHostWorldNow };

export function HostWorldProvider({ ports, world, log, children }: HostWorldNow & { ports: HostWorldPorts; children: ReactNode }) {
  const now = useMemo(() => ({ world, log }), [world, log]);
  return <PortsProvider value={ports}><NowProvider value={now}>{children}</NowProvider></PortsProvider>;
}
