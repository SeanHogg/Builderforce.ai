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
}

type StepState = 'now' | 'done' | 'ready' | 'needs';

const PHASE_ICON: Record<CanvasPhase, IconName> = { idea: 'ideas-surface', make: 'tools', run: 'play', measure: 'insights', reach: 'megaphone' };

function stepState(step: CanvasPhase, phase: CanvasPhase, readiness: CanvasPhaseReadiness | undefined): StepState {
  if (step === phase) return 'now';
  if (!readiness) return 'ready';
  if (readiness.done) return 'done';
  return readiness.ready ? 'ready' : 'needs';
}

/** The arc as a list of steps, in the session's details: each its name, a mark and a line saying whether the board holds what it needs, and the surfaces it adds. */
export function PhaseStepper({ phase, onPhaseChange }: PhaseStepperProps) {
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

  const item = (step: CanvasPhase): IconBarItem => {
    const { state, readiness, label } = statusOf(step);
    const name = t(`stage.${step}` as 'stage.idea');
    const adds = surfacesAddedByPhase(step);
    return {
      id: step,
      label: name,
      name: `${name}, ${label}`,
      title: `${name}, ${label}`,
      icon: PHASE_ICON[step],
      shown: true,
      data: { 'data-stage': step, 'data-ready': readiness ? String(readiness.ready) : undefined, 'data-state': state },
      // Pressing an UNREADY phase still switches: the lock is a sign, not a gate.
      run: () => onPhaseChange(step),
      badge: <>
        {readiness?.done && step !== phase && <i className={styles.phaseStepGlyph} aria-hidden><Icon name="check" size={10} /></i>}
        {readiness && !readiness.ready && <i className={styles.phaseStepGlyph} aria-hidden><Icon name="lock" size={10} /></i>}
        <small className={styles.phaseStepStatus} aria-hidden>
          {label}
          {adds.length > 0 && ` · ${tc('phase.adds', {
            surfaces: adds.map((id) => tc(`surface.${id}.label` as 'surface.chat.label')).join(', '),
          })}`}
        </small>
      </>,
    };
  };

  // `manual`: a phase re-reads the whole board, so an arrow key only moves focus.
  return <IconBar label={t('journey.label')} className={styles.phaseStepper} orientation="vertical" manual value={phase} items={CANVAS_PHASES.map(item)} />;
}
