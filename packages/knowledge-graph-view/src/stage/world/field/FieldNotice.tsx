/** What the field waits for, said where it is done: the spot for an object (Enter or the button puts it in the middle), or a connection's other end. */

import { useEffect, useRef } from 'react';
import { pushEscapeLayer } from '@builderforce/stage3d/kit';

export function FieldNotice({ text, onPress, onCancel }: { text: string; onPress?: () => void; onCancel: () => void }) {
    const cancel = useRef(onCancel);
    cancel.current = onCancel;
    useEffect(() => pushEscapeLayer(() => cancel.current(), 'mode'), []);
    const button = useRef<HTMLButtonElement>(null);
    useEffect(() => { button.current?.focus({ preventScroll: true }); }, []);
    return onPress
        ? <button ref={button} type="button" className="aw-field-notice" data-testid="aw-field-notice" onClick={onPress}>{text}</button>
        : <div role="status" className="aw-field-notice" data-testid="aw-field-notice">{text}</div>;
}
