/** The host's own card standing on the field (`WorldEditing.sign`): a slot over its spot, shown while the spot is large enough to read a card on. */

import { useRef } from 'react';
import type { WorldSign } from '../../../viewSpec/worldEditing';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../anchor/stageBus';
import { screenOf, useStageFrame } from '../../interaction/project';

/** A spot narrower than this on the screen carries no card (px). */
const MIN_SIGN_PX = 120;

export function FieldSign({ bus, sign }: { bus: StageBus; sign: WorldSign }) {
    const el = useRef<HTMLDivElement>(null);
    useStageFrame(bus, (projector) => {
        if (!el.current) return;
        const spot = sign.width * U * projector.pxPerWorld >= MIN_SIGN_PX ? screenOf(projector, [sign.x * U, 0, sign.z * U]) : null;
        el.current.hidden = !spot;
        if (spot) el.current.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px) translate(-50%, -50%)`;
    });
    return <div ref={el} className="aw-field-sign" data-testid="aw-field-sign" hidden><div ref={sign.slot} /></div>;
}
