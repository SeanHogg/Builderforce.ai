import { useState } from 'react';

const shown = (value: number): string => String(Math.round(value * 100) / 100);

/**
 * A number a person types. What is typed stays as typed while the field has the focus, so "1" on the way to "12" is not pushed up
 * to the least allowed; every value within the limits is written at once, and leaving the field settles it on the nearest one.
 */
export function NumberField({ label, value, min, max, step, disabled = false, onCommit }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    disabled?: boolean;
    onCommit(value: number): void;
}) {
    const [draft, setDraft] = useState<string | null>(null);
    return <label className="aw-rd-field">
        <span>{label}</span>
        <input type="number" inputMode="decimal" min={min} max={max} step={step} disabled={disabled} value={draft ?? shown(value)}
            onChange={(event) => {
                setDraft(event.target.value);
                const typed = Number.parseFloat(event.target.value);
                if (typed >= min && typed <= max) onCommit(typed);
            }}
            onBlur={() => {
                const typed = Number.parseFloat(draft ?? '');
                setDraft(null);
                if (typed < min || typed > max) onCommit(Math.min(max, Math.max(min, typed)));
            }} />
    </label>;
}
