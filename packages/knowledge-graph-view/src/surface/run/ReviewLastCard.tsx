/** The Review tab's "Last review" card: when the last finished review ran, what it was, how many files it read and how long it took. */

import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { card } from '../../styles';
import type { ReviewRunSummary } from '../../types';
import { counted } from '../plural';
import { TYPE } from '../ui/type';
import { filesReadOf, finishedRuns, whatOf, whatText } from './reviewCardsModel';
import { runDurationMs, spanText, whenText } from './runModel';

export interface ReviewLastCardProps {
    labels: KnowledgeGraphLabels;
    /** The root's runs, newest first. */
    runs: readonly ReviewRunSummary[];
}

export function ReviewLastCard({ labels, runs }: ReviewLastCardProps) {
    const w = labels.surface.run.reviewCards;
    const last = finishedRuns(runs)[0];
    if (!last) {
        return (
            <section data-testid="kg-review-last" style={{ ...card, display: 'grid', gap: 6 }}>
                <h3 style={TYPE.sectionHeading}>{w.lastTitle}</h3>
                <p style={{ ...TYPE.bodyMuted, margin: 0 }}>{w.lastNever}</p>
            </section>
        );
    }
    const what = whatText(labels, whatOf(last, runs));
    const took = last.endedAt !== undefined ? spanText(labels, runDurationMs(last)) : undefined;
    const files = counted(labels, 'file', filesReadOf(last));
    return (
        <section data-testid="kg-review-last" style={{ ...card, display: 'grid', gap: 6 }}>
            <h3 style={TYPE.sectionHeading}>{fillTemplate(w.lastTitleWhen, { when: whenText(last.startedAt) })}</h3>
            <p style={{ ...TYPE.body, margin: 0, overflowWrap: 'anywhere' }}>
                {took ? fillTemplate(w.lastBody, { what, files, duration: took }) : fillTemplate(w.lastBodyNoTime, { what, files })}
            </p>
        </section>
    );
}
