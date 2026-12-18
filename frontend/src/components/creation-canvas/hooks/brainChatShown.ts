import type { CanvasPromptPlacement } from '@/lib/canvasPromptPlacement';

/**
 * Whether the Brain conversation is drawn: the dock's own open state, and nothing else.
 *
 * PRESENTING HIDES NEITHER THE BRAIN NOR THE COMPOSER. Present mode once doubled as "hide the chrome", so pressing Present (the
 * World's Presentation place included) made the conversation on the right disappear. A presentation is shown BESIDE the
 * conversation (its steps open in the World's object panel, `useWorldPresentationPanel`); a full-screen stage is its own explicit
 * action (the panel's Full screen, the canvas's), never a side effect of presenting. `presenting` is taken so the rule is stated
 * where the inputs are, and pinned by its regression test.
 */
export function brainChatShown({ dockOpen }: { dockOpen: boolean; presenting: boolean }): boolean {
  return dockOpen;
}

/** Whether THE ONE composer is drawn: wherever it is placed, unless the person closed it. Presenting does not hide it either. */
export function composerShown({ placement }: { placement: CanvasPromptPlacement; presenting: boolean }): boolean {
  return placement !== 'closed';
}
