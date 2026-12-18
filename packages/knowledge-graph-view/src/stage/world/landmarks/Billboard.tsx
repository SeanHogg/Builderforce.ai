/**
 * Paid media (the advertising campaigns): a roadside billboard. Two steel posts on footings carry a framed panel whose
 * face shows a plain ad composition — a coloured band, a round "logo" disc and two text lines (no real brand). A catwalk
 * ledge under the panel holds two lamp heads aimed at the face; the lamps glow, brighter while an agent works here. It
 * holds still (no idle loop), so reduced motion changes nothing.
 */

import { Part, Repeat } from './parts';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';
import type { LandmarkProps } from './types';

/** A single part of the billboard: its shape and where its centre sits (mockup units, ground at y = 0). */
export interface BillboardPart {
    readonly shape: Shape;
    readonly at: Triple;
}

/** The repeated parts: one shape, several places (module constants, so the instance matrices are written once). */
export interface BillboardRepeat {
    readonly shape: Shape;
    readonly at: readonly Triple[];
}

export const POSTS: BillboardRepeat = { shape: ['box', 0.25, 3, 0.25], at: [[-1.6, 1.5, 0], [1.6, 1.5, 0]] };
export const FOOTINGS: BillboardRepeat = { shape: ['cyl', 0.3, 0.35, 0.2, 16], at: [[-1.6, 0.1, 0], [1.6, 0.1, 0]] };
/** The frame behind the face, and the face itself just proud of it. */
export const FRAME: BillboardPart = { shape: ['box', 5.2, 2.4, 0.2], at: [0, 3.4, 0] };
export const FACE: BillboardPart = { shape: ['box', 4.9, 2.1, 0.04], at: [0, 3.4, 0.12] };
/** The ad: a band across the top, a logo disc (a flat cylinder turned to face out) and two text lines. */
export const BAND: BillboardPart = { shape: ['box', 4.9, 0.45, 0.02], at: [0, 4.2, 0.15] };
export const LOGO: BillboardPart = { shape: ['cyl', 0.42, 0.42, 0.04, 24], at: [-1.55, 3.15, 0.16] };
export const LOGO_TURN: Triple = [Math.PI / 2, 0, 0];
export const TEXT_LINES: BillboardRepeat = { shape: ['box', 2.6, 0.18, 0.02], at: [[0.55, 3.45, 0.15], [0.55, 2.95, 0.15]] };
/** The catwalk ledge under the panel, the lamp arms rising from its front edge and the lamp heads on them. */
export const CATWALK: BillboardPart = { shape: ['box', 5, 0.08, 0.7], at: [0, 2.1, 0.45] };
export const LAMP_ARMS: BillboardRepeat = { shape: ['box', 0.05, 0.5, 0.05], at: [[-1.3, 2.39, 0.75], [1.3, 2.39, 0.75]] };
export const LAMPS: BillboardRepeat = { shape: ['box', 0.3, 0.14, 0.22], at: [[-1.3, 2.7, 0.68], [1.3, 2.7, 0.68]] };

/** The lamps' glow at rest and while an agent is at the billboard. */
export const LAMP_GLOW = { idle: 0.6, busy: 1.3 } as const;

export function Billboard({ tones: t, busy }: LandmarkProps) {
    const lampGlow = busy ? LAMP_GLOW.busy : LAMP_GLOW.idle;
    return <>
        <Repeat shape={FOOTINGS.shape} color={t.trim} at={FOOTINGS.at} />
        <Repeat shape={POSTS.shape} color={t.steel} at={POSTS.at} />
        <Part shape={FRAME.shape} color={t.dark} at={FRAME.at} />
        <Part shape={FACE.shape} color={t.white} at={FACE.at} />
        <Part shape={BAND.shape} color={t.orange} at={BAND.at} shadow="none" />
        <Part shape={LOGO.shape} color={t.blue} at={LOGO.at} rotation={LOGO_TURN} shadow="none" />
        <Repeat shape={TEXT_LINES.shape} color={t.trim} at={TEXT_LINES.at} shadow="none" />
        <Part shape={CATWALK.shape} color={t.steel} at={CATWALK.at} />
        <Repeat shape={LAMP_ARMS.shape} color={t.dark} at={LAMP_ARMS.at} />
        <Repeat shape={LAMPS.shape} color={t.yellow} at={LAMPS.at} shadow="none"
            surface={{ emissive: t.yellow, emissiveIntensity: lampGlow }} />
    </>;
}
