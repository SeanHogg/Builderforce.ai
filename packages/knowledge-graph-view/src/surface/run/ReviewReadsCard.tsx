/** The Review tab's "What a review reads" card: the code, whether commit history is on, and each data source the host can collect. */

import type { KnowledgeGraphLabels } from '../../labels';
import { cssVar } from '../../scene/themeColors';
import { card } from '../../styles';
import type { SyncStatus } from '../../types';
import { TYPE } from '../ui/type';

export interface ReviewReadsCardProps {
    labels: KnowledgeGraphLabels;
    /** False when the last review skipped the git history (`StoredReviewRun.history`). */
    history: boolean;
    sync?: SyncStatus | null | undefined;
}

function Row({ name, value, warn }: { name: string; value: string; warn?: boolean }) {
    return (
        <>
            <dt style={{ ...TYPE.body, margin: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{name}</dt>
            <dd style={{ ...TYPE.body, margin: 0, textAlign: 'end', color: warn ? cssVar('cycle') : cssVar('text') }}>{value}</dd>
        </>
    );
}

export function ReviewReadsCard({ labels, history, sync }: ReviewReadsCardProps) {
    const w = labels.surface.run.reviewCards;
    const words = labels.surface.syncSources;
    const state = { collected: w.readsCollected, estimated: w.readsEstimated, absent: w.readsAbsent };
    const others = (sync?.sources ?? []).filter((s) => s.id !== 'code' && s.id !== 'history');
    return (
        <section data-testid="kg-review-reads" style={{ ...card, display: 'grid', gap: 8 }}>
            <h3 style={TYPE.sectionHeading}>{w.readsTitle}</h3>
            <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: '4px 12px' }}>
                <Row name={w.readsCode} value={w.readsCodeValue} />
                <Row name={w.readsHistory} value={history ? w.readsHistoryOn : w.readsHistoryOff} warn={!history} />
                {others.map((s) => <Row key={s.id} name={words[s.id]} value={state[s.state]} warn={s.state === 'absent'} />)}
            </dl>
        </section>
    );
}
