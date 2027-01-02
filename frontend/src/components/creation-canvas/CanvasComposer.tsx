// No 'use client' directive: rendered only by `CreationCanvas`, which already declares
// the boundary — the same reason `CanvasCommandBar` and `CanvasSessionActions` each
// state at the top of themselves.
import { useEffect, useMemo, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { useRunPause } from '@seanhogg/builderforce-brain-embedded';
import { ChatInput, type ChatInputProps } from '@/components/ChatInput';
import { PreviewPickChips } from '@/components/builder/PreviewPickChip';
import { Icon } from '@/components/ui/Icon';
import { mergeRefs } from '@/lib/mergeRefs';
import { canvasComposerIntent, type CanvasComposerClarifierOutcome } from '@/lib/canvasComposerIntents';
import { canvasWorldReading } from '@/lib/canvasSurfaces';
import { REPLAY_MASK } from '@/lib/replaySensitive';
import { useCanvasActionGroup } from './canvasActionsContext';
import { useCanvasMenusSlice, useCanvasPromptSlice, useCanvasSelection, useCanvasSurfaceSlice, useCanvasTurnSlice, useCanvasViewSlice } from './canvasBoardSlices';
import { useCanvasComposerRuntime, useCanvasLensScope, useCanvasSync } from './canvasRuntimeContext';
import { CanvasActionsTrigger } from './CanvasActionsTrigger';
import { CanvasComposerClarifier, CanvasComposerIntent, useComposerClarifier, useComposerIntent } from './CanvasComposerIntent';
import { CanvasRunActivity } from './CanvasRunActivity';
import { PanelDragHandle } from './PanelDragHandle';
import { usePanelDragOffset } from './usePanelDragOffset';
import { MAX_PROMPT_HEIGHT, MIN_PROMPT_HEIGHT, usePromptResize } from './usePromptResize';
import { useSessionAssign } from './agents/useSessionAssign';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import { CanvasScopeChip } from './chrome/CanvasScopeChip';
import { useCanvasSessionFacts } from './chrome/canvasSessionContext';
import { useCanvasNextSteps, useCanvasStarters } from './chrome/useCanvasComposerOffers';
import { PromptBrain } from './worldBoard/PromptBrain';
import slim from './worldBoard/slimPrompt.module.css';
import styles from './styles/composer.module.css';
import { useShownBoardName } from './useShownBoardName';
import { WorldAutoRouting } from './WorldAutoRouting';
import { useWorldPrewarm } from './useWorldPrewarm';

/**
 * THE ONE CANVAS PROMPT. One box per screen, whatever surface is under it.
 *
 * The text box itself is `ChatInput` — THE web adapter over the shared composer, the same
 * one the Brain panel, home and Studio mount — so its `+` menu, `/` panel, queue, model
 * and mode controls are never re-implemented here. What this owns is only what the
 * canvas adds AROUND that box:
 *
 *  - WHAT ENTER MEANS. A surface contributes a VERB, not a second input: `intents` comes
 *    off `CanvasSurfaceDef` (`lib/canvasComposerIntents.ts`). The scratchpad offers
 *    `captureIdea` first and `ask` beside it; every other surface offers `ask` alone and
 *    draws no segment. Enter and Send go through ONE submit branch.
 *  - THE FLOATING CARD'S CHROME: its drag handle, its dock/close controls, its resize grip
 *    and the run pill above it. Docked into the Brain panel the whole header stands down —
 *    that panel names the conversation and narrates the run itself.
 *  - THE CANVAS'S OFFERS: starting points and next-step chips fed with its phase and
 *    surface, the scope chip, and memory/account facts read off the session.
 *
 * The HOST owns the text — templates seed it, an @-mention appends to it and Brain's tools
 * read it — so the `ChatInput` wiring arrives as one typed `input` group. Where the box is
 * drawn (floating, or the Brain panel's last row) is the host's decision
 * (`CanvasPromptPlacement`): it renders exactly one of the two.
 *
 * `hostRef` publishes `--composer-space`, measured against the BOARD's box, which this
 * cannot see — the same seam `CanvasCommandBar` uses. It is absent while docked, where
 * the band the board reserves for the prompt is zero.
 */

/** The `ChatInput` wiring the host owns. Everything else `ChatInput` takes is set here. */
export type CanvasComposerInputProps = Omit<ChatInputProps,
  | 'onSubmit' | 'placeholder' | 'submitLabel' | 'rows' | 'submitOnEnter' | 'showVoice' | 'className'
  | 'above' | 'contextControls' | 'starters' | 'suggestions' | 'memoryUnavailableReason' | 'account' | 'accountSettingsHref'
  | 'effortMinAnswerTokens' | 'sessionAgents'
  // The canvas copies its ONE diagnostics report from the Brain panel's ••• menu (`BrainSurfaceMenu`), never from the
  // composer: a second "Copy diagnostics" here would be the two-doors problem again.
  | 'getDiagnostics'>;

/**
 * What the composer reads from the canvas's own contexts rather than taking as props (AE-G089): the surface on screen (its verbs and
 * next steps come off its registry row), whether cards are editable (false narrows the offer to `ask` — a verb that writes would be a
 * silent no), the prompt's placement and its setter, the run's start time, the board scope, the memory project, the templates, the
 * phone actions sheet and the command surface. What stays a prop is what the chat provider decides and the composer cannot read
 * without a cycle (`docked`, `brainDockDrawn`), the two verbs, the app-agent declaration and the `ChatInput` wiring.
 */
export interface CanvasComposerProps {
  /** Docked = the Brain panel's last row; otherwise it floats over the board. */
  docked: boolean;
  /** Opening the conversation on a phone means you are talking to it: arm `ask`. */
  preferAsk: boolean;
  /** Enter, or Send, while `ask` is armed. */
  onAsk: (text: string) => void;
  /** Enter, or Send, while `captureIdea` is armed. */
  onCaptureIdea: (text: string) => void;
  /**
   * The board's app can declare agents of its own. While its project has a manifest, a
   * request naming an agent asks whether it means a teammate on the board (the armed
   * verb, unchanged) or a feature of the app — and the second calls `onDefine`.
   */
  appAgents?: { hasAppManifest: boolean; onDefine: (request: string) => void };
  /** Publishes `--composer-space` while floating. */
  hostRef?: (node: HTMLElement | null) => void;
  /** The Brain panel is on screen, so docking needs no extra step to be visible. */
  brainDockDrawn: boolean;
  input: CanvasComposerInputProps;
}

export function CanvasComposer({ docked, preferAsk, onAsk, onCaptureIdea, appAgents, hostRef, brainDockDrawn, input }: CanvasComposerProps) {
  const t = useTranslations('creationCanvas');
  const { persistence, sessionId } = useCanvasSessionFacts();
  const { surface, surfaceOrigin, surfaceDef, promptPlacement, setPromptPlacement } = useCanvasSurfaceSlice();
  const { brainIsSurface } = surfaceDef;
  // Over the World it is the slim row above the timeline (`slimPrompt.module.css`): always in its middle, so it has no handle there.
  const overWorld = !docked && !brainIsSurface && canvasWorldReading(surface, surfaceOrigin) !== null;
  const tw = useTranslations('creationCanvas.wholeWorld');
  const name = useShownBoardName();
  const { cardsEditable: editable } = useCanvasSync();
  const { brainRunStartedAt: runStartedAt } = useCanvasTurnSlice();
  // Pause / Resume beside Stop: the session's run (and the children it delegated) held at its next step boundary.
  const pause = useRunPause(canvasRunKey(sessionId));
  const { scopeMode, setScopeMode, phoneViewport } = useCanvasViewSlice();
  const { scopeLabel, effectiveSelectedIds, evermindProjectId: memoryProjectId } = useCanvasLensScope();
  const { selectedNode } = useCanvasSelection();
  const { setTwilioPromptSelected: onTwilioJourney } = useCanvasPromptSlice();
  const { actionsOpen, toggleActionsSheet } = useCanvasMenusSlice();
  const { applyTemplate } = useCanvasActionGroup('intake');
  const { updateBrainDock, memoryLoading, canvasComposer: { conversationStarted, historyEntries, composerCommands } } = useCanvasComposerRuntime();
  const signedIn = persistence === 'server';
  const { offered, active, choose } = useComposerIntent(surfaceDef.composerIntents, editable, preferAsk ? 'ask' : undefined);
  const activeDef = canvasComposerIntent(active);
  const onFocusCapture = useWorldPrewarm(
    active === 'ask' && input.modelSelection?.mode === 'auto' && !input.running,
    signedIn ? memoryProjectId : null,
  );
  const { clarifier, choice, choose: chooseClarifier } = useComposerClarifier(active === 'captureIdea' ? '' : input.value, { hasAppManifest: appAgents?.hasAppManifest ?? false });
  const resize = usePromptResize();
  // One of the floating cards a reader can pull clear of the board with its own handle.
  // Only meaningful while it floats: docked, it is a row in the Brain panel's column.
  const drag = usePanelDragOffset('composer', !docked && !overWorld && !phoneViewport);
  // ONE callback ref for the life of its parts: a merged ref rebuilt every render is detached (null) and re-attached on every
  // commit, and `hostRef` keeps state (`useChromeSpace`), so each commit scheduled another update.
  const dockRef = useMemo(() => mergeRefs(hostRef, drag.elementRef), [hostRef, drag.elementRef]);
  // The two affordances every prompt has — starting points from `+`, next-step chips
  // above an empty box — fed with what the canvas knows: its phase and its surface.
  const starters = useCanvasStarters({ onPrompt: input.onChange, onTwilioJourney, onPack: applyTemplate });
  const suggestions = useCanvasNextSteps({ surface, conversationStarted, onPrompt: input.onChange });

  /** What the armed verb does with a line. */
  const compose = (text: string) => {
    if (active === 'captureIdea') onCaptureIdea(text);
    else onAsk(text);
  };
  /** What each clarifier outcome does — looked up, never branched on a choice's id. */
  const outcomes: Record<CanvasComposerClarifierOutcome, (text: string) => void> = {
    compose,
    defineAppAgent: appAgents?.onDefine ?? compose,
  };
  /**
   * The ONE submit branch: Enter and Send cannot disagree about what a line meant. `line` is the text to send when the caller
   * knows it better than this render's `input.value` (the `//` escape sets the box and submits in the same tick, so this
   * closure still holds the old text); absent, the box's current text.
   */
  const submit = (line?: string) => {
    const text = (line ?? input.value).trim();
    if (!text) return;
    (active === 'ask' && choice ? outcomes[choice.outcome] : compose)(text);
  };
  // What a line that is not a `/` command does: the one branch above, read at call time so it is never a render behind.
  const { surface: commands, modelSubmitRef } = composerCommands;
  useEffect(() => { modelSubmitRef.current = submit; });
  // `/assign`, and the same from the menu's Agents tab.
  const sessionAgents = useSessionAssign(commands.run);
  const toggleDock = () => {
    // Docking puts the prompt in the Brain panel, so it OPENS that panel: a control whose
    // effect is invisible until you find the Brain button reads as one that did nothing.
    const next = promptPlacement === 'docked' ? 'float' : 'docked';
    setPromptPlacement(next);
    if (next === 'docked' && !brainDockDrawn) updateBrainDock({ open: true });
  };
  const dockedPreference = promptPlacement === 'docked';
  // The active verb names the box AND its button — two strings from one registry row.
  const boxName = t(activeDef.placeholderKey as 'share');

  // What a person types to the Brain is masked in session replay wherever the prompt
  // sits — floating on the board as well as docked in a masked surface footer.
  return (
    <div {...REPLAY_MASK}
      onFocusCapture={onFocusCapture}
      ref={docked ? undefined : dockRef}
      data-testid="canvas-composer"
      className={overWorld ? slim.dock : styles.composerDock}
      data-slim={overWorld || undefined}
      data-running={input.running || undefined}
      data-placement={docked ? 'docked' : 'float'}
      data-intent={active}
      data-tour="creation-brain-dock"
      style={docked ? undefined : drag.style}
    >
      {/* The prompt's own header, and the only place the dock decision is made. Neither
          control means anything once Brain IS the surface. */}
      {!docked && <div className={styles.promptChrome} data-slim-extra="">
        {!overWorld && <PanelDragHandle isMoved={drag.isMoved} {...drag.handleProps} />}
        <span className={styles.promptChromeName}>{t('promptName')}</span>
        {!brainIsSurface && <>
          <button
            type="button"
            data-testid="canvas-prompt-dock"
            aria-label={dockedPreference ? t('floatPrompt') : t('dockPrompt')}
            title={dockedPreference ? t('floatPrompt') : t('dockPrompt')}
            onClick={toggleDock}
          ><Icon name={dockedPreference ? 'external-link' : 'message'} size={14} /></button>
          <button
            type="button"
            data-testid="canvas-prompt-close"
            aria-label={t('hidePrompt')}
            title={t('hidePrompt')}
            onClick={() => setPromptPlacement('closed')}
          ><Icon name="close" size={15} /></button>
        </>}
      </div>}
      {/* The run pill — THE shared live row, off the run store. Absent while docked: that
          panel's transcript is the same reading of the same run. */}
      {!docked && input.running && <div className={styles.composerUtilities}>
        <CanvasRunActivity runKey={canvasRunKey(sessionId)} running startedAt={runStartedAt} variant="composer" />
      </div>}
      <div className={overWorld ? `${styles.composerCard} ${slim.card}` : styles.composerCard} style={{ '--canvas-prompt-height': `${resize.height}px` } as CSSProperties}>
        {/* The grip is a strip along the card's top edge rather than a knob ON the border. */}
        <div
          role="separator"
          tabIndex={0}
          data-slim-extra=""
          className={styles.promptResizeHandle}
          aria-label={t('resizePrompt')}
          aria-orientation="horizontal"
          aria-valuemin={MIN_PROMPT_HEIGHT}
          aria-valuemax={MAX_PROMPT_HEIGHT}
          aria-valuenow={resize.height}
          {...resize.handleProps}
        />
        {overWorld && <PromptBrain onOpen={() => updateBrainDock({ open: true })} />}
        <ChatInput
          {...input}
          above={<div className={slim.above}>
            <CanvasComposerIntent intents={offered} value={active} onChange={choose} />
            <WorldAutoRouting signedIn={signedIn} projectId={memoryProjectId}
              auto={input.modelSelection?.mode === 'auto'} running={!!input.running} />
            {clarifier && choice && <CanvasComposerClarifier clarifier={clarifier} value={choice.id} onChange={chooseClarifier} />}
          </div>}
          {...(pause ? { pause } : {})}
          className={styles.composer}
          onSubmit={commands.submit}
          // The `/` typeahead and the menu's Actions tab: the same commands the editor offers.
          commands={commands.commands}
          historyEntries={historyEntries}
          // Over the World's ground the slim row says which session it asks about.
          placeholder={overWorld && active === 'ask' && surfaceDef.worldReading ? tw('askIn', { name }) : boxName}
          ariaLabel={boxName}
          submitLabel={t(activeDef.submitLabelKey as 'share')}
          rows={2}
          submitOnEnter
          showVoice
          // What the next request is about: an element picked in the app's preview, and
          // the board scope — only where the objects it names are on show.
          contextControls={<>
            <CanvasActionsTrigger open={actionsOpen} onToggle={toggleActionsSheet} />
            <PreviewPickChips />
            {surfaceDef.worldReading && <CanvasScopeChip scopeMode={scopeMode} onScopeModeChange={setScopeMode} autoLabel={scopeLabel} selectionCount={effectiveSelectedIds.length} frameSelected={selectedNode?.data.kind === 'frame'} />}
          </>}
          starters={starters}
          {...(suggestions ? { suggestions } : {})}
          memoryUnavailableReason={memoryProjectId == null || !signedIn ? t('memoryNeedsProject') : memoryLoading ? t('memoryLoading') : undefined}
          // `canvasTurnShape` raises a level's ceiling to the canvas's own, never lowers it.
          // A board that lives only on this device has no workspace behind it, so it gets
          // neither the Status tab nor the settings link.
          account={signedIn ? { projectId: memoryProjectId } : null}
          agentSessionId={sessionId}
          sessionAgents={sessionAgents}
          // A board that lives only on this device is a guest's: its Agents tab never gets the pool.
          signedIn={signedIn}
          {...(signedIn ? { accountSettingsHref: '/settings' } : {})}
        />
      </div>
    </div>
  );
}
