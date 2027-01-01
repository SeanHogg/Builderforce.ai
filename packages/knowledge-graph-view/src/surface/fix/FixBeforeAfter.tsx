/** The Before/After toggle: inside the fix flow and in the Reviews panel (the one revision state). Absent when the host keeps no baseline. */

import type { KnowledgeGraphLabels } from '../../labels';
import type { Revision } from '../../revision';
import { BeforeAfter } from '../ui';

export interface FixRevision { value: Revision; hasBefore: boolean; onChange(r: Revision): void }

export function FixBeforeAfter({ revision, labels }: { revision: FixRevision; labels: KnowledgeGraphLabels }) {
    const t = labels.surface.fix.beforeAfter;
    return <BeforeAfter labels={labels} label={t.group} value={revision.value} noBefore={revision.hasBefore ? null : t.noBaseline} onPick={revision.onChange} />;
}
