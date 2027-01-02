/**
 * THE ONE Escape stack for everything that closes on Escape: a slide-out panel, a confirm modal, the section tour, the
 * account menu, the Agent World's full-screen object panel. Each open layer registers; the keydown goes to the TOPMOST one
 * only, so one press peels exactly one layer. Before this each surface listened on `window` on its own, and Escape on a
 * modal also closed the panel under it (a `defaultPrevented` check only works against listeners that run first).
 *
 * Layers are ordered by when they opened, outermost first. An Escape a control inside has already handled
 * (`preventDefault`, e.g. a native select closing) is not a request to close a layer as well.
 *
 * WHERE A PRESS GOES. A pop-up listens on `document`, so it comes before every layer. The stack listens on `window` from the
 * moment it is loaded, so it comes before what the page does with Escape when nothing is open (the selection, the stage's own
 * pick), which then finds the key taken. Three kinds of layer stand in that order (`EscapeLayerKind`).
 *
 * Lives in `dom/` (DOM only, no React, no three.js) so the web app (`frontend/src/lib/escapeLayers.ts`, which adds the
 * React hook) and the shared packages it hosts push onto the SAME stack: a layer a package opens over a web layer peels first.
 */

/**
 * `over`: it covers what is under it, so it is always first. `mode`: something in hand or switched on (the pen, full screen), put
 * down before anything is deselected. `beside`: a panel that leaves the rest in use, closed when nothing else took the key.
 */
export type EscapeLayerKind = 'over' | 'mode' | 'beside';

interface Layer {
  onEscape: () => void;
  kind: EscapeLayerKind;
}

const layers: Layer[] = [];

const top = (kind: EscapeLayerKind): Layer | undefined => {
  for (let at = layers.length - 1; at >= 0; at--) if (layers[at]!.kind === kind) return layers[at];
  return undefined;
};

function take(event: KeyboardEvent, layer: Layer | undefined): void {
  if (!layer || event.key !== 'Escape' || event.defaultPrevented) return;
  event.preventDefault();
  layer.onEscape();
}

const first = (event: KeyboardEvent): void => take(event, top('over') ?? top('mode'));
/** Registered when such a panel opens, so it comes after what was listening before it. */
const last = (event: KeyboardEvent): void => take(event, top('beside'));

if (typeof window !== 'undefined') window.addEventListener('keydown', first);

/** Something covers the page and takes the next Escape: a listener that runs before the stack leaves the key to it. */
export const escapeLayerOver = (): boolean => top('over') !== undefined;

/** Open a layer on top of the stack; returns the call that closes it. */
export function pushEscapeLayer(onEscape: () => void, kind: EscapeLayerKind = 'over'): () => void {
  const layer: Layer = { onEscape, kind };
  if (kind === 'beside' && !top('beside')) window.addEventListener('keydown', last);
  layers.push(layer);
  return () => {
    const at = layers.indexOf(layer);
    if (at >= 0) layers.splice(at, 1);
    if (kind === 'beside' && !top('beside')) window.removeEventListener('keydown', last);
  };
}
