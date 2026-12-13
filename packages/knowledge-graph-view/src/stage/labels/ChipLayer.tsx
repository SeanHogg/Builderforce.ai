/** The graph's chip labels: stage3d's ONE `ChipLayer`, themed with this view's tokens and fed by its stage bus. */

import { memo } from 'react';
import { ChipLayer as StageChipLayer, type ChipTheme } from '@builderforce/stage3d/stage';
import type { PlacedChip } from '@builderforce/stage3d/kit';
import { cssVar } from '../../scene/themeColors';
import { FONT_MONO } from '../../surface/ui/type';
import type { StageBus } from '../anchor/stageBus';

export interface ChipLayerProps {
    bus: StageBus;
    chips: readonly PlacedChip[];
    /** The selected mark's key (null: none). */
    selected: string | null;
    hidden: boolean;
    onSelect(key: string): void;
    onDrill?: ((key: string) => void) | undefined;
}

const THEME: ChipTheme = {
    font: FONT_MONO, text: cssVar('text'), panel: cssVar('panel'), bg: cssVar('bg'), muted: cssVar('muted'), border: cssVar('border'), warn: cssVar('warnTop'),
};

export const ChipLayer = memo(function ChipLayer(props: ChipLayerProps) {
    return <StageChipLayer {...props} theme={THEME} />;
});
