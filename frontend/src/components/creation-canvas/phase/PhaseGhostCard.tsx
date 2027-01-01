// No 'use client' directive: rendered only inside `CreationCanvas`, which declares it.
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { boardRectToGround, type WorldSign } from '@builderforce/knowledge-graph-view';
import { GHOST_CARD_HEIGHT, GHOST_CARD_WIDTH, ghostPosition, phaseFirstKind, phaseFocusOf } from '@/lib/canvasPhaseLens';
import { usePhoneViewport } from '@/lib/usePhoneViewport';
import type { CreationObjectKind } from '../types';
import type { CreationFlowNode } from '../CreationNode';
import { useBoardPlace } from '../worldBoard/boardPlace';
import { useCanvasPhase, useLetBrain } from './CanvasPhaseContext';
import shellStyles from '../CreationCanvas.module.css';
import styles from '../styles/phase.module.css';
import surfacesStyles from '../styles/surfaces.module.css';

/**
 * THE GHOST CARD — where the phase's first object would go, drawn before it exists.
 *
 * A phase with nothing of its own on the board used to look exactly like a phase that had not been chosen. The ghost stands on the
 * ground beside everything there (`ghostPosition`) and offers the two ways to fill it: have Brain do it, or add the phase's first
 * kind by hand. In an UNREADY phase it names what is missing instead.
 *
 * It is not a node: a fake node would reach autosave, presence and undo. The World keeps the spot (`WorldEditing.sign`) and this
 * draws the card into it, so nothing here can write the board except the real add path.
 *
 * No spot while the lens is off, on a phone (the path card covers it there), or once any card the phase brings forward exists.
 */
export function usePhaseGhost(nodes: readonly CreationFlowNode[]): { sign: WorldSign | null; card: ReactNode } {
  const phaseValue = useCanvasPhase();
  const phone = usePhoneViewport();
  const { origin } = useBoardPlace();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const phase = phaseValue?.focusEnabled && !phone ? phaseValue.phase : null;
  // Keyed on the spot, not on `nodes`: an edit that moves nothing leaves the sign as it is.
  const spot = phase && !nodes.some((node) => phaseFocusOf(node.data.kind, phase) === 'in') ? ghostPosition(nodes) : null;
  const key = spot && `${spot.x}|${spot.y}`;
  const sign = useMemo<WorldSign | null>(() => {
    if (!key) return null;
    const [x, y] = key.split('|').map(Number) as [number, number];
    const at = boardRectToGround({ x, y, width: GHOST_CARD_WIDTH, height: GHOST_CARD_HEIGHT }, origin);
    return { x: at.x, z: at.z, width: at.width, slot: setSlot };
  }, [key, origin]);
  // The spot can be in a World that is not inside the canvas's shell, so the card brings the canvas's palette with it.
  return { sign, card: sign && slot && phase ? createPortal(<div className={shellStyles.canvasPortal} data-phase={phase} style={{ display: 'contents' }}><PhaseGhostCard /></div>, slot) : null };
}

export function PhaseGhostCard() {
  const t = useTranslations('creationCanvas');
  const tn = useTranslations('nav');
  const phaseValue = useCanvasPhase();
  const letBrain = useLetBrain();
  if (!phaseValue || !letBrain) return null;
  const { phase, current, appendAtCenter } = phaseValue;
  const stage = (id: string) => tn(`stage.${id}` as 'stage.idea');
  const missing = current.missing[0];
  const kind = phaseFirstKind(phase);

  return (
      <aside
        className={styles.phaseGhost}
        data-testid="canvas-phase-ghost"
        data-ready={current.ready ? 'true' : 'false'}
        aria-label={t('phaseGhost.label', { phase: stage(phase) })}
      >
        {missing ? <>
          <span className={styles.phaseGhostKicker}>{t('phaseGhost.needs', { phase: stage(missing.satisfiedIn) })}</span>
          <strong className={styles.phaseGhostTitle}>{t(`phaseGate.${phase}.title` as 'phaseGate.make.title')}</strong>
          <div className={styles.phaseGhostActions}>
            <button type="button" className={surfacesStyles.phasePathButton} data-primary="true" onClick={() => letBrain.runRequirement(missing.id)}>
              {letBrain.requirementLabel(missing.id)}
            </button>
          </div>
        </> : <>
          <span className={styles.phaseGhostKicker}>{t('phaseGhost.empty')}</span>
          <strong className={styles.phaseGhostTitle}>{t('phaseGhost.title', { phase: stage(phase) })}</strong>
          <div className={styles.phaseGhostActions}>
            <button type="button" className={surfacesStyles.phasePathButton} data-primary="true" onClick={letBrain.runPhase}>
              {letBrain.phaseLabel}
            </button>
            {appendAtCenter && <button type="button" className={surfacesStyles.phasePathButton} onClick={() => appendAtCenter(kind as CreationObjectKind)}>
              {t('phaseGhost.add', { kind: t(`object.${kind}` as 'object.idea') })}
            </button>}
          </div>
        </>}
      </aside>
  );
}
