/**
 * The environments (the app's deploy stages): three platforms rising left to right — development, staging, production —
 * each carrying a server block with its status light (yellow, blue, green), joined by sloped steel rails so a build
 * reads as climbing from one stage to the next. An agent here brightens the status lights.
 */

import { Part, Repeat } from './parts';
import type { Triple } from './landmarkSites';
import type { LandmarkTones } from './landmarkTones';
import type { LandmarkProps } from './types';

export interface EnvironmentStage {
    name: 'development' | 'staging' | 'production';
    /** The platform's centre along the row. */
    x: number;
    /** The platform's height (its top, the server's floor). */
    height: number;
    /** The status light's tone. */
    light: keyof Pick<LandmarkTones, 'yellow' | 'blue' | 'green'>;
}

/** The platforms' square side, mockup units. */
export const PLATFORM_SIDE = 1.4;
export const STAGES: readonly EnvironmentStage[] = [
    { name: 'development', x: -2, height: 0.5, light: 'yellow' },
    { name: 'staging', x: 0, height: 1, light: 'blue' },
    { name: 'production', x: 2, height: 1.5, light: 'green' },
];
export const SERVER = { width: 0.9, height: 0.8, depth: 0.9 } as const;
/** The ground pad under the row. */
export const PAD = { width: 6, height: 0.06, depth: 2.4 } as const;
/** The rails' two tracks either side of the row's centre line. */
export const RAIL_TRACKS = [-0.35, 0.35] as const;
const RAIL_THICKNESS = 0.06;

export const SERVERS: readonly Triple[] = STAGES.map((s) => [s.x, s.height + SERVER.height / 2, 0]);
export const LIGHTS: readonly Triple[] = STAGES.map((s) => [s.x, s.height + SERVER.height * 0.75, SERVER.depth / 2 + 0.03]);

export interface Rail {
    at: Triple;
    length: number;
    /** The slope, radians about z. */
    pitch: number;
}

/** A rail from each platform's right edge to the next one's left edge, on both tracks. */
export const RAILS: readonly Rail[] = STAGES.slice(1).flatMap((to, i) => {
    const from = STAGES[i];
    const x0 = from.x + PLATFORM_SIDE / 2, x1 = to.x - PLATFORM_SIDE / 2;
    const dx = x1 - x0, dy = to.height - from.height;
    return RAIL_TRACKS.map((z): Rail => ({
        at: [(x0 + x1) / 2, (from.height + to.height) / 2, z],
        length: Math.hypot(dx, dy),
        pitch: Math.atan2(dy, dx),
    }));
});

/** The tallest point: the highest platform plus its server. */
export const TOP_HEIGHT = Math.max(...STAGES.map((s) => s.height)) + SERVER.height;

export function EnvironmentStages({ tones: t, busy }: LandmarkProps) {
    const glow = busy ? 1.4 : 0.7;
    return <>
        <Part shape={['box', PAD.width, PAD.height, PAD.depth]} color={t.pad} at={[0, PAD.height / 2, 0]} shadow="receive" />
        {STAGES.map((s) => (
            <Part key={s.name} shape={['box', PLATFORM_SIDE, s.height, PLATFORM_SIDE]} color={t.trim} at={[s.x, s.height / 2, 0]} />
        ))}
        <Repeat shape={['box', SERVER.width, SERVER.height, SERVER.depth]} color={t.cabinet} at={SERVERS} />
        {STAGES.map((s, i) => (
            <Part key={s.name} shape={['box', 0.55, 0.1, 0.05]} color={t[s.light]} at={LIGHTS[i]}
                surface={{ emissive: t[s.light], emissiveIntensity: glow }} shadow="none" />
        ))}
        {RAILS.map((r, i) => (
            <Part key={i} shape={['box', r.length, RAIL_THICKNESS, RAIL_THICKNESS]} color={t.steel} at={r.at} rotation={[0, 0, r.pitch]} />
        ))}
    </>;
}
