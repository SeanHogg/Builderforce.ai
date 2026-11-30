/** The Review tab's "Keep it current" card: after every commit, every night, or only when asked, as a radio group bound to the host's schedule. */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { card } from '../../styles';
import type { ReviewKeep } from '../../types';
import { TYPE } from '../ui/type';
import { ReviewKeepStatus } from './ReviewKeepStatus';
import type { ReviewSchedule } from './useReviewSchedule';

export interface ReviewKeepCardProps {
    labels: KnowledgeGraphLabels;
    schedule: ReviewSchedule;
}

export function ReviewKeepCard({ labels, schedule }: ReviewKeepCardProps) {
    const w = labels.surface.run.reviewCards;
    const { state, choose } = schedule;
    const options: readonly { keep: ReviewKeep; title: string; body: string }[] = [
        { keep: 'commit', title: w.keepCommit, body: w.keepCommitBody },
        { keep: 'night', title: w.keepNight, body: w.keepNightBody },
        { keep: 'ask', title: w.keepAsk, body: w.keepAskBody },
    ];
    return (
        <section data-testid="kg-review-keep" style={{ ...card, display: 'grid', gap: 8 }}>
            <h3 style={TYPE.sectionHeading}>{w.keepTitle}</h3>
            {state.status === 'loading' ? <p role="status" style={{ ...TYPE.bodyMuted, margin: 0 }}>{w.keepLoading}</p> : (
                <div role="radiogroup" aria-label={w.keepLabel} style={{ display: 'grid', gap: 4 }}>
                    {options.map((o) => (
                        <label key={o.keep} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', minHeight: 32, padding: '4px 0', cursor: 'pointer', minWidth: 0 }}>
                            <input
                                type="radio" name="kg-review-keep" value={o.keep} checked={state.keep === o.keep} disabled={o.keep === 'commit' && (state.noRepository || state.blocked === 'no-repository')} onChange={() => choose(o.keep)}
                                style={{ margin: '3px 0 0', width: 16, height: 16, flex: 'none', accentColor: cssVar('accent') }}
                            />
                            <span style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                                <span style={TYPE.subtitle}>{o.title}</span>
                                <span style={TYPE.meta}>{o.body}</span>
                            </span>
                        </label>
                    ))}
                </div>
            )}
            {state.status === 'ready' && <ReviewKeepStatus labels={labels} facts={state} />}
            {state.status === 'ready' && state.readFailed && <p role="alert" style={{ ...TYPE.meta, margin: 0, color: cssVar('violation') }}>{w.keepReadFailed}</p>}
            {state.status === 'ready' && state.saveFailed && <p role="alert" style={{ ...TYPE.meta, margin: 0, color: cssVar('violation') }}>{w.keepFailed}</p>}
            {state.status === 'ready' && state.saved && !state.saveFailed && <p role="status" style={{ ...TYPE.meta, margin: 0 }}>{w.keepSaved}</p>}
        </section>
    );
}
