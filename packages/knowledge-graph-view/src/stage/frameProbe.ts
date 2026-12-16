/**
 * What the first drawn frame of a placement looked like, for the render trace (`frame drawn`): the scene fog's band and
 * whatever DOM element sits on top of the canvas's centre. A world that draws but shows only the background is either all
 * fog (the band closer than the camera) or covered (an opaque layer over the canvas); this tells the two apart from one
 * copied diagnostics report.
 */

interface FogLike { near: number; far: number }

/** `fog=near..far` (world units, rounded), or `fog=none`. */
export function fogProbe(fog: FogLike | null | undefined): string {
    if (!fog || typeof fog.near !== 'number' || typeof fog.far !== 'number') return 'fog=none';
    return `fog=${Math.round(fog.near)}..${Math.round(fog.far)}`;
}

/** `top=canvas` when the canvas (or something inside it) is topmost at its centre, else the covering element's tag and classes. */
export function coverProbe(canvas: HTMLElement, at: (x: number, y: number) => Element | null): string {
    const box = canvas.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return 'top=unsized';
    const top = at(box.left + box.width / 2, box.top + box.height / 2);
    if (!top) return 'top=none';
    if (top === canvas || canvas.contains(top)) return 'top=canvas';
    const classes = typeof top.className === 'string' && top.className ? '.' + top.className.trim().split(/\s+/).join('.') : '';
    return `top=${top.tagName.toLowerCase()}${classes}`;
}
