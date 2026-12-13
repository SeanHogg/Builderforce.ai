/** The Review tab's "Past reviews" card: each finished review with when it ran, its maintainability and missing fundamentals, and what it was. */

import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { card, quietButton } from '../../styles';
import type { ReviewRunSummary } from '../../types';
import { counted } from '../plural';
import { TYPE } from '../ui/type';
import { filesReadOf, finishedRuns, whatOf, whatText } from './reviewCardsModel';
import { runDurationMs, spanText, whenText } from './runModel';

/** The score line of a run ("maintainability 72 · 3 missing"), or the plain note when the record kept none. */
export function scoreText(labels: KnowledgeGraphLabels, run: Pick<ReviewRunSummary, 'maintainability' | 'missing'>): string {
    const w = labels.surface.run.reviewCards;
    return run.maintainability === undefined || run.missing === undefined
        ? w.pastNoScore
        : fillTemplate(w.pastScore, { score: run.maintainability, missing: run.missing });
}

export interface ReviewPastCardProps {
    labels: KnowledgeGraphLabels;
    /** The root's runs, newest first. */
    runs: readonly ReviewRunSummary[];
    onOpen(runId: string): void;
}

export function ReviewPastCard({ labels, runs, onOpen }: ReviewPastCardProps) {
    const w = labels.surface.run.reviewCards;
    const done = finishedRuns(runs);
    return (
        <section data-testid="kg-review-past" style={{ ...card, display: 'grid', gap: 8 }}>
            <h3 style={TYPE.sectionHeading}>{w.pastTitle}</h3>
            {done.length === 0 ? <p style={{ ...TYPE.bodyMuted, margin: 0 }}>{w.pastNone}</p> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                    {done.map((run) => {
                        const when = whenText(run.startedAt);
                        const what = whatText(labels, whatOf(run, runs));
                        const files = counted(labels, 'file', filesReadOf(run));
                        const took = run.endedAt !== undefined ? spanText(labels, runDurationMs(run)) : undefined;
                        return (
                            <li key={run.id}>
                                <button
                                    type="button" aria-label={fillTemplate(w.pastOpen, { when })} onClick={() => onOpen(run.id)}
                                    style={{ ...quietButton, width: '100%', height: 'auto', minHeight: 24, padding: '6px 10px', borderRadius: 10, whiteSpace: 'normal', textAlign: 'start', display: 'grid', gap: 2, borderColor: cssVar('border') }}
                                >
                                    <span style={TYPE.subtitle}>{when}</span>
                                    <span style={TYPE.meta}>{scoreText(labels, run)}</span>
                                    <span style={TYPE.meta}>{took ? fillTemplate(w.pastWhat, { what, files, duration: took }) : fillTemplate(w.pastWhatNoTime, { what, files })}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
}
