// No 'use client' directive: rendered only inside the canvas's and the World page's client boundaries.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslations } from 'next-intl';
import { BUILD_MODES, type BuildMode } from '@builderforce/knowledge-graph-view';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useLayoutState } from '@/lib/canvas/useWorldLayout';
import { LandscapeMenu, MoveHereMenu } from './BuildMenus';
import { BuildStatus } from './BuildStatus';
import { leaveBuild, setBuildMode, useBuildState } from './worldBuildStore';
import styles from './worldBuild.module.css';

export interface BuildRowProps {
  /** Whose objects stand on the ground: the open session's, which this person may move or not. Null over the whole World: none do. */
  session: { canEdit: boolean } | null;
  /** The stage of the World that is built on. Keep it between renders. */
  stageOf: () => Element | null;
  /** The button the keyboard goes back to when the row goes. Keep it between renders. */
  backTo: () => HTMLElement | null;
  /** What the row holds besides, before Done. */
  more?: readonly IconBarItem[];
}

const NOTHING_MORE: readonly IconBarItem[] = [];

function Row({ session, backTo, more = NOTHING_MORE }: Omit<BuildRowProps, 'stageOf'>) {
  const t = useTranslations('creationCanvas.worldBuild');
  const { mode } = useBuildState();
  const { canEdit: canLayout } = useLayoutState();
  const row = useRef<HTMLDivElement>(null);
  const landscape = useRef<HTMLButtonElement>(null), move = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<'landscape' | 'move' | null>(null);

  useEffect(() => { row.current?.querySelector<HTMLElement>("[aria-pressed='true']")?.focus({ preventScroll: true }); }, []);
  useLayoutEffect(() => {
    const own = row.current;
    return () => { if (own?.contains(document.activeElement)) backTo()?.focus({ preventScroll: true }); };
  }, [backTo]);

  const toggle = (which: 'landscape' | 'move') => setMenu((now) => (now === which ? null : which));
  const go = (to: BuildMode) => {
    if (to === mode && to === 'landscape') { toggle('landscape'); return; }
    if (to !== mode) setBuildMode(to);
    setMenu(to === 'landscape' ? 'landscape' : null);
  };
  /** Why a mode has nothing to move for this person. */
  const locked: Partial<Record<BuildMode, string>> = {
    ...(!session?.canEdit && { system: session ? t('systemLocked') : t('systemNeedsSession') }), ...(!canLayout && { landscape: t('landscapeLocked') }),
  };
  const hints: Record<BuildMode, string> = {
    object: !session ? t('hintObjectWorld') : canLayout ? t('hintObject') : t('hintObjectOnly'), system: t('hintSystem'), session: t('hintSession'), landscape: t('hintLandscape'),
  };
  const items: IconBarItem[] = [
    ...BUILD_MODES.map((one): IconBarItem => ({
      id: one, label: t(one), pressed: mode === one, disabled: locked[one] !== undefined, title: locked[one] ?? hints[one], run: () => go(one),
      ...(one === 'landscape' && { expands: true, buttonRef: landscape }),
    })),
    { id: 'move', label: t('move'), title: t('moveTitle'), expands: true, buttonRef: move, run: () => toggle('move') },
    ...more,
    { id: 'done', label: t('done'), run: leaveBuild },
  ];
  return <div ref={row} className={`aw-stage-head ${styles.place}`} data-testid="world-build-row">
    <div className={styles.row}><IconBar label={t('row')} mode="actions" value={menu} items={items} /></div>
    <BuildStatus hint={hints[mode]} onGone={() => landscape.current?.focus({ preventScroll: true })} />
    <LandscapeMenu open={menu === 'landscape'} anchorRef={landscape} onClose={() => setMenu(null)} />
    <MoveHereMenu open={menu === 'move'} anchorRef={move} onClose={() => setMenu(null)} />
  </div>;
}

/**
 * BUILD'S ROW OVER THE GROUND, while Build is on (`worldBuildStore`): what a drag moves, the landscape's pieces, "Move here", and Done.
 * It stands at the head of the stage, which is the World's: it is drawn into it, in every host.
 */
export function BuildRow({ stageOf, ...row }: BuildRowProps) {
  const { on } = useBuildState();
  const onScreen = useBoardOnScreen();
  const shown = on && onScreen;
  const [stage, setStage] = useState<Element | null>(null);
  useLayoutEffect(() => { setStage(shown ? stageOf() : null); }, [shown, stageOf]);
  return shown && stage ? createPortal(<Row {...row} />, stage) : null;
}
