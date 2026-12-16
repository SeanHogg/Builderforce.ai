/** The game portal (a playable build; the design's `GAME`, M:1604-1608): a glowing violet arch over a translucent portal. */

import { DoubleSide } from 'three';
import { Part } from './parts';
import type { LandmarkProps } from './types';

const PORTAL_FACE = { transparent: true, opacity: 0.45, side: DoubleSide } as const;

export function GamePortal({ tones: t }: LandmarkProps) {
    return <>
        <Part shape={['torus', 1.6, 0.28, 12, 40, Math.PI]} color={t.violet} at={[0, 0.1, 0]} surface={{ emissive: t.violet, emissiveIntensity: 0.25 }} />
        <Part shape={['halfDisc', 1.35, 32]} color={t.violet} at={[0, 0.1, 0]} surface={PORTAL_FACE} shadow="none" />
    </>;
}
