// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { AnchoredPopover } from '@/components/ui/AnchoredPopover';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { useMenuFocus } from '@/components/ui/useMenuFocus';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasDrawingSlice, useCanvasGraph } from '../canvasBoardSlices';
import { STREET_NAME_MAX, streetBetween, streetOf, type Street } from './streets';
import styles from './worldToolsMenu.module.css';

/** What is typed is kept until it is saved: remade (by its key) only for another street, or when somebody else renames this one. */
function StreetForm({ street, onClose }: { street: Street; onClose: () => void }) {
  const t = useTranslations('creationCanvas.street');
  const { renameConnection, reverseConnection, removeConnection } = useCanvasActionGroup('interaction');
  const [name, setName] = useState(street.name);
  const field = useId();
  /** Refused, it stays open with what was typed; the board's notice says why. */
  const closeUnlessRefused = (done: boolean) => { if (done !== false) onClose(); };
  const save = (event: FormEvent) => {
    event.preventDefault();
    closeUnlessRefused(street.wayOut || renameConnection(street.id, name));
  };
  return <form className={styles.streetForm} onSubmit={save}>
    <p className={styles.streetEnds}>{t('between', { from: street.from, to: street.to })}</p>
    <TextField id={field} label={t('name')} value={name} maxLength={STREET_NAME_MAX} readOnly={street.wayOut} hint={street.wayOut ? t('wayOut', { from: street.from }) : undefined} onChange={(event) => setName(event.target.value)} />
    <div className={styles.streetActions}>
      {!street.wayOut && <Button type="submit" size="lg" variant="primary">{t('save')}</Button>}
      {street.reversible && <Button size="lg" type="button" onClick={() => reverseConnection(street.id)}>{t('reverse')}</Button>}
      <Button size="lg" type="button" variant="danger" onClick={() => closeUnlessRefused(removeConnection(street.id))}>{t('disconnect')}</Button>
    </div>
  </form>;
}

/**
 * THE DETAILS OF A STREET, the connection between two objects: which two, its name, the other way round, and taking it away. They open
 * at the bar's Connect when two are connected, and when two that are connected already are chosen. They go when the connection goes,
 * and with the button they stand at (`shown`).
 */
export function WorldStreetMenu({ shown, anchorRef }: { shown: boolean; anchorRef: RefObject<HTMLButtonElement | null> }) {
  const t = useTranslations('creationCanvas.street');
  const { nodes, edges } = useCanvasGraph();
  const { street: pair, setStreet } = useCanvasDrawingSlice();
  const layer = useRef<HTMLDivElement | null>(null);
  const street = useMemo(() => {
    const edge = pair && shown ? streetBetween(edges, pair.one, pair.other) : undefined;
    return edge ? streetOf(edge, nodes) : null;
  }, [edges, nodes, pair, shown]);
  const close = useCallback(() => setStreet(null), [setStreet]);
  const gone = Boolean(pair) && !street;
  useEffect(() => { if (gone) close(); }, [close, gone]);
  useMenuFocus(street !== null, layer, anchorRef, 'input', close);
  if (!street) return null;
  return <AnchoredPopover open anchorRef={anchorRef} layerRef={layer} onDismiss={close} placement="above" align="end"
    role="dialog" aria-label={t('title')} className={`${styles.menu} ${styles.street}`} data-testid="world-street-menu">
    <span className={styles.heading}>{t('title')}</span>
    <StreetForm key={`${street.id}:${street.name}`} street={street} onClose={close} />
  </AnchoredPopover>;
}
