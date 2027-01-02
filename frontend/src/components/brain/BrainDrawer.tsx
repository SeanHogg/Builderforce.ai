import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { useModalDismiss } from '@/hooks/useModalDismiss';
import { useWorldBrainPlace } from '@/lib/brain/worldBrainPlace';
import { useEscapeLayer } from '@/lib/escapeLayers';
import styles from './brainDrawer.module.css';

interface BrainDrawerProps { onClose: () => void; children: ReactNode }

/** Over a page: a modal drawer. The page is dimmed and does not scroll behind it. */
function ModalBrainDrawer({ onClose, children }: BrainDrawerProps) {
  const label = useTranslations('brainLauncher')('title');
  useModalDismiss(true, onClose);
  return <>
    <div role="presentation" aria-hidden onClick={onClose} className={styles.backdrop} />
    <div role="dialog" aria-modal="true" aria-label={label} className={`${styles.drawer} ${styles.modal}`}>{children}</div>
  </>;
}

/** Over the whole World: a panel under the header, at the side its Brain button is on. The World beside it stays in use. */
function WorldBrainDrawer({ onClose, children }: BrainDrawerProps) {
  const label = useTranslations('brainLauncher')('title');
  const place = useWorldBrainPlace();
  useEscapeLayer(place !== null, onClose, 'beside');
  return place && createPortal(<aside aria-label={label} className={`${styles.drawer} ${styles.world}`}>{children}</aside>, place);
}

/** The drawer the app's one Brain is in, on a page that does not dock it itself. */
export function BrainDrawer({ overWorld, ...drawer }: BrainDrawerProps & { overWorld: boolean }) {
  return overWorld ? <WorldBrainDrawer {...drawer} /> : <ModalBrainDrawer {...drawer} />;
}
