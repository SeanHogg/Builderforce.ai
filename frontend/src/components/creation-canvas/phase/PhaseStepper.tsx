// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { Icon, type IconName } from '@/components/ui/Icon';
import { CANVAS_PHASES, surfacesAddedByPhase, type CanvasPhase } from '@/lib/canvasPhases';
import type { CanvasPhaseReadiness } from '@/lib/canvasPhaseReadiness';
import { useCanvasPhase } from './CanvasPhaseContext';
import styles from '../styles/phase.module.css';

export interface PhaseStepperProps {
  phase: CanvasPhase;
  onPhaseChange: (phase: CanvasPhase) => void;
  /** `sheet` gives each step its name, its status line and the surfaces it adds (the phone). */
  variant?: 'card' | 'sheet';
}

type StepState = 'now' | 'done' | 'ready' | 'needs';

const PHASE_ICON: Record<CanvasPhase, IconName> = { idea: 'ideas-surface', make: 'tools', run: 'play', measure: 'insights', reach: 'megaphone' };

function stepState(step: CanvasPhase, phase: CanvasPhase, readiness: CanvasPhaseReadiness | undefined): StepState {
  if (step === phase) return 'now';
  if (!readiness) return 'ready';
  if (readiness.done) return 'done';
  return readiness.ready ? 'ready' : 'needs';
}

/** The arc as a row of steps: each an icon, the one you are in with its name, and a mark saying whether the board holds what it needs. */
export function PhaseStepper({ phase, onPhaseChange, variant = 'card' }: PhaseStepperProps) {
  const t = useTranslations('nav');
  const tc = useTranslations('creationCanvas');
  const phaseValue = useCanvasPhase();
  const sheet = variant === 'sheet';

  const statusOf = (step: CanvasPhase) => {
    const readiness = phaseValue?.readiness.byPhase[step];
    const state = stepState(step, phase, readiness);
    const needs = readiness?.missing[0];
    const label = state === 'needs' && needs
      ? tc('phase.needs', { phase: t(`stage.${needs.satisfiedIn}` as 'stage.idea') })
      : tc(`phase.${state}` as 'phase.ready');
    return { state, readiness, label };
  };

  const item = (step: CanvasPhase): IconBarItem => {
    const { state, readiness, label } = statusOf(step);
    const name = t(`stage.${step}` as 'stage.idea');
    const adds = sheet ? surfacesAddedByPhase(step) : [];
    return {
      id: step,
      label: name,
      name: `${name}, ${label}`,
      title: `${name}, ${label}`,
      icon: PHASE_ICON[step],
      shown: sheet,
      data: { 'data-stage': step, 'data-ready': readiness ? String(readiness.ready) : undefined, 'data-state': state },
      // Pressing an UNREADY phase still switches: the lock is a sign, not a gate.
      run: () => onPhaseChange(step),
      badge: <>
        {readiness?.done && step !== phase && <i className={styles.phaseStepGlyph} aria-hidden><Icon name="check" size={10} /></i>}
        {readiness && !readiness.ready && <i className={styles.phaseStepGlyph} aria-hidden><Icon name="lock" size={10} /></i>}
        {sheet && <small className={styles.phaseStepStatus} aria-hidden>
          {label}
          {adds.length > 0 && ` · ${tc('phase.adds', {
            surfaces: adds.map((id) => tc(`surface.${id}.label` as 'surface.chat.label')).join(', '),
          })}`}
        </small>}
      </>,
    };
  };

  // `manual`: a phase re-reads the whole board, and picking one closes the phone's sheet, so an arrow key only moves focus.
  return <IconBar label={t('journey.label')} className={styles.phaseStepper} orientation={sheet ? 'vertical' : undefined} manual value={phase} items={CANVAS_PHASES.map(item)} />;
}
