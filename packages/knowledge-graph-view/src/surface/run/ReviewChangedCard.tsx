/** The Review tab's "Changed since then" card: the files changed since the last review (`useChangedSinceReview`), or that nothing did. */

import { fillTemplate, type KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { card } from '../../styles';
import { TYPE } from '../ui/type';

/** Files listed before "+N more". */
export const CHANGED_SHOWN = 12;

export interface ReviewChangedCardProps {
    labels: KnowledgeGraphLabels;
    /** The changed files. */
    changed: readonly string[];
}

export function ReviewChangedCard({ labels, changed }: ReviewChangedCardProps) {
    const w = labels.surface.run.reviewCards;
    const shown = changed.slice(0, CHANGED_SHOWN);
    return (
        <section data-testid="kg-review-changed" style={{ ...card, display: 'grid', gap: 6 }}>
            <h3 style={TYPE.sectionHeading}>{w.changedTitle}</h3>
            {changed.length === 0 ? <p style={{ ...TYPE.bodyMuted, margin: 0 }}>{w.changedNone}</p> : (
                    <>
                        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
                            {shown.map((f) => (
                                <li key={f} style={{ display: 'flex', gap: 8, alignItems: 'baseline', minWidth: 0 }}>
                                    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flex: 'none', background: cssVar('cycle') }} />
                                    <span style={{ ...TYPE.monoValue, overflowWrap: 'anywhere', minWidth: 0 }}>{f}</span>
                                </li>
                            ))}
                        </ul>
                        {changed.length > shown.length && <p style={{ ...TYPE.meta, margin: 0 }}>{fillTemplate(w.changedMore, { count: changed.length - shown.length })}</p>}
                        <p style={{ ...TYPE.bodyMuted, margin: 0 }}>{w.changedBody}</p>
                    </>
                )}
        </section>
    );
}
