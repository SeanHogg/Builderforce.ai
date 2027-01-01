/**
 * The open questions on the ground: each object that waits for somebody's answer says so over its far edge, and a press opens the
 * object, where the question is answered. Mounted only while something waits, and it follows the object under a drag.
 */

import { useContext, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { Icon } from '@builderforce/design-system/react';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import { fillTemplate } from '../../../template';
import { AGENT_WORLD_COPY_EN } from '../../../viewSpec/agentWorldCopy';
import { WorldGraphContext } from '../../../viewSpec/worldGraph';
import type { StageBus } from '../../anchor/stageBus';
import type { GroundUse } from '../../interaction/groundUse';
import { useOverlayRoot } from '../../interaction/overlayRoot';
import { screenOf, useStageFrame } from '../../interaction/project';
import type { FieldObject } from './fieldObjects';
import { previewRect, type FieldPreview } from './fieldPreview';
import './field.css';

interface WaitingProps {
    bus: StageBus; waiting: readonly FieldObject[]; preview: FieldPreview; open: (id: string) => void;
    /** A tool is in hand: the questions let the pointer through to the ground. */
    use?: GroundUse | null;
}

export function WaitingBadges({ bus, waiting, preview, open, use, label }: WaitingProps & { label: string }) {
    const els = useRef(new Map<string, HTMLButtonElement>());
    useStageFrame(bus, (projector) => {
        for (const { row: { id }, at } of waiting) {
            const el = els.current.get(id);
            if (!el) continue;
            const { x, z, depth } = previewRect(id, at, preview.state);
            const spot = screenOf(projector, [x * U, 0, (z - depth / 2) * U]);
            el.hidden = !spot;
            if (spot) el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px) translate(-50%, -50%)`;
        }
    });
    return <div className="aw-waiting" data-testid="aw-field-waiting" data-ground-use={use ?? undefined}>{waiting.map(({ row: { id, title }, at }) => {
        const name = fillTemplate(label, { name: title, question: at.waiting });
        return <button key={id} type="button" className="aw-waiting__ask" data-object={id} hidden aria-label={name} title={name} onClick={() => open(id)}
            ref={(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}>
            <Icon name="help" size={16} /><span>{at.waiting}</span>
        </button>;
    })}</div>;
}

export function FieldWaiting(props: WaitingProps) {
    const host = useThree(({ gl }) => gl.domElement.parentElement);
    const copy = useContext(WorldGraphContext)?.copy ?? AGENT_WORLD_COPY_EN;
    useOverlayRoot(host, <WaitingBadges {...props} label={copy.waitingLabel} />);
    return null;
}
