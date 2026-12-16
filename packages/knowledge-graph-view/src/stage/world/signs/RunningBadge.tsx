/**
 * "● Running" over a running website (mockup `siteFx.badge`, M:2765, M:2855): what still says it runs when its sign is too
 * far to read. Hidden and placed by `WorldSigns`.
 */

import type { AgentWorldCopy } from '../../../viewSpec/agentWorldTypes';

export function RunningBadge({ id, copy }: { id: string; copy: AgentWorldCopy }) {
    return <span className="aw-running-badge" data-badge={id} hidden><span className="aw-lot-sign__dot" aria-hidden="true" />{copy.signRunning}</span>;
}
