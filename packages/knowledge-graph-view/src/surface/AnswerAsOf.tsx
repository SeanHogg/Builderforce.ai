/**
 * The as-of line at the top of the Answer (design prototype `.asof`): which review the answers below come from when it is no longer the whole truth.
 * Files changed since it ⇒ how many, with an "Update review" link button; an update running ⇒ the answers are still the last review's. Nothing when current.
 */

import { fillTemplate, type KnowledgeGraphLabels } from '../labels';
import { cssVar } from '../scene/themeColors';
import { counted } from './plural';
import { clockTime } from './syncPill';
import { TYPE } from './ui/type';

export interface AnswerAsOfProps {
    labels: KnowledgeGraphLabels;
    /** When the answers' review finished (ISO); absent ⇒ no review, no line. */
    lastReviewedAt: string | undefined;
    /** Files changed since it. */
    changed: number;
    /** A review is running. */
    running: boolean;
    /** Starts the update (the changed files only). Absent ⇒ the host cannot review: no link. */
    onUpdate?: (() => void) | undefined;
}

export function AnswerAsOf({ labels, lastReviewedAt, changed, running, onUpdate }: AnswerAsOfProps) {
    const r = labels.surface.run.review;
    if (!lastReviewedAt) return null;
    const time = clockTime(lastReviewedAt);
    if (!running && changed === 0) return null;
    return (
        <p data-testid="kg-asof" role="status" style={{ ...TYPE.bodyMuted, margin: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px', minWidth: 0 }}>
            {running ? fillTemplate(r.asofUpdating, { time }) : (
                <>
                    <span style={{ color: cssVar('cycle') }}>{fillTemplate(r.asofChanged, { files: counted(labels, 'file', changed), time })}</span>
                    {onUpdate && (
                        <button type="button" onClick={onUpdate} style={{ minHeight: 24, padding: '0 4px', border: 0, background: 'none', color: cssVar('accent'), font: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}>
                            {r.runUpdate}
                        </button>
                    )}
                </>
            )}
        </p>
    );
}
