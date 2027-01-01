// No 'use client' directive: drawn only in `CanvasComposer`'s leading slot, inside the
// `CreationCanvas` client boundary — the same reason its neighbours state at their tops.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import styles from './styles/composer.module.css';

/**
 * THE "+" IN FRONT OF THE COMPOSER, ON A PHONE.
 *
 * It opens the session's commands that are nowhere else on screen (`CanvasPhoneActions`).
 * While the World's bar is drawn, that bar and its Tools have adding an object and most of
 * the actions, and the sheet holds only the others (Share, full screen). With no such bar,
 * as on a surface drawn on its own, this one 44px button is how every command is reached.
 * It lives in the composer's `leading` slot rather than floating somewhere on the board
 * because a phone has one place a thumb rests, and the composer already owns it.
 *
 * ── WHY `aria-haspopup="dialog"` AND NOT `menu` ──────────────────────────────────
 * What opens is a sheet with a heading, captioned sections and controls inside
 * it — not a list of commands one press deep. Announcing it as a menu would promise
 * arrow-key traversal of a flat list that is not what is there.
 *
 * ── WHY IT IS DRAWN AT EVERY WIDTH AND HIDDEN IN CSS ─────────────────────────────
 * The breakpoint is the stylesheet's to know. Gating the node on a JS media query
 * would make the composer's layout depend on a value that is `false` for the first
 * paint and in every test, which is how a control ends up flickering in on mount.
 */
export interface CanvasActionsTriggerProps {
  open: boolean;
  onToggle: () => void;
}

export function CanvasActionsTrigger({ open, onToggle }: CanvasActionsTriggerProps) {
  const t = useTranslations('creationCanvas');
  const label = open ? t('closeActions') : t('actions');

  return (
    <button
      type="button"
      className={styles.composerActionsTrigger}
      data-testid="canvas-actions-trigger"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label}
      title={label}
      onClick={onToggle}
    ><Icon name={open ? 'chevron-left' : 'add-object'} size={null} /></button>
  );
}
