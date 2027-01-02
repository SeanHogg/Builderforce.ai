/**
 * The stretch of ground the World's camera was last sent to lean over, and where that flight comes to rest. While nobody took the
 * camera since, this is what decides the view: it is flown again when the stage gets another size or a panel opens beside it
 * (`useWholeView`), and it is nobody's own view to keep (`useSettledView`). One record per stage.
 */

import { rigOf } from '@builderforce/stage3d/kit';
import type { StageBus } from '../../anchor/stageBus';
import type { Overview, WholeGround } from './overview';

/** World units and degrees: where an orbit rests. */
interface Landing { tx: number; tz: number; yaw: number; pitch: number; distance: number }

export interface Survey {
    ground: WholeGround;
    viewOver: (ground: WholeGround, stage: { width: number; height: number }, panelShare?: number) => Overview;
    /** What it was worked out for. */
    width: number;
    height: number;
    share: number;
    /** Null: the stage was not there or had no size yet, so the flight still has to be made. */
    landing: Landing | null;
}

const surveys = new WeakMap<StageBus, Survey>();

export const noteSurvey = (bus: StageBus, survey: Survey): void => { surveys.set(bus, survey); };
export const forgetSurvey = (bus: StageBus): void => { surveys.delete(bus); };

/** A camera this near to the landing (a share of its distance, and degrees) is at it. */
const NEAR = 1e-3, TURNED = 0.1;

/** The survey the camera is at, on its way to or still has to make; null once anything else moved the camera. */
export function surveyNow(bus: StageBus): Survey | null {
    const survey = surveys.get(bus), landing = survey?.landing;
    if (!survey || !landing) return survey ?? null;
    const rests = rigOf(bus)?.resting;
    if (!rests) return null;
    const near = landing.distance * NEAR;
    const there = Math.hypot(rests.tx - landing.tx, rests.tz - landing.tz) <= near && Math.abs(rests.distance - landing.distance) <= near
        && Math.abs(rests.yaw - landing.yaw) <= TURNED && Math.abs(rests.pitch - landing.pitch) <= TURNED;
    return there ? survey : null;
}

/**
 * Which session a World shows, and whether the person came to it in that World: from the whole of it or from another session. One
 * record per World shell, as its figures have (`WorldFiguresContext`): entering a project's session swaps the empty lot's stage for
 * the city's, and the person came in all the same. A stage without a shell is its own.
 */
const shown = new WeakMap<object, { entered: string | null; arrived: boolean }>();
const shells = new WeakMap<StageBus, object>();

export function noteEntered(bus: StageBus, entered: string | null, shell: object = bus): void {
    shells.set(bus, shell);
    const before = shown.get(shell);
    if (!before || before.entered !== entered) shown.set(shell, { entered, arrived: before !== undefined && entered !== null });
}
export const arrivedOnStage = (bus: StageBus): boolean => shown.get(shells.get(bus) ?? bus)?.arrived ?? false;
