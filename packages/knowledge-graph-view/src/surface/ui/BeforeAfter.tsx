/** Before | After: the one switch between a change's two sides (the compare bar, the fix flow, the Reviews panel). */

import { IconBar } from '@builderforce/design-system/react';
import type { KnowledgeGraphLabels } from '../../labels';
import { segItem } from './segItem';

export type Side = 'before' | 'after';

export interface BeforeAfterProps {
    labels: KnowledgeGraphLabels;
    /** Accessible name of the switch. */
    label: string;
    value: Side;
    /** Why there is no Before; null when there is one. */
    noBefore: string | null;
    onPick(side: Side): void;
}

export function BeforeAfter({ labels, label, value, noBefore, onPick }: BeforeAfterProps) {
    return (
        <IconBar
            mode="toggle" label={label} value={value} onPick={(id) => onPick(id as Side)}
            items={[
                segItem('before', labels.compareBefore, 'undo', { disabled: noBefore !== null, title: noBefore ?? undefined }),
                segItem('after', labels.compareAfter, 'check'),
            ]}
        />
    );
}
