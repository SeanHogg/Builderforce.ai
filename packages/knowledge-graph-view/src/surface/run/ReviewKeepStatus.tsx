/**
 * The "Keep it current" status under the choices, ONE component for both cards that offer them (the Review tab's radios and the
 * welcome card's select): why the saved choice is NOT running (in the violation colour — the person must act), when the next
 * review runs, and how the last automatic one went. Presentational; the words are `reviewKeepStatusModel.ts`'s.
 */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { TYPE } from '../ui/type';
import { keepStatusLines } from './reviewKeepStatusModel';
import type { ScheduleFacts } from './useReviewSchedule';

export interface ReviewKeepStatusProps {
    labels: KnowledgeGraphLabels;
    /** What the host said of the choice (`ScheduleState`'s ready facts; `noRepository` is the older host's form of `blocked`). */
    facts: ScheduleFacts & { noRepository?: boolean };
    /** `blocked`: only why the choice is not running (the welcome card); default: every line. */
    only?: 'blocked' | undefined;
    testId?: string;
}

const line = { ...TYPE.meta, margin: 0, overflowWrap: 'anywhere' } as const;

export function ReviewKeepStatus({ labels, facts, only, testId = 'kg-keep-status' }: ReviewKeepStatusProps) {
    const lines = keepStatusLines(labels, facts);
    const blocked = lines.blocked;
    const next = only === 'blocked' ? undefined : lines.next;
    const last = only === 'blocked' ? undefined : lines.last;
    if (!blocked && !next && !last) return null;
    return (
        <div data-testid={testId} style={{ display: 'grid', gap: 4, minWidth: 0 }}>
            {blocked && <p role="status" data-testid={`${testId}-blocked`} style={{ ...line, color: cssVar('violation') }}>{blocked}</p>}
            {next && <p role="status" data-testid={`${testId}-next`} style={line}>{next}</p>}
            {last && <p role="status" data-testid={`${testId}-last`} style={line}>{last}</p>}
        </div>
    );
}
