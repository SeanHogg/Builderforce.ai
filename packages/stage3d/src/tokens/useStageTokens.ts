import { useEffect, useState } from 'react';
import { readTokenColors, sameTokenColors, type TokenColors, type TokenTable } from '@builderforce/design-system/tokens';

/**
 * Token colours for `el`, re-read when the theme flips. Null until the element mounts.
 *
 * `style` stays observed (a host may set the tokens inline on `<html>`), but an inline-style change that moves no
 * token — a modal's `overflow` scroll-lock, a drag cursor — keeps the SAME object, so the canvas and the WebGL
 * materials keyed on it do not repaint. A burst of mutations is coalesced into one read per animation frame.
 * `table` must be a stable (module-level) object.
 */
export function useStageTokens<T extends TokenTable>(el: Element | null, table: T): TokenColors<T> | null {
    const [colors, setColors] = useState<TokenColors<T> | null>(null);
    useEffect(() => {
        if (!el) return undefined;
        const read = () => {
            const next = readTokenColors(el, table);
            setColors((prev) => (sameTokenColors(table, prev, next) ? prev : next));
        };
        const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
        let frame: number | null = null;
        const schedule = () => {
            if (!raf) { read(); return; }
            if (frame !== null) return;
            frame = raf(() => { frame = null; read(); });
        };
        read();
        const observer = new MutationObserver(schedule);
        for (const target of [document.documentElement, document.body]) {
            observer.observe(target, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
        }
        const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
        media?.addEventListener?.('change', schedule);
        return () => {
            observer.disconnect();
            media?.removeEventListener?.('change', schedule);
            if (frame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
        };
    }, [el, table]);
    return colors;
}
