/** A landmark's parts that are data (`FigurePart`), drawn: one mesh each, an instanced one for a part with more than one place. */

import { useMemo } from 'react';
import { DoubleSide, type MeshStandardMaterialParameters } from 'three';
import type { FigurePart } from './figurePart';
import type { LandmarkTones } from './landmarkTones';
import { Part, Repeat } from './parts';

function surfaceOf({ tone, glow, opacity, metalness, roughness, twoSided }: FigurePart, tones: LandmarkTones): MeshStandardMaterialParameters {
    return {
        ...(glow !== undefined && { emissive: tones[tone], emissiveIntensity: glow }),
        ...(opacity !== undefined && { transparent: true, opacity }),
        ...(metalness !== undefined && { metalness }), ...(roughness !== undefined && { roughness }),
        ...(twoSided && { side: DoubleSide }),
    };
}

function Figure({ part, tones }: { part: FigurePart; tones: LandmarkTones }) {
    const { shape, tone, at, yaw, rotation, opacity, shadowless } = part;
    const surface = useMemo(() => surfaceOf(part, tones), [part, tones]), shadow = shadowless || opacity !== undefined ? 'none' : 'both';
    return at.length === 1
        ? <Part shape={shape} color={tones[tone]} at={at[0]!} {...(rotation && { rotation })} surface={surface} shadow={shadow} />
        : <Repeat shape={shape} color={tones[tone]} at={at} {...(yaw && { yaw })} surface={surface} shadow={shadow} />;
}

/** `parts` is a module's constant: its order never changes. */
export const FigureParts = ({ parts, tones }: { parts: readonly FigurePart[]; tones: LandmarkTones }) => <>{parts.map((part, i) => <Figure key={i} part={part} tones={tones} />)}</>;
