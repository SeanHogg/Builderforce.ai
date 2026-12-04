// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { CanvasPhase } from '@/lib/canvasPhases';
import { StudioPopover } from '../chrome/StudioPopover';
import { useCanvasPhase } from './CanvasPhaseContext';
import { CanvasPhasePath, phasePathKind } from './CanvasPhasePath';

/**
 * The path card, folded into a badge beside the stepper: a count of what the phase is
 * missing (or an arrow for an offer or advisory). Pressing it opens `CanvasPhasePath`.
 */
export function PhaseNextStep() {
  const t = useTranslations('creationCanvas.phasePath');
  const tn = useTranslations('nav');
  const phaseValue = useCanvasPhase();
  // "Stay" on an offer folds the badge away for that phase, as it did the inline card.
  const [dismissedIn, setDismissedIn] = useState<CanvasPhase | null>(null);
  if (!phaseValue) return null;
  const { phase, current, readiness } = phaseValue;
  const kind = phasePathKind(phase, current, readiness);
  if (!kind || (kind === 'offer' && dismissedIn === phase)) return null;
  const missing = kind === 'missing';
  return (
    <StudioPopover
      key={phase}
      tone="next"
      label={missing ? t('kicker', { phase: tn(`stage.${phase}` as 'stage.idea'), count: current.missing.length }) : t('badgeNext')}
      trigger={missing ? current.missing.length : '→'}
    >
      {(close) => <CanvasPhasePath onStay={() => { close(); setDismissedIn(phase); }} />}
    </StudioPopover>
  );
}
