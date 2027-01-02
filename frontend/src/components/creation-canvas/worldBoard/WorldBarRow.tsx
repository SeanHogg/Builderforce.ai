// No 'use client' directive: rendered only inside the `CreationCanvas` and World page client boundaries.
import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { IconBar, type IconBarItem } from '@builderforce/design-system/react';
import { observeResizeOnAnimationFrame } from '@/lib/observeResize';
import look from './worldBarLook.module.css';
import styles from './worldObjectBar.module.css';

/** The mockup's order. Each item stands at its id's place here, whatever order the row makes them in. */
const ORDER = ['build', 'add', 'systems', 'map', 'connect', 'menu', 'agents', 'views', 'undo', 'redo'];
/** A phone keeps the first five of these in sight at 360 px, and the row scrolls to the rest. `tools` is the way to what is folded. */
const PHONE_ORDER = ['add', 'menu', 'undo', 'redo', 'tools', 'build', 'systems', 'map', 'connect', 'agents', 'views'];

/** The timeline's real height while it is out, on the shell (`--world-foot`): a recorded time adds rows, and they wrap. */
function useTimelineHeight(bar: RefObject<HTMLElement | null>, out: boolean) {
  const [timeline, setTimeline] = useState<HTMLElement | null>(null);
  // Looked up at every render: the one World goes from page to page, and may come after its bar.
  useLayoutEffect(() => {
    const now = out ? bar.current?.closest('[data-canvas-shell]')?.querySelector<HTMLElement>('.aw-timeline') ?? null : null;
    if (now !== timeline) setTimeline(now);
  });
  useLayoutEffect(() => {
    const shell = timeline?.closest<HTMLElement>('[data-canvas-shell]');
    if (!shell || !timeline) return undefined;
    const publish = () => shell.style.setProperty('--world-foot', `${timeline.offsetHeight}px`);
    publish();
    const stop = observeResizeOnAnimationFrame(timeline, publish);
    return () => { stop(); shell.style.removeProperty('--world-foot'); };
  }, [timeline]);
}

interface WorldBarRowProps {
  rowRef: RefObject<HTMLDivElement | null>;
  items: readonly IconBarItem[];
  /** The item whose menu is open. */
  value: string | null;
  /** A phone's page: one more icon brings out the questions and the timeline, folded so the World has their rows (`data-tools`). */
  folds: boolean;
  /** The host draws the World and places this bar in it. */
  hosted?: boolean;
  /** What hangs on the bar's buttons. */
  children?: ReactNode;
}

/** THE BAR OVER THE WORLD'S GROUND as it is drawn, in a session (`WorldObjectBar`) and over the whole World (`WholeWorldBar`). */
export function WorldBarRow({ rowRef, items, value, folds, hosted = false, children }: WorldBarRowProps) {
  const t = useTranslations('creationCanvas');
  const [toolsOut, setToolsOut] = useState(false);
  useTimelineHeight(rowRef, !hosted && (!folds || toolsOut));
  const all: IconBarItem[] = [
    ...items,
    ...(folds ? [{ id: 'tools', label: t('worldBar.tools'), icon: 'menu', pressed: toolsOut, run: () => setToolsOut((out) => !out), data: { 'data-testid': 'world-tools' } }] : []),
  ];
  const order = folds ? PHONE_ORDER : ORDER;
  return <div ref={rowRef} className={`${look.look} ${hosted ? look.hosted : `${look.web} ${styles.bar}`}`} data-tools={folds ? (toolsOut ? 'open' : 'folded') : undefined} data-testid="world-object-bar" data-tour="creation-object-palette">
    {/* ONE row, so one Tab stop and the arrow keys reach every icon in it. */}
    <IconBar label={t('worldBar.label')} mode="actions" value={value} items={all.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))} />
    {children}
  </div>;
}
