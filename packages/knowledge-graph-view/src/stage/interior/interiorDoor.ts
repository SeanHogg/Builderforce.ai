/**
 * Going inside an object, and out again, by zooming and by double-click. Where the wheel moves one level per gesture (the code
 * city) an object under the pointer takes that gesture; where it zooms freely (the empty lot) it opens once the object fills
 * the view or the camera can come no closer. Inside, zooming out past the whole of it leaves.
 */
import { rigOf, WHEEL_LOCK_MS, WHEEL_STEP_PX, type Projector } from '@builderforce/stage3d/kit';
import type { InteriorDoor } from '../../viewSpec/interior/interiorSource';
import type { StageBus } from '../anchor/stageBus';
import type { Target } from '../interaction/affordances';

/** Wheel travel (px) past the point where the zoom itself has done all it can: about three notches, so it is never a slip. */
export const ZOOM_THROUGH_PX = 240;
/** An object spanning this much of the view's smaller side fills it. */
export const FILLS_VIEW = 0.6;
/** Scales this close are the same camera. */
const SAME = 0.005;

/** How much of the view's smaller side an object's box spans on screen; 0 when any of it is behind the camera. */
export function viewShare(projector: Projector, { min, max }: Pick<Target, 'min' | 'max'>): number {
    const at = new Float64Array(2), x = [Infinity, -Infinity], y = [Infinity, -Infinity];
    for (let corner = 0; corner < 8; corner++) {
        if (!projector.project(corner & 1 ? max[0] : min[0], corner & 2 ? max[1] : min[1], corner & 4 ? max[2] : min[2], at)) return 0;
        x[0] = Math.min(x[0]!, at[0]!); x[1] = Math.max(x[1]!, at[0]!);
        y[0] = Math.min(y[0]!, at[1]!); y[1] = Math.max(y[1]!, at[1]!);
    }
    return Math.max(x[1]! - x[0]!, y[1]! - y[0]!) / Math.max(1, Math.min(projector.width, projector.height));
}

export interface InteriorDoorPorts {
    door: InteriorDoor | undefined;
    objectAt(clientX: number, clientY: number): Target | null;
    walking(): boolean;
}

/** Binds both ways in to the stage's `box`; returns the unbind. `ports` is read at each event, so it always sees the latest. */
export function bindInteriorDoor(box: HTMLElement, canvas: HTMLElement, bus: StageBus, ports: () => InteriorDoorPorts): () => void {
    let through = { to: '', travel: 0 }, scale = NaN, rest = NaN, placement: unknown = null, lockUntil = -Infinity;
    const placeAt = (event: MouseEvent): string | null => {
        const { door, objectAt, walking } = ports();
        if (!door || event.target !== canvas || walking()) return null;
        const under = objectAt(event.clientX, event.clientY);
        return under?.source === 'place' && door.can(under.ref) ? under.ref : null;
    };
    const travelled = (to: string, by: number, needed: number, go: () => void) => {
        through = { to, travel: (through.to === to ? through.travel : 0) + by };
        if (through.travel < needed) return;
        through = { to: '', travel: 0 };
        go();
    };
    const take = (event: WheelEvent) => { event.preventDefault(); event.stopPropagation(); };
    const wheel = (event: WheelEvent) => {
        const { door } = ports(), rig = rigOf(bus);
        if (!door || !rig || event.shiftKey || !event.deltaY) return;
        const before = scale;
        scale = rig.pxPerWorld;
        if (!rig.userMoved || placement !== bus.placement) { rest = scale; placement = bus.placement; }
        const still = Math.abs(scale - before) <= before * SAME;
        if (event.deltaY > 0) {
            if (door.leave && scale <= rest * (1 + SAME)) travelled('out', event.deltaY, ZOOM_THROUGH_PX, door.leave);
            else through = { to: '', travel: 0 };
            return;
        }
        const place = placeAt(event);
        if (!place) { through = { to: '', travel: 0 }; return; }
        // The drill's own floors are there only in the code city, whose wheel is stepped: the object has this gesture, not the code.
        if (bus.selectFloor) {
            take(event);
            if (event.timeStamp >= lockUntil) travelled(place, -event.deltaY, WHEEL_STEP_PX, () => { lockUntil = event.timeStamp + WHEEL_LOCK_MS; door.enter(place); });
            return;
        }
        const under = ports().objectAt(event.clientX, event.clientY);
        if (still || (under && bus.projector && viewShare(bus.projector, under) >= FILLS_VIEW)) travelled(place, -event.deltaY, ZOOM_THROUGH_PX, () => door.enter(place));
        else through = { to: '', travel: 0 };
    };
    const double = (event: MouseEvent) => {
        const place = placeAt(event);
        if (!place) return;
        event.stopPropagation();
        ports().door?.enter(place);
    };
    // Before the camera's own listeners: an object under the pointer answers first.
    box.addEventListener('wheel', wheel, { capture: true, passive: false });
    box.addEventListener('dblclick', double, true);
    return () => {
        box.removeEventListener('wheel', wheel, true);
        box.removeEventListener('dblclick', double, true);
    };
}
