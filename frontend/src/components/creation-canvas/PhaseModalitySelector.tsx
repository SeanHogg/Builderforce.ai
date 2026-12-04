// No 'use client' directive, for the reason `CanvasSurfaceSwitcher` and every other
// leaf under `CreationCanvas` state: the client boundary is already declared above it.
import { surfacesForPhase, type CanvasPhase } from '@/lib/canvasPhases';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasSurfaceSwitcher } from './CanvasSurfaceSwitcher';
import { PhaseStepper } from './phase/PhaseStepper';
import styles from './styles/phase.module.css';

/**
 * ONE fused widget: which PHASE of the session's own methodology this is, over which
 * SURFACE reads it — a phase stepper and the (phase-narrowed) modality tabs, in one
 * card rather than two.
 *
 * ── WHY ONE COMPONENT AND NOT TWO CARDS ──────────────────────────────────────────
 * They used to be exactly that: a phase row and `CanvasSurfaceSwitcher` floating as
 * two separate cards stacked in the same corner. Two borders, two shadows and a 4px
 * gap between them read as two unrelated controls that happened to be near each
 * other, when the second is answering a question the first just asked — "given that
 * phase, how do you want to read this session?" A hairline INSIDE one card says that;
 * a gap between two cards says the opposite.
 *
 * ── WHY THE PHASE ROW DRIVES THE SURFACE ROW ─────────────────────────────────────
 * `surfacesForPhase()` (`lib/canvasPhases.ts`) is what narrows the tabs. The narrowing
 * is additive, so pressing a later phase never takes a surface away, only widens the
 * offer. If the surface already open falls outside the new phase's set, the host resets
 * it — this component only reports the phase change, it does not own `surface`.
 *
 * ── READINESS ON EACH STEP ───────────────────────────────────────────────────────
 * Each step says whether the board holds what that phase needs (`useCanvasPhase()` —
 * derived from the board, never stored): a ✓ when the phase's own output exists, a lock
 * when it is not possible yet. The lock is a SIGN, never a gate — pressing an unready
 * phase still switches to it, and the path card then says what is missing. The glyphs
 * are `aria-hidden`; the state is in each step's accessible name.
 *
 * `variant="sheet"` is the phone's reading of the same widget: each step becomes a row
 * with its status line and the surfaces it adds, because a phone sheet has the width for
 * words a floating card does not.
 */
export interface PhaseModalitySelectorProps {
  phase: CanvasPhase;
  onPhaseChange: (phase: CanvasPhase) => void;
  surface: CanvasSurfaceId;
  onSurfaceChange: (surface: CanvasSurfaceId) => void;
  variant?: 'card' | 'sheet';
}

export function PhaseModalitySelector({ phase, onPhaseChange, surface, onSurfaceChange, variant = 'card' }: PhaseModalitySelectorProps) {
  return (
    <div className={styles.phaseModalityGroup} data-variant={variant}>
      <PhaseStepper phase={phase} onPhaseChange={onPhaseChange} variant={variant} />
      <div className={styles.phaseModalityDivider} aria-hidden />
      <CanvasSurfaceSwitcher surface={surface} onChange={onSurfaceChange} variant="header" allowedIds={surfacesForPhase(phase)} />
    </div>
  );
}
