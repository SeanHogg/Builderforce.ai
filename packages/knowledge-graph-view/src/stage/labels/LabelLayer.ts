/**
 * The graph's label pass: stage3d's ONE `LabelLayer`, bound to this view's tone order (`stage/tones.ts`) — a run's tone
 * index names a `ThemeColors` entry. Everything else (placement, fade, cache, palette) is the shared layer's.
 */

import { LabelLayer as StageLabelLayer, type StageFontPort } from '@builderforce/stage3d/kit';
import type { LabelText, TextPort } from '@builderforce/stage3d/stage';
import { TONE_ORDER } from '../tones';

export type { LabelText, TextPort };

export class LabelLayer extends StageLabelLayer {
    constructor(port: TextPort, fonts: StageFontPort) { super(port, fonts, TONE_ORDER); }
}
