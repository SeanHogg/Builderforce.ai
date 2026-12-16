/**
 * THE ONE Escape stack for everything that closes on Escape: a slide-out panel, a confirm modal, the section tour, the
 * account menu, the Agent World's full-screen object panel. Each open layer registers; the keydown goes to the TOPMOST one
 * only, so one press peels exactly one layer. Before this each surface listened on `window` on its own, and Escape on a
 * modal also closed the panel under it (a `defaultPrevented` check only works against listeners that run first).
 *
 * Layers are ordered by when they opened, outermost first. An Escape a control inside has already handled
 * (`preventDefault`, e.g. a native select closing) is not a request to close a layer as well.
 *
 * Lives in `dom/` (DOM only, no React, no three.js) so the web app (`frontend/src/lib/escapeLayers.ts`, which adds the
 * React hook) and the shared packages it hosts push onto the SAME stack: a layer a package opens over a web layer peels first.
 */

interface Layer {
  onEscape: () => void;
}

const layers: Layer[] = [];

function onKeyDown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const top = layers[layers.length - 1];
  if (!top) return;
  event.preventDefault();
  top.onEscape();
}

/** Open a layer on top of the stack; returns the call that closes it. */
export function pushEscapeLayer(onEscape: () => void): () => void {
  const layer: Layer = { onEscape };
  if (layers.length === 0 && typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown);
  layers.push(layer);
  return () => {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
    if (layers.length === 0 && typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown);
  };
}
