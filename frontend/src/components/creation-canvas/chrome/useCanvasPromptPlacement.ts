// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { effectiveCanvasPromptPlacement, type CanvasPromptPlacement } from '@/lib/canvasPromptPlacement';
import { useOnPreviewPick } from '@/lib/workspace/previewPick';
import type { BrainDockMode } from '../brainDockPreferences';
import type { PromptPlacementControlProps } from './PromptPlacementControl';

/** What decides where THE ONE COMPOSER goes on this render. */
export interface CanvasPromptPlacementInputs {
  /** The embedding host supplies the active surface (and so owns its input). */
  hostOwnsSurface: boolean;
  /** Brain IS the active surface (chat). */
  brainIsSurface: boolean;
  /** The person's stored placement. */
  preference: CanvasPromptPlacement;
  setPreference: (next: CanvasPromptPlacement) => void;
  brainSurfaceOpen: boolean;
  brainPlacement: BrainDockMode;
  /** The placement the active lens forces, or null. */
  lensPlacement: CanvasPromptPlacement | null | undefined;
  /** The first-run question is holding a turn — it is asked IN the composer, so a closed
   *  composer is drawn floating rather than holding the turn behind a question nobody sees. */
  askingMode?: boolean;
  /** A presentation offers no control that moves the prompt. */
  presentMode: boolean;
  /** Draw the Brain panel — docking with it closed has to have somewhere to go. */
  openBrainDock: () => void;
}

export interface CanvasPromptPlacementState {
  /** The Brain panel is drawn as a dock beside the board. */
  brainDockDrawn: boolean;
  placement: CanvasPromptPlacement;
  /** The composer renders as the Brain panel's last row. */
  inBrainPanel: boolean;
  /** The stage toolbar's placement control, or null where the reader cannot move the prompt. */
  control: PromptPlacementControlProps | null;
  /** The Brain panel's moves — each null while a lens pins the prompt where it is. */
  panelMoves: { onUndockPrompt: (() => void) | null; onDockPrompt: (() => void) | null };
}

/**
 * WHERE THE ONE COMPOSER GOES — see `effectiveCanvasPromptPlacement`. Also keeps a
 * pick in the App preview reachable: it lands as a chip in the prompt, so a closed
 * prompt reopens floating — and is drawn floating while the first-run question holds a turn.
 */
export function useCanvasPromptPlacement(inputs: CanvasPromptPlacementInputs): CanvasPromptPlacementState {
  const brainDockDrawn = inputs.brainSurfaceOpen && inputs.brainPlacement === 'docked' && !inputs.brainIsSurface;
  const chosen = effectiveCanvasPromptPlacement({
    hostOwnsSurface: inputs.hostOwnsSurface,
    brainIsSurface: inputs.brainIsSurface,
    preference: inputs.preference,
    brainDockDrawn,
    lensPlacement: inputs.lensPlacement,
  });
  // The first-run question is asked IN the composer: while it holds a turn, a composer the
  // person closed is drawn floating (their stored preference is left as it is), so the
  // entry prompt never waits behind a question nobody can see. A host that owns the
  // surface asks in its own composer.
  const placement = inputs.askingMode && chosen === 'closed' && !inputs.hostOwnsSurface ? 'float' : chosen;
  const { setPreference } = inputs;
  useOnPreviewPick(() => { if (placement === 'closed') setPreference('float'); });
  const movable = !inputs.lensPlacement;
  const choose = (next: CanvasPromptPlacement) => {
    setPreference(next);
    if (next === 'docked') inputs.openBrainDock();
  };
  return {
    brainDockDrawn,
    placement,
    inBrainPanel: placement === 'docked',
    control: movable && !inputs.presentMode && !inputs.brainIsSurface
      ? { value: placement, onChange: choose, dockAvailable: inputs.brainPlacement === 'docked' }
      : null,
    panelMoves: {
      onUndockPrompt: movable ? () => setPreference('float') : null,
      onDockPrompt: movable && !inputs.presentMode && placement === 'float' ? () => setPreference('docked') : null,
    },
  };
}
