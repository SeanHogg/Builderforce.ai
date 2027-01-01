/** The selecting box while it is being pulled; placed straight from the gesture's preview, with no render per move. */

import { useLayoutEffect, useRef } from 'react';
import type { FieldPreview } from './fieldPreview';

export function SelectingBox({ preview }: { preview: FieldPreview }) {
    const el = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const place = () => {
            const box = preview.state.box, node = el.current;
            if (!node) return;
            node.hidden = !box;
            if (box) for (const side of ['left', 'top', 'width', 'height'] as const) node.style[side] = `${box[side]}px`;
        };
        place();
        return preview.subscribe(place);
    }, [preview]);
    return <div ref={el} className="aw-field-box" hidden aria-hidden="true" />;
}
