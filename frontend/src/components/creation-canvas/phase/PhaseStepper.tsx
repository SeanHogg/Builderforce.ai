// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { CANVAS_PHASES, surfacesAddedByPhase, type CanvasPhase } from '@/lib/canvasPhases';
import type { CanvasPhaseReadiness } from '@/lib/canvasPhaseReadiness';
import { useCanvasPhase } from './CanvasPhaseContext';
import styles from '../styles/phase.module.css';

export interface PhaseStepperProps {
  phase: CanvasPhase;
  onPhaseChange: (phase: CanvasPhase) => void;
  /** `sheet` gives each step its status line and the surfaces it adds (the phone). */
  variant?: 'card' | 'sheet';
}

type StepState = 'now' | 'done' | 'ready' | 'needs';

function stepState(step: CanvasPhase, phase: CanvasPhase, readiness: CanvasPhaseReadiness | undefined): StepState {
  if (step === phase) return 'now';
  if (!readiness) return 'ready';
  if (readiness.done) return 'done';
  return readiness.ready ? 'ready' : 'needs';
}

function DoneGlyph() {
  return <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.4 6.3l2.3 2.3 4.9-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function LockGlyph() {
  return <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><rect x="2.5" y="5.4" width="7" height="4.8" rx="1.1" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M4.2 5.4V4a1.8 1.8 0 013.6 0v1.4" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>;
}

/** The arc as a row of steps, each saying whether the board holds what it needs. */
export function PhaseStepper({ phase, onPhaseChange, variant = 'card' }: PhaseStepperProps) {
  const t = useTranslations('nav');
  const tc = useTranslations('creationCanvas');
  const phaseValue = useCanvasPhase();

  const statusOf = (step: CanvasPhase) => {
    const readiness = phaseValue?.readiness.byPhase[step];
    const state = stepState(step, phase, readiness);
    const needs = readiness?.missing[0];
    const label = state === 'needs' && needs
      ? tc('phase.needs', { phase: t(`stage.${needs.satisfiedIn}` as 'stage.idea') })
      : tc(`phase.${state}` as 'phase.ready');
    return { state, readiness, label };
  };

  return (
    <div className={styles.phaseStepper} role="tablist" aria-label={t('journey.label')}>
      {CANVAS_PHASES.map((step) => {
        const active = step === phase;
        const { state, readiness, label } = statusOf(step);
        const name = t(`stage.${step}` as 'stage.idea');
        return (
          <button
            key={step}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={`${name}, ${label}`}
            data-stage={step}
            data-ready={readiness ? String(readiness.ready) : undefined}
            data-state={state}
            className={styles.phaseStep}
            // Pressing the phase you are already on is a no-op rather than a reset —
            // unlike a surface, there is no "board" a phase returns you to. Pressing an
            // UNREADY phase still switches: the lock is a sign, not a gate.
            onClick={() => onPhaseChange(step)}
          >
            <span className={styles.phaseStepDot} aria-hidden />
            <span className={styles.phaseStepName}>{name}</span>
            {readiness?.done && !active && <i className={styles.phaseStepGlyph} aria-hidden><DoneGlyph /></i>}
            {readiness && !readiness.ready && <i className={styles.phaseStepGlyph} aria-hidden><LockGlyph /></i>}
            {variant === 'sheet' && <small className={styles.phaseStepStatus} aria-hidden>
              {label}
              {surfacesAddedByPhase(step).length > 0 && ` · ${tc('phase.adds', {
                surfaces: surfacesAddedByPhase(step).map((id) => tc(`surface.${id}.label` as 'surface.chat.label')).join(', '),
              })}`}
            </small>}
          </button>
        );
      })}
    </div>
  );
}
