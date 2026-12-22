/**
 * The world HUD's ONE pick-one ▾ menu (mockup M:599, 3520-3537: Colour and Height): a trigger reading "{what}: {current}",
 * and a menu with a heading over the choices, each with an optional note, the current one marked. Data-driven: the
 * caller hands the words and the options; Colour (`colourChoices`) and Height (`heightChoices`) are two calls of it.
 */

import { MenuItem, PopMenu } from '../viewSpec/PopMenu';

export interface Choice<T extends string> { id: T; label: string; note?: string | undefined }

export interface ChoiceMenuProps<T extends string> {
    /** Names its class (`aw-{name}`) and test ids (`kg-{name}-by`, `kg-{name}-{id}`). */
    name: string;
    /** The menu's accessible name. */
    label: string;
    /** The words over the choices ("Colour by", "A building's height is its"). */
    heading: string;
    /** The trigger's words ("Colour: Risk"). */
    trigger: string;
    options: readonly Choice<T>[];
    current: T | null;
    onPick(id: T): void;
}

export function ChoiceMenu<T extends string>({ name, label, heading, trigger, options, current, onPick }: ChoiceMenuProps<T>) {
    return (
        <PopMenu className={`aw-${name}`} testId={`kg-${name}-by`} label={label} summaryClassName="ds-btn sm"
            summary={<>{trigger} <span aria-hidden="true">▾</span></>}>
            {close => <>
                <h6>{heading}</h6>
                {options.map((o) => (
                    <MenuItem key={o.id} testId={`kg-${name}-${o.id}`} current={o.id === current} note={o.note}
                        onClick={() => { onPick(o.id); close(); }}>{o.label}</MenuItem>
                ))}
            </>}
        </PopMenu>
    );
}
