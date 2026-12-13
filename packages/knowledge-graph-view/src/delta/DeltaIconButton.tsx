/**
 * The run-delta card's shared icon-only button. The glyphs it hosts come from the design system's icon registry
 * (`<Icon name>`: resolve, copy, open-details, chevron-right); the button mirrors `quietButton` in `../styles` so it reads as the same control.
 */

import { Icon, type IconName } from '@builderforce/design-system/react';
import type { CSSProperties, ReactNode } from 'react';
import { cssVar } from '../scene/themeColors';
import { quietButton } from '../styles';

const GLYPH_STYLE: CSSProperties = { flex: 'none' };
/** The card header's expand/collapse caret: points right, rotates 90° when open. */
const GLYPH_OPEN_STYLE: CSSProperties = { flex: 'none', transform: 'rotate(90deg)', transition: 'transform 120ms ease' };

/** One 14px glyph from the icon registry, as the delta controls draw it. `open` turns a caret to its expanded pose. */
export function DeltaGlyph({ name, open = false }: { name: IconName; open?: boolean }) {
    return <Icon name={name} size={14} style={open ? GLYPH_OPEN_STYLE : GLYPH_STYLE} />;
}

export interface DeltaIconButtonProps {
    label: string;
    title?: string | undefined;
    onClick?: (() => void) | undefined;
    disabled?: boolean | undefined;
    /** Present on a toggle: sets `aria-expanded`/`data-expanded` so the chevron can rotate. */
    expanded?: boolean | undefined;
    children: ReactNode;
}

/** An accessible icon-only button: the label is the aria-label and (by default) the hover title. */
export function DeltaIconButton({ label, title, onClick, disabled, expanded, children }: DeltaIconButtonProps) {
    const style: CSSProperties = {
        ...quietButton,
        background: 'transparent',
        padding: 4,
        borderRadius: 4,
        border: `1px solid ${cssVar('border')}`,
        color: cssVar('text'),
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        display: 'inline-flex',
        alignItems: 'center',
    };
    return (
        <button type="button" aria-label={label} title={title ?? label} onClick={onClick} disabled={disabled} aria-expanded={expanded} data-expanded={expanded} style={style}>
            {children}
        </button>
    );
}

// Evidence re-verification: busts the verify cache (content-hash key) so the pre-push
// gate re-runs checks against the repaired install instead of replaying a stale record.
