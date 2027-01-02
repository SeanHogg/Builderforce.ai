// No 'use client' directive: rendered only by the app shell, inside its client boundary.
import { useLayoutEffect, useRef, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useWorldStage, type WorldStage } from './worldStage';

/** Under the boards and under the World's header; it takes no room from the page. */
const BASE: CSSProperties = { position: 'absolute', inset: 'var(--aw-header-height, 52px) 0 0', pointerEvents: 'none' };
/** No box of its own: it is there for the events, which reach the board on show from here (the World is drawn outside the board's tree). */
const EVENTS: CSSProperties = { display: 'contents' };

interface WorldStageHostProps {
  /** Whether this route shows the World at all. Where it does not, nothing is drawn and the 3D stage is given back. */
  shown: boolean;
  /** Whose World it is: one held between two sessions is not kept for somebody else. */
  whose: string | null;
}

/** Draws the shell's ONE World (`worldStage.tsx`). Its place in the tree never changes, so the World goes on while pages and boards come and go. */
export function WorldStageHost(props: WorldStageHostProps) {
  const stage = useWorldStage();
  return stage ? <Host stage={stage} {...props} /> : null;
}

function Host({ stage, shown, whose }: WorldStageHostProps & { stage: WorldStage }) {
  const base = useRef<HTMLDivElement>(null);
  const { world, held, box } = useSyncExternalStore(stage.subscribe, stage.now, stage.now);
  useLayoutEffect(() => {
    stage.setBase(base.current);
    return () => stage.setBase(null);
  }, [stage]);
  useLayoutEffect(() => {
    stage.keep(shown);
    return () => stage.keep(false);
  }, [shown, stage]);
  useLayoutEffect(() => () => stage.letGo(), [stage, whose]);
  return <>
    {/* Nobody acts on a World no page has a place for. While one waits here the next board stands over it without a ground of its own (`CreationCanvas.module.css`). */}
    <div ref={base} style={BASE} inert aria-hidden="true" data-testid="world-stage-base" data-world-held={shown && held ? '' : undefined} />
    {shown && world ? createPortal(<div style={EVENTS} {...box}>{world}</div>, stage.element()) : null}
  </>;
}
