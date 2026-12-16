/** The site office (Reviews; the design's `OFFICE`, M:2704): ochre walls, a slate roof, a door and a lit window. */

import { Part } from './parts';
import type { LandmarkProps } from './types';

export function SiteOffice({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['box', 4.4, 2.3, 3]} color={t.yellow} at={[0, 1.3, 0]} />
        <Part shape={['box', 4.8, 0.2, 3.4]} color={t.trim} at={[0, 2.55, 0]} />
        <Part shape={['box', 0.9, 1.6, 0.06]} color={t.dark} at={[-1, 0.95, 1.52]} />
        <Part shape={['box', 1.4, 0.8, 0.06]} color={t.glass} at={[0.9, 1.5, 1.52]} surface={{ emissive: t.glass, emissiveIntensity: 0.25 }} />
    </>;
}
