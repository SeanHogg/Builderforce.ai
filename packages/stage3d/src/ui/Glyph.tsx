import type { ReactNode } from 'react';

/** One 16px icon box, a 1.6 round stroke, `currentColor`: a glyph follows its button's text colour in both themes and is decorative (`aria-hidden`). */
export function Glyph({ children }: { children: ReactNode }) {
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ display: 'block', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' }}>
            {children}
        </svg>
    );
}
