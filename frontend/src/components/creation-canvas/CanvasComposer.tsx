// No 'use client' directive: rendered only by `CreationCanvas`, which already declares
// the boundary — the same reason `CanvasCommandBar` and `CanvasSessionActions` each
// state at the top of themselves.
import { useEffect, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { useRunPause } from '@seanhogg/builderforce-brain-embedded';
import { ChatInput, type ChatInputProps } from '@/components/ChatInput';
import { PreviewPickChips } from '@/components/builder/PreviewPickChip';
import { canvasComposerIntent, type CanvasComposerClarifierOutcome } from '@/lib/canvasComposerIntents';
import { REPLAY_MASK } from '@/lib/replaySensitive';
import { useCanvasActionGroup } from './canvasActionsContext';
import { useCanvasMenusSlice, useCanvasPromptSlice, useCanvasSelection, useCanvasSurfaceSlice, useCanvasViewSlice } from './canvasBoardSlices';
import { useCanvasComposerRuntime, useCanvasLensScope, useCanvasSync } from './canvasRuntimeContext';
import { CanvasActionsTrigger } from './CanvasActionsTrigger';
import { CanvasComposerClarifier, CanvasComposerIntent, useComposerClarifier, useComposerIntent } from './CanvasComposerIntent';
import { MAX_PROMPT_HEIGHT, MIN_PROMPT_HEIGHT, usePromptResize } from './usePromptResize';
import { useSessionAssign } from './agents/useSessionAssign';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import { CanvasScopeChip } from './chrome/CanvasScopeChip';
import { useCanvasSessionFacts } from './chrome/canvasSessionContext';
import { useCanvasNextSteps, useCanvasStarters } from './chrome/useCanvasComposerOffers';
import styles from './styles/composer.module.css';
import { WorldAutoRouting } from './WorldAutoRouting';
import { useWorldPrewarm } from './useWorldPrewarm';

/** Brain owns the input row. The board keeps its draft and supplies the active surface’s actions. */

/** The `ChatInput` wiring the host owns. Everything else `ChatInput` takes is set here. */
export type CanvasComposerInputProps = Omit<ChatInputProps,
  | 'onSubmit' | 'placeholder' | 'submitLabel' | 'rows' | 'submitOnEnter' | 'showVoice' | 'className'
  | 'above' | 'contextControls' | 'starters' | 'suggestions' | 'memoryUnavailableReason' | 'account' | 'accountSettingsHref'
  | 'effortMinAnswerTokens' | 'sessionAgents'
  // The canvas copies its ONE diagnostics report from the Brain panel's ••• menu (`BrainSurfaceMenu`), never from the
  // composer: a second "Copy diagnostics" here would be the two-doors problem again.
  | 'getDiagnostics'>;

export interface CanvasComposerProps {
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
  input: CanvasComposerInputProps;
}

export function CanvasComposer({ preferAsk, onAsk, onCaptureIdea, appAgents, input }: CanvasComposerProps) {
  const t = useTranslations('creationCanvas');
  const { persistence, sessionId } = useCanvasSessionFacts();
  const { surface, surfaceDef } = useCanvasSurfaceSlice();
  const { cardsEditable: editable } = useCanvasSync();
  // Pause / Resume beside Stop: the session's run (and the children it delegated) held at its next step boundary.
  const pause = useRunPause(canvasRunKey(sessionId));
  const { scopeMode, setScopeMode } = useCanvasViewSlice();
  const { scopeLabel, effectiveSelectedIds, evermindProjectId: memoryProjectId } = useCanvasLensScope();
  const { selectedNode } = useCanvasSelection();
  const { setTwilioPromptSelected: onTwilioJourney } = useCanvasPromptSlice();
  const { actionsOpen, toggleActionsSheet } = useCanvasMenusSlice();
  const { applyTemplate } = useCanvasActionGroup('intake');
  const { memoryLoading, canvasComposer: { conversationStarted, historyEntries, composerCommands } } = useCanvasComposerRuntime();
  const signedIn = persistence === 'server';
  const { offered, active, choose } = useComposerIntent(surfaceDef.composerIntents, editable, preferAsk ? 'ask' : undefined);
  const activeDef = canvasComposerIntent(active);
  const onFocusCapture = useWorldPrewarm(
    active === 'ask' && input.modelSelection?.mode === 'auto' && !input.running,
    signedIn ? memoryProjectId : null,
  );
  const { clarifier, choice, choose: chooseClarifier } = useComposerClarifier(active === 'captureIdea' ? '' : input.value, { hasAppManifest: appAgents?.hasAppManifest ?? false });
  const resize = usePromptResize();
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
  // The active verb names the box AND its button — two strings from one registry row.
  const boxName = t(activeDef.placeholderKey as 'share');

  return (
    <div {...REPLAY_MASK}
      onFocusCapture={onFocusCapture}
      data-testid="canvas-composer"
      className={styles.composerDock}
      data-running={input.running || undefined}
      data-placement="docked"
      data-intent={active}
      data-tour="creation-brain-dock"
    >
      <div className={styles.composerCard} style={{ '--canvas-prompt-height': `${resize.height}px` } as CSSProperties}>
        {/* The grip is a strip along the card's top edge rather than a knob ON the border. */}
        <div
          role="separator"
          tabIndex={0}
          className={styles.promptResizeHandle}
          aria-label={t('resizePrompt')}
          aria-orientation="horizontal"
          aria-valuemin={MIN_PROMPT_HEIGHT}
          aria-valuemax={MAX_PROMPT_HEIGHT}
          aria-valuenow={resize.height}
          {...resize.handleProps}
        />
        <ChatInput
          {...input}
          above={<>
            <CanvasComposerIntent intents={offered} value={active} onChange={choose} />
            <WorldAutoRouting signedIn={signedIn} projectId={memoryProjectId}
              auto={input.modelSelection?.mode === 'auto'} running={!!input.running} />
            {clarifier && choice && <CanvasComposerClarifier clarifier={clarifier} value={choice.id} onChange={chooseClarifier} />}
          </>}
          {...(pause ? { pause } : {})}
          className={styles.composer}
          onSubmit={commands.submit}
          // The `/` typeahead and the menu's Actions tab: the same commands the editor offers.
          commands={commands.commands}
          historyEntries={historyEntries}
          placeholder={boxName}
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
