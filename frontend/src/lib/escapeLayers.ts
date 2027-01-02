// No `'use client'` directive: exports a hook and a store, not a component (the `domainExtras.tsx` rule).

import { useEffect, useRef } from 'react';
import { pushEscapeLayer, type EscapeLayerKind } from '@builderforce/stage3d/pure';

/**
 * ONE Escape stack for everything that closes on Escape: a slide-out panel, a confirm
 * modal, the section tour, the account menu — and the shared packages the app hosts (the
 * Agent World's full-screen object panel). Each open layer registers; the keydown goes
 * to the TOPMOST one only, so one press peels exactly one layer.
 *
 * The stack itself is DOM-only and lives in `@builderforce/stage3d/pure`
 * (`dom/escapeLayers.ts`), so a package layer and a web layer are on the SAME stack;
 * this module adds the React hook.
 */
export { pushEscapeLayer };

/**
 * While `active`, this surface is an Escape layer: it receives Escape when it is the
 * topmost open one. `onEscape` is held in a ref so a re-rendering parent (an inline
 * arrow) does not re-enter the stack and jump above a layer opened after it. `kind`: what sort
 * of layer it is (`EscapeLayerKind`); absent ⇒ it covers what is under it.
 */
export function useEscapeLayer(active: boolean, onEscape: () => void, kind?: EscapeLayerKind): void {
  const handler = useRef(onEscape);
  useEffect(() => { handler.current = onEscape; }, [onEscape]);

  useEffect(() => {
    if (!active) return undefined;
    return pushEscapeLayer(() => handler.current(), kind);
  }, [active, kind]);
}
