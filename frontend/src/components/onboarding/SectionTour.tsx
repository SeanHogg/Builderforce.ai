import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeLayer } from '@/lib/escapeLayers';
import { followElements } from '@/lib/followElements';
import { ANCHOR_INSET, tourAnchor, type TourAnchor } from './tourPlace';
import type { SectionTourExit, SectionTourPhase } from './useSectionTour';
import styles from './SectionTour.module.css';

export interface SectionTourStep {
  title: string;
  body: string;
  target: string;
  /** Where to point while nothing of `target` is on show. */
  fallback?: string;
}

interface SectionTourProps {
  phase: SectionTourPhase;
  step: number;
  steps: SectionTourStep[];
  /** The controls of the host the card never stands over (a selector): it goes above each instead. */
  keepClearOf?: string;
  label: string;
  offerTitle: string;
  offerBody: string;
  startLabel: string;
  cancelLabel: string;
  closeLabel: string;
  backLabel: string;
  nextLabel: string;
  finishLabel: string;
  stepLabel: (current: number, total: number) => string;
  onStart: () => void;
  onCancel: (reason: SectionTourExit) => void;
  onNext: () => void;
  onBack: () => void;
  onStepChange?: (step: number) => void;
}

interface Box { top:number; left:number; width:number; height:number }

/** How long the spotlight keeps chasing a moving target before it settles for what it has. */
const SETTLE_LIMIT_MS = 900;
/** One frame at 60Hz, as the settling budget counts them. */
const FRAME_MS = 16;

const isVisible = (element: HTMLElement): boolean => {
  const rect = element.getBoundingClientRect();
  return element.offsetParent !== null && rect.width > 0 && rect.height > 0;
};

const findVisibleTarget = (selector: string): HTMLElement | null =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).find(isVisible) ?? null;

const findStop = ({ target, fallback }: SectionTourStep) => findVisibleTarget(target) ?? (fallback ? findVisibleTarget(fallback) : null);

/**
 * A NON-MODAL card, never a dialog: the offer and every step are a `region` anchored at the
 * bottom-left of the element this component is rendered inside (its "host" — for the canvas,
 * the board), with the current stop's target outlined. Nothing is trapped, nothing is dimmed
 * and no scrim takes pointer events, so the surface behind stays usable; Escape and the
 * Not now / Close buttons dismiss it. House rule: modals are for destructive approvals only.
 */
export function SectionTour(props: SectionTourProps) {
  const { phase, step, steps, keepClearOf, onCancel, onStepChange } = props;
  const [mounted,setMounted] = useState(false);
  const [box,setBox] = useState<Box|null>(null);
  const [anchor,setAnchor] = useState<TourAnchor>({ left:ANCHOR_INSET, bottom:ANCHOR_INSET });
  const hostMarker = useRef<HTMLSpanElement>(null);
  const card = useRef<HTMLElement>(null);
  const current = steps[step];

  useEffect(() => setMounted(true),[]);
  // Escape belongs to the topmost layer: a confirm modal over the tour closes first.
  useEscapeLayer(phase !== 'idle',() => onCancel('escape'));

  // The card sits in the host's bottom-left corner; the host is whatever element the tour
  // was rendered inside, found through a hidden marker so the card can still be portalled
  // out of any clipping or transformed ancestor.
  const measureHost = useCallback(() => {
    const host = hostMarker.current?.parentElement;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const shown = card.current?.getBoundingClientRect();
    // Its height with all it says on show, also while it scrolls: the room it is given must not decide where it stands.
    const size = { width:shown?.width ?? 0, height:Math.max(shown?.height ?? 0,card.current?.scrollHeight ?? 0) };
    const controls = keepClearOf ? Array.from(host.querySelectorAll<HTMLElement>(keepClearOf)).filter(isVisible) : [];
    const next = tourAnchor(rect,size,window.innerHeight,...controls.map((control) => control.getBoundingClientRect()));
    setAnchor((previous) => previous.left === next.left && previous.bottom === next.bottom ? previous : next);
  },[keepClearOf]);
  // The card's own height counts too: it is there once mounted, and each step has its own.
  useLayoutEffect(() => { if (phase !== 'idle') measureHost(); },[measureHost,mounted,phase,step]);
  // The control it keeps clear of can appear, be dragged or grow without the host changing.
  useEffect(() => {
    const host = hostMarker.current?.parentElement;
    if (phase === 'idle' || !keepClearOf || !host) return;
    return followElements(host,keepClearOf,measureHost,card.current ? [card.current] : []);
  },[keepClearOf,measureHost,mounted,phase]);
  useLayoutEffect(() => {
    if (phase === 'idle') return;
    window.addEventListener('resize',measureHost);
    // Ctrl+B (rail collapse) and a dock resize move the host without a window resize.
    const host = hostMarker.current?.parentElement;
    const observer = host && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureHost) : null;
    if (host) observer?.observe(host);
    return () => { window.removeEventListener('resize',measureHost); observer?.disconnect(); };
  },[measureHost,phase]);

  const measure = useCallback(() => {
    if (phase !== 'active' || !current) { setBox(null); return; }
    const target = findStop(current);
    if (!target) { setBox(null); return; }
    const rect = target.getBoundingClientRect();
    const pad = 6;
    setBox({ top:Math.max(8,rect.top-pad), left:Math.max(8,rect.left-pad), width:Math.min(window.innerWidth-Math.max(8,rect.left-pad)-8,rect.width+pad*2), height:Math.min(window.innerHeight-Math.max(8,rect.top-pad)-8,rect.height+pad*2) });
  },[current,phase]);

  useLayoutEffect(() => {
    if (phase !== 'active') return;
    onStepChange?.(step);
    // ── WHY THIS RE-MEASURES FOR A WHILE, NOT ONCE ────────────────────────────
    // A single frame is only correct when the target is already where it will
    // end up. It usually is not: `scrollIntoView` scrolls smoothly, and a tour
    // over a pan-and-zoom board (`CanvasWalkthrough`) asks the canvas to fly to
    // the next object, which takes about a third of a second. Measuring on the
    // first frame pinned the spotlight to where the card WAS and left it there,
    // because a canvas transform fires neither `scroll` nor `resize`.
    //
    // So the geometry is re-read each frame until it stops changing, with a hard
    // ceiling so a target that animates forever cannot hold a loop open. One
    // `getBoundingClientRect` per frame for a few frames — cheaper than the
    // reflow the veil above it already costs.
    let frame = 0;
    let settledFor = 0;
    let previous = '';
    const settle = (elapsed: number) => {
      const target = findStop(current);
      if (elapsed === 0) target?.scrollIntoView({ block:'nearest',inline:'nearest' });
      measure();
      const rect = target?.getBoundingClientRect();
      const signature = rect ? `${Math.round(rect.top)}:${Math.round(rect.left)}:${Math.round(rect.width)}:${Math.round(rect.height)}` : '';
      settledFor = signature === previous ? settledFor + 1 : 0;
      previous = signature;
      // Three identical frames is a stopped animation; 900ms is the ceiling.
      if (settledFor < 3 && elapsed < SETTLE_LIMIT_MS) {
        frame = requestAnimationFrame(() => settle(elapsed + FRAME_MS));
      }
    };
    frame = requestAnimationFrame(() => settle(0));
    const onMove = () => measure();
    window.addEventListener('resize',onMove);
    window.addEventListener('scroll',onMove,true);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('resize',onMove); window.removeEventListener('scroll',onMove,true); };
  },[current,measure,onStepChange,phase,step]);

  const marker = <span ref={hostMarker} hidden />;
  if (!mounted || phase === 'idle' || !current) return marker;
  const offer = phase === 'offer';
  // `--tour-bottom` is the same place for the stylesheet, which gives the card the height left above it and keeps it over a phone's menu.
  const cardStyle = { left:anchor.left, bottom:anchor.bottom, '--tour-bottom':`${anchor.bottom}px` } as React.CSSProperties;
  return <>
    {marker}
    {createPortal(<div className={styles.root}>
      {!offer && box && <div className={styles.spotlight} style={box} aria-hidden="true" data-testid="section-tour-highlight" />}
      <section ref={card} role="region" className={styles.card} style={cardStyle} aria-label={props.label}>
        <p className={styles.eyebrow}>{offer ? props.label : props.stepLabel(step+1,steps.length)}</p>
        <h2 className={styles.title}>{offer ? props.offerTitle : current.title}</h2>
        <p className={styles.body}>{offer ? props.offerBody : current.body}</p>
        <div className={styles.actions}>
          {offer
            ? <>
              <button type="button" className={styles.button} onClick={() => props.onCancel('cancel')}>{props.cancelLabel}</button>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={props.onStart}>{props.startLabel}</button>
            </>
            : <>
              <button type="button" className={styles.button} onClick={() => props.onCancel('close')}>{props.closeLabel}</button>
              <div className={styles.nav}>
                {step>0&&<button type="button" className={styles.button} onClick={props.onBack}>{props.backLabel}</button>}
                <button type="button" className={`${styles.button} ${styles.primary}`} onClick={props.onNext}>{step===steps.length-1?props.finishLabel:props.nextLabel}</button>
              </div>
            </>}
        </div>
      </section>
    </div>,document.body)}
  </>;
}
