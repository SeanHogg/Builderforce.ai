/**
 * What the world's renderer can afford, decided ONCE from what the device reports, so the lit world holds 60 fps: one
 * shadow-casting light, a 2048² map (the design's, M:1540) on a capable device, 1024² on a modest one, and no shadows at
 * all on a low-power device, without a graphics card, with Save-Data on, or under reduced motion. Pure: the stage passes the device's numbers in.
 */

import { placementCamera } from '@builderforce/stage3d/kit';
import { drawsInSoftware } from '../../environment';
import { SUN_SHADOW } from '../lighting';
import type { Placement } from '../types';

export interface WorldDevice {
    reducedMotion: boolean;
    /** `navigator.hardwareConcurrency`; absent ⇒ unknown (treated as capable). */
    cores?: number | undefined;
    /** `navigator.deviceMemory`, GiB; absent ⇒ unknown (treated as capable). */
    memoryGb?: number | undefined;
    /** `navigator.connection.saveData`: the person asked for less. */
    saveData?: boolean | undefined;
    /** No graphics card draws here (`drawsInSoftware`). */
    software?: boolean | undefined;
}

export interface WorldQuality {
    shadows: boolean;
    /** The sun's shadow map edge, px (0 with no shadows). */
    shadowMapSize: number;
}

/** What a device can draw: the ONE reading of its numbers, for the shadows here and the scenery (`terrain/sceneryLayout.ts`). */
export function devicePower(device: Omit<WorldDevice, 'reducedMotion'>): 'low' | 'modest' | 'full' {
    const cores = device.cores ?? Infinity, memory = device.memoryGb ?? Infinity;
    if (cores <= 2 || memory < 2 || device.saveData === true || device.software === true) return 'low';
    return cores <= 4 || memory <= 4 ? 'modest' : 'full';
}

export function worldQuality(device: WorldDevice): WorldQuality {
    const power = devicePower(device);
    if (device.reducedMotion || power === 'low') return { shadows: false, shadowMapSize: 0 };
    return { shadows: true, shadowMapSize: power === 'modest' ? SUN_SHADOW.mapSize / 2 : SUN_SHADOW.mapSize };
}

/** The device's own numbers (absent off the browser). */
export function readWorldDevice(reducedMotion: boolean): WorldDevice {
    if (typeof navigator === 'undefined') return { reducedMotion };
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    return { reducedMotion, cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, saveData: nav.connection?.saveData, software: drawsInSoftware() };
}

/** The canvas switches the world level turns on: soft PCF shadows (three r185's PCF is the soft one) and no tone mapping. */
export interface WorldCanvasProps {
    shadows: 'percentage' | false;
    /** NoToneMapping (the design sets none): the token colours land exactly; other views keep the canvas default. */
    flat: boolean;
}

/**
 * The placement is the world level — the city top on a world camera, not a drill, a layer or another view — so the canvas takes
 * the lit world's switches (`worldCanvasProps`) and the scene its fog, ground and shadows. The empty lot (a host with no graph
 * yet) places the same world level, so a fresh session is lit exactly as a reviewed repository. Pure.
 */
export function isWorldLevel(placement: Pick<Placement, 'cacheKey' | 'level'> | null | undefined): boolean {
    return !!placement && placementCamera(placement) === 'world' && placement.level?.level === 'world';
}

export function worldCanvasProps(world: boolean, quality: WorldQuality): WorldCanvasProps {
    return { shadows: world && quality.shadows ? 'percentage' : false, flat: world };
}

/**
 * The stage canvas's WebGL options, one module-level object (the canvas compares it shallowly): MSAA anti-aliasing for
 * the lit meshes (the marks also anti-alias their own caps in the shader), a transparent canvas over the stage
 * background, and no software fallback.
 */
export const STAGE_GL = { antialias: true, alpha: true, failIfMajorPerformanceCaveat: true } as const;

const SHARP = { gl: STAGE_GL } as const;
/** One sample for one pixel: without a graphics card each more is paid by the page. */
const PLAIN = { gl: { ...STAGE_GL, antialias: false }, dpr: 1 } as const;

/** How finely the stage's canvas is drawn on this device. */
export const stageCanvas = ({ software }: Pick<WorldDevice, 'software'>): typeof SHARP | typeof PLAIN => (software ? PLAIN : SHARP);
