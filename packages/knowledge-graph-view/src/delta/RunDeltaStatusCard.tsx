/**
 * The Run Delta card before (or instead of) a delta (PRD 41 §C11.1): `pending` — "Measuring what this run changed…" —
 * posted the moment the run's delta starts computing, and `failed` when the computation ended without one (an error, or
 * its budget ran out). The computed {@link RunDeltaCard} replaces it. A `failed` card of an autonomous run held for it
 * (§12.5, fail-closed) shows "Not measured: held for review" with "Release run" ({@link HeldNotice}). Props only.
 */

import type { RunDeltaProgressCard } from '@builderforce/agent-tools/run-delta/contract';
import { cssVar } from '../scene/themeColors';
import { card } from '../styles';
import { TYPE } from '../surface/ui/type';
import { fillTemplate } from '../template';
import { HeldNotice, type HeldNoticeProps } from './HeldNotice';
import type { RunDeltaLabels } from './labels';
import { VERDICT_TONE, VerdictIcon } from './VerdictMark';

export interface RunDeltaStatusCardProps {
    status: RunDeltaProgressCard['status'];
    runId: string;
    labels: RunDeltaLabels;
    /** The run is held for review (only ever with `failed`). Absent ⇒ not held. */
    held?: Omit<HeldNoticeProps, 'labels'> | undefined;
    /** `pending` while the optional dynamic tier runs: its ceiling in minutes ("Running dynamic checks, up to N min…"). */
    dynamicMinutes?: number | undefined;
}

export function RunDeltaStatusCard({ status, runId, labels, held, dynamicMinutes }: RunDeltaStatusCardProps) {
    const pending = status === 'pending';
    return (
        <section
            aria-label={labels.cardTitle}
            aria-busy={pending}
            data-run-delta={runId}
            data-status={status}
            style={{ ...card, display: 'grid', gap: 6, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', color: cssVar('text') }}
        >
            <h3 style={TYPE.sectionHeading}>{labels.cardTitle}</h3>
            <p role="status" style={{ ...TYPE.body, margin: 0, display: 'flex', gap: 6, alignItems: 'flex-start', overflowWrap: 'anywhere', color: cssVar(pending ? 'text' : 'muted') }}>
                <span style={{ color: VERDICT_TONE.not_measured, paddingTop: 1 }}><VerdictIcon verdict="not_measured" /></span>
                <span>{pending
                    ? (dynamicMinutes ? fillTemplate(labels.pendingDynamic, { minutes: dynamicMinutes }) : labels.pendingCard)
                    : labels.failedCard}</span>
            </p>
            {!pending && held && <HeldNotice {...held} labels={labels} />}
        </section>
    );
}
