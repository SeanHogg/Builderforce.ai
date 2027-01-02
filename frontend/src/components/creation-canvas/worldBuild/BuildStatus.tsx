// No 'use client' directive: rendered only inside the `CreationCanvas` client boundary.
import { useTranslations } from 'next-intl';
import type { Decoration, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { isFixedPiece } from '@builderforce/knowledge-graph-view';
import { Button } from '@/components/ui/Button';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { changeLayout } from './buildHistory';
import { usePieceName } from './usePieceName';
import { carryHere, pickPiece, useBuildState } from './worldBuildStore';
import styles from './worldBuild.module.css';

const turned = ({ turned: was, ...piece }: Decoration): Decoration => (was ? piece : { ...piece, turned: true });

/** The piece that was clicked, or chosen by name, and what can be done to it. Move takes it in hand, for who does not drag it. */
function PickedPiece({ onGone }: { onGone: () => void }) {
  const t = useTranslations('creationCanvas.worldBuild');
  const { picked } = useBuildState();
  const { layout } = useLayoutState();
  const nameOf = usePieceName();
  if (!picked) return null;
  const { part, id } = picked, own = part === 'decor' ? layout.decor[id] : undefined;
  // Somebody else took it away.
  if (part === 'decor' && !own) return null;
  const done = (patch: WorldLayoutPatch) => {
    pickPiece(null);
    void changeLayout(patch);
    onGone();
  };
  return <>
    <b>{nameOf(picked, own?.kind ?? id.split(':')[0]!)}</b>
    {!(part === 'scenery' && isFixedPiece(id)) && <Button size="sm" type="button" onClick={() => { carryHere({ kind: 'piece', piece: picked }); onGone(); }}>{t('carry')}</Button>}
    {own?.kind === 'path' && <Button size="sm" type="button" onClick={() => done({ decor: { [id]: turned(own) } })}>{t('rotate')}</Button>}
    <Button size="sm" type="button" onClick={() => done(part === 'decor' ? { decor: { [id]: null } } : { scenery: { [id]: { off: true } } })}>{t('remove')}</Button>
  </>;
}

/**
 * THE LINE UNDER BUILD'S MODES: why the last step was not done, else the piece that was clicked, else what the mode is for. While
 * something waits for its spot the ground itself says so, and a session has its own bar: the line then stands under those, and only
 * when it has an answer. `hint`: the mode's. `onGone`: the button that was pressed went with what it was for.
 */
export function BuildStatus({ hint, onGone }: { hint: string; onGone: () => void }) {
  const { mode, paint, carry, picked, said } = useBuildState();
  const under = Boolean(paint || carry) || mode === 'session';
  const text = said ?? (under || picked ? null : hint);
  return <div className={styles.status} data-under={under || undefined} data-problem={said !== null || undefined} data-testid="world-build-status">
    {/* Always there, so that what changes in it is read out. */}
    <span role="status">{text}</span>
    <PickedPiece onGone={onGone} />
  </div>;
}
