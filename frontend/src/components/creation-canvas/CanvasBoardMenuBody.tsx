// No 'use client' directive: every host of this body sits inside the `CreationCanvas`
// client boundary already — the same reason `CanvasBarGroup` and `CanvasSessionActions`
// each state at the top of themselves.
import { useTranslations } from 'next-intl';
import { Icon } from '@/components/ui/Icon';
import {
  CONNECTION_ENDS,
  CONNECTION_LINES,
  CONNECTION_ROUTERS,
  type ConnectionStyle,
} from '@/lib/canvasConnectionStyle';
import { CREATION_CONNECTION_KINDS, type CreationConnectionKind } from '@builderforce/creation-canvas-contract';
import styles from './styles/chrome.module.css';
import commandBarStyles from './styles/commandBar.module.css';
import { PhaseFocusToggle } from './phase/PhaseFocusToggle';
import { useCanvasBranchingSlice, useCanvasDrawingSlice, useCanvasSurfaceSlice, useCanvasTemplatesSlice, useCanvasViewSlice } from './canvasBoardSlices';
import { useCanvasTourRuntime } from './canvasRuntimeContext';
import { useCanvasActionGroup } from './canvasActionsContext';
import { useCanvasSessionControls } from './chrome/canvasSessionContext';
import { useSessionDockSlice, useSessionPanelsSlice } from './chrome/canvasSessionSlices';

/**
 * THE BOARD MENU'S BODY — the board's own errands, in ONE place and TWO hosts.
 *
 * Everything in here is done to the BOARD rather than to the work: how you are
 * looking at it, what it is made of, where its history went, which connected account
 * it is pulling from. That is why the group it hangs under has a caption of its own
 * instead of a stage's — a control that answers no stage's question must not be given
 * a stage's name, which is how the old `Tools` shelf formed.
 *
 * ── WHY IT IS A COMPONENT NOW ────────────────────────────────────────────────────
 * It was ~70 lines inline in `CreationCanvas.tsx`, hung off the command bar's `Board`
 * group. A phone does not draw that bar at all (the composer's "+" is the command bar
 * at that width), so the sheet needed a second host — the canvas app bar's ••• — and
 * a second host is exactly where a body gets copied and then edited once. One body,
 * two hosts, no drift.
 *
 * ── WHY THE VIEW COMMANDS ARE IN HERE AND NOT IN A CORNER PILL ───────────────────
 * Zoom, fit, arrange, the mini map and the outline are not a stage of anything — they
 * move the viewport, they do not advance the work — so they cannot be captioned by
 * the arc, and a sixth caption invented for them is what the whole regroup was
 * undoing. The obvious alternative was a small floating pill in the bottom-right
 * corner, the way every drawing tool does it. It was rejected: a second floating panel
 * over one canvas is the exact thing the left-hand rail was deleted for.
 *
 * They are drawn as a TROUGH of glyphs rather than as menu rows, and pressing one does
 * NOT dismiss the sheet — zoom is a control you press repeatedly, and a menu that
 * closes under the second press is a menu you cannot zoom with. Everything that OPENS
 * something else dismisses, because a menu left over the panel it just opened is a
 * menu in the way. That split is why `onDismiss` is called by this body rather than
 * folded into each host callback: the rule belongs to the row, not to the errand.
 *
 * It reads the board, the session and the actions itself and is handed only `onDismiss` (the sheet it is in).
 * Two view commands are about the flat React Flow board alone — a mini map is a map OF it, and pan-vs-marquee is a
 * decision about dragging on one — so they stand down where the surface registry says the board is not on screen
 * (`surfaceDef.showsBoard`). Two axes of connector, two controls: `kind` says what a connector MEANS (the board folds
 * `blocks` into a critical path and `verifies` into coverage, so it must never be chosen for how it looks) and `style`
 * says how it is DRAWN, restyling whatever edges are selected as well as arming the next draw.
 */

/** The side panels the board can put up. One at a time, so this is a value, not a set. */
export type CanvasDockPanel = 'files' | 'miro' | 'social' | 'ads' | 'outline' | 'environments';

export function CanvasBoardMenuBody({ onDismiss }: { onDismiss: () => void }) {
  const t = useTranslations('creationCanvas');
  const tCommands = useTranslations('canvasCommands');
  const tFiles = useTranslations('creationCanvas.files');
  const tMiro = useTranslations('creationCanvas.miro');
  const tSocial = useTranslations('creationCanvas.social');
  const tAds = useTranslations('canvas.ads');
  const tEnvironments = useTranslations('environments');
  const { connectedAccountGate: allow } = useCanvasSessionControls();
  const { surfaceDef } = useCanvasSurfaceSlice();
  const { phoneViewport, minimapOpen, setMinimapOpen, showHidden, setShowHidden } = useCanvasViewSlice();
  const { canvasGesture: gesture, setCanvasGesture: setGesture, connectionKind, setConnectionKind, connectionStyle } = useCanvasDrawingSlice();
  const { branchParentId } = useCanvasBranchingSlice();
  const { setTemplateOpen } = useCanvasTemplatesSlice();
  const { dockPanel: open, toggleDockPanel: toggle } = useSessionDockSlice();
  const { setConversationOpen } = useSessionPanelsSlice();
  const { sectionTour } = useCanvasTourRuntime();
  const interaction = useCanvasActionGroup('interaction');
  const intake = useCanvasActionGroup('intake');
  const files = useCanvasActionGroup('files');
  const view = useCanvasActionGroup('view');
  const showsBoard = surfaceDef.showsBoard;
  const threeD = view.threeDControls;
  /** Fit, or — while a scene is up — reset that scene's camera. */
  const onFit = phoneViewport || !showsBoard ? view.fitViewAction : undefined;
  const marquee = gesture === 'select';

  return <>
    {/* HOW YOU ARE LOOKING AT IT. */}
    <span className={commandBarStyles.moreMenuHeading}>{t('barGroup.view')}</span>
    <div className={styles.moreMenuTools} role="group" aria-label={t('canvasViewControls')}>
      <button type="button" className={styles.sessionActionButton} onClick={view.zoomInAction} aria-label={t('zoomIn')} title={t('zoomIn')}><Icon name="zoom-in" size={null} /></button>
      <button type="button" className={styles.sessionActionButton} onClick={view.zoomOutAction} aria-label={t('zoomOut')} title={t('zoomOut')}><Icon name="zoom-out" size={null} /></button>
      {onFit && <button type="button" className={styles.sessionActionButton} onClick={onFit} aria-label={threeD ? tCommands('threeD.reset') : t('fitCanvas')} title={threeD ? tCommands('threeD.reset') : t('fitCanvas')}><Icon name={threeD ? 'reset-view' : 'fit-view'} size={null} /></button>}
      <button type="button" className={styles.sessionActionButton} onClick={view.cleanLayout} aria-label={t('arrangeObjects')} title={t('arrangeObjects')}><Icon name="clean-layout" size={null} /></button>
      {/* WHAT THE BOARD ALONE HAS — see `showsBoard` above. */}
      {showsBoard && <>
        <button type="button" className={styles.sessionActionButton} onClick={() => setMinimapOpen((value) => !value)} aria-pressed={minimapOpen} aria-label={minimapOpen ? tCommands('hideMiniMap') : tCommands('showMiniMap')} title={minimapOpen ? tCommands('hideMiniMap') : tCommands('showMiniMap')}><Icon name="minimap" size={null} /></button>
        <button type="button" className={styles.sessionActionButton} onClick={() => setGesture((current) => (current === 'select' ? 'pan' : 'select'))} aria-pressed={marquee} aria-label={t('canvasGestureToggle')} title={marquee ? t('canvasGestureSelectActive') : t('canvasGesturePanActive')}><Icon name="marquee-select" size={null} /></button>
        <PhaseFocusToggle />
      </>}
      {/* WHAT THE SCENE ADDS while it is up. These were the last commands living on the
          bottom-left rail; with the rail gone they are contributed here, beside the zoom
          and reset that already switch to the scene's own camera. */}
      {threeD && <>
        <button type="button" className={styles.sessionActionButton} onClick={threeD.toggleDepth} aria-pressed={threeD.depthMode !== 'flow'} aria-label={tCommands('threeD.depthGroup')} title={threeD.depthMode !== 'flow' ? tCommands('threeD.depthGroupActive') : tCommands('threeD.depthGroupInactive')}><Icon name="depth" size={null} /></button>
        <button type="button" className={styles.sessionActionButton} onClick={threeD.toggleLayers} aria-pressed={threeD.layersVisible} aria-label={tCommands('threeD.layerGuides')} title={threeD.layersVisible ? tCommands('threeD.layerGuidesActive') : tCommands('threeD.layerGuidesInactive')}><Icon name="layer-guides" size={null} /></button>
        {threeD.dropToLayers && <button type="button" className={styles.sessionActionButton} onClick={threeD.dropToLayers} aria-label={tCommands('threeD.dropToLayers')} title={tCommands('threeD.dropToLayers')}><Icon name="drop-to-layers" size={null} /></button>}
      </>}
      {/* WHAT EVERY SURFACE HAS. This canvas's files and its readable outline are about
          the SESSION, not about which way it is being read. */}
      <button type="button" className={styles.sessionActionButton} onClick={() => toggle('files')} aria-pressed={open === 'files'} aria-label={tFiles('title')} title={tFiles('title')}><Icon name="canvas-files" size={null} /></button>
      <button type="button" className={styles.sessionActionButton} onClick={() => toggle('outline')} aria-pressed={open === 'outline'} aria-label={t('canvasOutline')} title={t('canvasOutline')}><Icon name="accessible-outline" size={null} /></button>
    </div>

    <span className={commandBarStyles.moreMenuHeading}>{t('createAndView')}</span>
    <button onClick={() => { setTemplateOpen(true); onDismiss(); }}><span aria-hidden><Icon source="▦" size="1em" /></span>{t('templates')}</button>
    <button onClick={() => { setConversationOpen((value) => !value); onDismiss(); }}><span aria-hidden><Icon source="◌" size="1em" /></span>{t('conversation')}</button>
    <button aria-pressed={open === 'environments'} onClick={() => { toggle('environments'); onDismiss(); }}><span aria-hidden><Icon source="▶" size="1em" /></span>{tEnvironments('title')}</button>

    {/* Errands against a connected account, kept off the rail. Each one opens the SAME
        dock panel its rail button used to, drawn with the same glyph, so this is a move
        rather than a second entry point. */}
    <span className={commandBarStyles.moreMenuHeading}>{t('connectedSources')}</span>
    <button aria-pressed={open === 'miro'} onClick={() => { if (allow(tMiro('title'))) toggle('miro'); onDismiss(); }}><span aria-hidden><Icon name="canvas-miro" size={null} /></span>{tMiro('title')}</button>
    <button aria-pressed={open === 'social'} onClick={() => { if (allow(tSocial('title'))) toggle('social'); onDismiss(); }}><span aria-hidden><Icon name="canvas-social" size={null} /></span>{tSocial('title')}</button>
    <button aria-pressed={open === 'ads'} onClick={() => { if (allow(tAds('title'))) toggle('ads'); onDismiss(); }}><span aria-hidden><Icon name="canvas-ads" size={null} /></span>{tAds('title')}</button>

    <span className={commandBarStyles.moreMenuHeading}>{t('sessionTools')}</span>
    <button onClick={() => { files.openHistory(); onDismiss(); }}><span aria-hidden>↶</span>{t('history')}</button>
    <button onClick={() => { sectionTour.openOffer(); onDismiss(); }}><span aria-hidden>?</span>{t('tutorial')}</button>
    <button onClick={() => { setShowHidden((value) => !value); onDismiss(); }}><span aria-hidden>◉</span>{showHidden ? t('hideHidden') : t('showHidden')}</button>
    <button onClick={() => { intake.createBranch(); onDismiss(); }}><span aria-hidden>⑂</span>{t('branch')}</button>
    {branchParentId && <button onClick={() => { intake.prepareMerge(); onDismiss(); }}><span aria-hidden>⇄</span>{t('merge')}</button>}

    {/* See the note above for why these are two axes and not one list. */}
    <label><span><i aria-hidden>⌁</i>{t('edge')}</span><select aria-label={t('connectionKind')} value={connectionKind} onChange={(event) => setConnectionKind(event.target.value as CreationConnectionKind)}>{CREATION_CONNECTION_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}</select></label>
    <label><span><i aria-hidden>─</i>{t('connector.line')}</span><select aria-label={t('connector.line')} value={connectionStyle.line} onChange={(event) => interaction.setConnectionStyle({ line: event.target.value as ConnectionStyle['line'] })}>{CONNECTION_LINES.map((line) => <option key={line} value={line}>{t(`connector.line_${line}` as 'connector.line_solid')}</option>)}</select></label>
    <label><span><i aria-hidden>→</i>{t('connector.ends')}</span><select aria-label={t('connector.ends')} value={connectionStyle.ends} onChange={(event) => interaction.setConnectionStyle({ ends: event.target.value as ConnectionStyle['ends'] })}>{CONNECTION_ENDS.map((ends) => <option key={ends} value={ends}>{t(`connector.ends_${ends}` as 'connector.ends_arrow')}</option>)}</select></label>
    <label><span><i aria-hidden>⌐</i>{t('connector.router')}</span><select aria-label={t('connector.router')} value={connectionStyle.router} onChange={(event) => interaction.setConnectionStyle({ router: event.target.value as ConnectionStyle['router'] })}>{CONNECTION_ROUTERS.map((router) => <option key={router} value={router}>{t(`connector.router_${router}` as 'connector.router_step')}</option>)}</select></label>
  </>;
}
