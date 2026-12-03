import type { ReactNode } from 'react';
import { canvasChromeShows } from '@/lib/canvasChrome';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { CanvasPhoneAppBar } from '../CanvasPhoneAppBar';
import { CanvasSurfaceStrip } from '../CanvasSurfaceStrip';
import { CanvasSessionPill } from '../CanvasSessionPill';
import { PhaseModalitySelector } from '../PhaseModalitySelector';
import { WorkspaceViewBar } from './WorkspaceViewBar';
import { useCanvasSurfaceDefinition } from '../canvasSurfaceContext';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import { CanvasPhasePath } from '../phase/CanvasPhasePath';
import type { CanvasSessionActionHandler } from '../CanvasSessionActions';
import type { useCanvasBrainSurface } from '../hooks/useCanvasBrainSurface';
import styles from '../styles/chrome.module.css';
import commandBarStyles from '../styles/commandBar.module.css';

export interface CanvasTopChromeProps {
  phoneViewport: boolean;
  /** Publishes `--canvas-top-chrome-space` — handed to whichever of the two chromes is drawn. */
  topChromeRef: (node: HTMLElement | null) => void;
  title: string;
  surface: CanvasSurfaceId;
  setSurface: (surface: CanvasSurfaceId) => void;
  collapsed: boolean;
  roster: ReturnType<typeof useCanvasBrainSurface>['rosterMembers'];
  /** The share action — the phone's roster chip opens it when it is offered. */
  share: CanvasSessionActionHandler;
  /** Handed to the phone app bar only on a phone — one host at a time for each sheet. */
  inviteMenu: ReactNode;
  boardMenu: ReactNode;
  onExitToLibrary?: () => void;
  notice: string;
}

/**
 * THE FLOATING CHROME's top line.
 *
 * No chrome band: the board takes the whole shell and each piece floats over it
 * in the region `lib/canvasChrome.ts` gives it — is the work safe (top left), how
 * it is READ and which phase it is in (top centre), and what you DO to it,
 * including how work LEAVES it (the one bar, bottom centre). A phone replaces the
 * top two with its own app bar; see below.
 *
 * The phase comes from `CanvasPhaseContext`, not from the host: the host publishes it
 * once and every reader asks there. The PATH card (what an unready phase is missing)
 * rides under the phase card on a desktop — inside the same measured box, so
 * `--canvas-top-chrome-space` grows with it and nothing lands underneath — and under the
 * surface strip on a phone, inside the measured phone band for the same reason.
 */
export function CanvasTopChrome({ phoneViewport, topChromeRef, title, surface, setSurface, collapsed, roster, share, inviteMenu, boardMenu, onExitToLibrary, notice }: CanvasTopChromeProps) {
  const phaseValue = useCanvasPhase();
  // The Room says it in its scene (its sign station); everywhere else the chrome does.
  const pathInChrome = !useCanvasSurfaceDefinition().phasePathInScene;
  if (!phaseValue) return null;
  const { phase, setPhase } = phaseValue;
  return <>
      {/* THE PHONE'S APP CHROME — a 52px canvas app bar over a worded surface strip,
          drawn in place of the shell's header on a stage route (`AppShell`,
          `data-phone-chrome="stage"`). Stands down above 767px, where the floating cards
          below are the chrome instead. See `CanvasPhoneAppBar` for what is on it.

          The ref measures the bar AND the strip together — everything below has to clear
          both — and exactly one of this wrapper and the desktop card is ever handed it,
          because the other is `display:none` and a hidden box measures zero. */}
      <div
        ref={phoneViewport ? topChromeRef : undefined}
        className={styles.canvasPhoneChrome}
      >
        <CanvasPhoneAppBar
          title={title}
          phase={phase}
          onPhaseChange={setPhase}
          surface={surface}
          onSurfaceChange={setSurface}
          roster={roster}
          {...(share.available === false || share.disabled
            ? {}
            : { onOpenRoster: share.run })}
          // ONE host at a time for each sheet: handing them to both chromes and hiding
          // one would put two copies of each in the document.
          {...(phoneViewport ? { inviteMenu, boardMenu } : {})}
          {...(onExitToLibrary ? { onBack: onExitToLibrary } : {})}
        />
        <CanvasSurfaceStrip surface={surface} onChange={setSurface} />
        {phoneViewport && <WorkspaceViewBar surface={surface} setSurface={setSurface} collapsed={collapsed} />}
        {phoneViewport && pathInChrome && <CanvasPhasePath />}
      </div>
      <CanvasSessionPill notice={notice} />
      {/* Which PHASE this session is in and which surface reads it — ON the canvas
          rather than in a bar across it, fused into one widget (`PhaseModalitySelector`).
          THE DESKTOP'S copy: a phone gets the surface half as a worded strip under its
          own app bar, and the phase half inside a sheet that bar opens — the SAME
          component, so the two rows cannot drift apart. The stylesheet keeps exactly one
          of the two chromes on screen.

          Measured for `--canvas-top-chrome-space` at desktop widths, where this card is
          the taller of the two things on the top line; on a phone the app-bar wrapper
          above is measured instead, because this one is `display:none` there and a
          hidden box measures zero. */}
      {/* THE ONE VIEW BAR is the card's first row on a desktop (and stays when the rest is
          folded away — the views are how you move, so they are never collapsed out of reach).
          `width: max-content` because an absolutely placed card would otherwise shrink to
          the half of the shell right of its anchor and scroll its own tabs. */}
      {(!phoneViewport || canvasChromeShows('surfaces', collapsed)) && <div ref={phoneViewport ? undefined : topChromeRef} style={{ width: 'max-content' }} className={`${commandBarStyles.floatCard} ${commandBarStyles.surfaceChips}`}>
        {!phoneViewport && <WorkspaceViewBar surface={surface} setSurface={setSurface} collapsed={collapsed} />}
        {canvasChromeShows('surfaces', collapsed) && <>
          <PhaseModalitySelector phase={phase} onPhaseChange={setPhase} surface={surface} onSurfaceChange={setSurface} />
          {!phoneViewport && pathInChrome && <CanvasPhasePath />}
        </>}
      </div>}
  </>;
}
