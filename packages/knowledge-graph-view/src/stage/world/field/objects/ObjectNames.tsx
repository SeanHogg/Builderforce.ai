/**
 * The objects' names (the design's `townTag`): each stands at the front edge of its platform with a dot in the object's colour, while
 * the object is large enough on the screen to be read. A name that would cover another one, or a sign of the World, waits until there
 * is room, the selected objects' first. A hidden object's is as faint as the object. They are read, never pressed: what opens an object
 * is its badge, which says the same name to a screen reader.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useThree } from '@react-three/fiber';
import { U } from '../../../../compute/tasks/placement/levelGeometry';
import { worldCssVar } from '../../../../scene/themeColors';
import type { StageBus } from '../../../anchor/stageBus';
import { useOverlayRoot } from '../../../interaction/overlayRoot';
import { useStageFrame } from '../../../interaction/project';
import { sizeWatch } from '../../../sizeWatch';
import type { PlacedSign } from '../../signs/keepOnStage';
import { placedSignsOf } from '../../signs/placedSigns';
import { applySignWrites, SignSizes, type SignWrite } from '../../signs/signFrame';
import { faintly } from '../faint';
import type { FieldObject } from '../fieldObjects';
import { previewRect, type FieldPreview } from '../fieldPreview';
import { lookOf } from './objectLooks';
import './objectNames.css';

/** An object narrower than this on the screen carries no name (px): the design's own distance. */
const READABLE_PX = 56;
/** More names than this at once are a wall of text. */
export const MOST_NAMES = 60;
const GAP = 4;

interface NamesProps { bus: StageBus; objects: readonly FieldObject[]; selected: readonly string[]; preview: FieldPreview }

const covers = (signs: readonly PlacedSign[], x: number, y: number, half: number, h: number): boolean =>
    signs.some((sign) => Math.abs(sign.x - x) < sign.half + half && y > sign.y - sign.h && y - h < sign.y);

export function ObjectNameTags({ bus, objects, selected, preview }: NamesProps) {
    const els = useRef(new Map<string, HTMLElement>());
    const [sizes] = useState(() => new SignSizes());
    const [watch] = useState(() => sizeWatch((changed) => { for (const el of changed) sizes.invalidate(el); bus.invalidate(); }));
    const [frame] = useState(() => ({ xy: new Float64Array(2), placed: [] as PlacedSign[], writes: [] as SignWrite[] }));
    useEffect(() => () => watch.stop(), [watch]);
    useLayoutEffect(() => {
        const live = [...els.current.values()];
        sizes.refresh(live);
        watch.watch(live);
    }, [objects, sizes, watch]);
    const picked = useMemo(() => new Set(selected), [selected]);
    const inTurn = useMemo(() => [...objects].sort((a, b) => Number(picked.has(b.row.id)) - Number(picked.has(a.row.id))), [objects, picked]);
    useStageFrame(bus, (projector) => {
        const { xy, placed, writes } = frame, { width, height, pxPerWorld } = projector;
        placed.length = 0;
        // Clear of the towns' and places' signs, which stand first.
        for (const sign of placedSignsOf(bus)) placed.push(sign);
        const most = placed.length + MOST_NAMES;
        let count = 0;
        for (const { row: { id }, at } of inTurn) {
            const el = els.current.get(id);
            if (!el) continue;
            const rect = previewRect(id, at, preview.state), write = writes[count] ??= { el, hidden: true };
            count += 1;
            write.el = el; write.hidden = true; write.at = null;
            if (placed.length >= most || rect.width * U * pxPerWorld < READABLE_PX) continue;
            if (!projector.project(rect.x * U, 0, (rect.z + rect.depth / 2) * U, xy)) continue;
            const x = xy[0]!, size = sizes.get(el), half = size.width / 2 + GAP, y = xy[1]! + size.height;
            if (x < 0 || x > width || y - size.height < 0 || y > height || covers(placed, x, y, half, size.height + GAP)) continue;
            placed.push({ x, y, h: size.height + GAP, half });
            write.hidden = false; write.at = { x, y };
        }
        writes.length = count;
        if (applySignWrites(writes, sizes)) bus.invalidate();
    });
    return <div className="aw-object-names" aria-hidden="true">{objects.map(({ row: { id, title }, at }) => <span key={id} className="aw-object-name" data-name-of={id} data-selected={picked.has(id) ? '' : undefined} hidden
        style={{ '--object-tone': worldCssVar(lookOf(at.kind).tone), opacity: faintly(at) } as CSSProperties} ref={(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}>
        <i /><b>{at.locked ? `◆ ${title}` : title}</b></span>)}</div>;
}

export function ObjectNames(props: NamesProps) {
    const host = useThree(({ gl }) => gl.domElement.parentElement);
    useOverlayRoot(host, <ObjectNameTags {...props} />);
    return null;
}
