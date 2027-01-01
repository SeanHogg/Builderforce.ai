import { useEffect, useState } from 'react';
import { roomSafeUrl } from '@builderforce/creation-canvas-contract';
import type { RoomDesignerLabels } from './roomDesignerTypes';

/**
 * The address of the picture on a piece. What is typed stays as typed until the person leaves the field or presses Enter; only then is
 * it checked, by the contract's ONE rule (`roomSafeUrl`). An address that is not allowed is never written: it stays to be corrected.
 */
export function PictureAddressField({ value, disabled, labels, onCommit }: {
    value: string | undefined;
    disabled: boolean;
    labels: RoomDesignerLabels;
    onCommit(url: string | undefined): void;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    const [refused, setRefused] = useState(false);
    // Another picture was uploaded, or this one removed: what was typed is about neither.
    useEffect(() => { setDraft(null); setRefused(false); }, [value]);
    const settle = () => {
        if (draft === null) return;
        const typed = draft.trim();
        const url = roomSafeUrl(typed);
        if (typed && !url) { setRefused(true); return; }
        setDraft(null);
        setRefused(false);
        if (url !== value) onCommit(url);
    };
    return <>
        <label className="aw-rd-field">
            <span>{labels.image}</span>
            <input type="url" inputMode="url" disabled={disabled} value={draft ?? value ?? ''} placeholder={labels.imagePlaceholder} aria-invalid={refused || undefined}
                onChange={(event) => { setDraft(event.target.value); setRefused(false); }} onBlur={settle}
                onKeyDown={(event) => { if (event.key === 'Enter') settle(); }} />
        </label>
        {refused && <p className="aw-rd-error" role="alert">{labels.imageRefused}</p>}
    </>;
}
