import type { ReactNode } from 'react';

/**
 * A non-blocking "couldn't reach BuilderForce" strip above a view that works offline.
 * The ONE markup for the boardBeside chat, the workspace, the visualization and the audit
 * result — none of them need the gateway, so a failed mint must never wall them off.
 */
export function ConnectionStrip({ failure, children }: { failure: ReactNode; children: ReactNode }) {
  return (
    <div className="bf-degraded-shell">
      {failure && <div className="bf-canvas-degraded">{failure}</div>}
      {children}
    </div>
  );
}
