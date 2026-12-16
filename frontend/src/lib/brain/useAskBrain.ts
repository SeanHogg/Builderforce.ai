// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { canvasSessionPath } from '@/lib/canvas/canvasHost';
import { useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useOptionalBrainContext } from '@seanhogg/builderforce-brain-embedded';
import { useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { usePanelAnchored } from '@/lib/canvas/panelDockLink';
import { panelOpen } from '@/lib/workbenchPolicy';
import { setPreviewPick } from '@/lib/workspace/previewPick';
import { seedCanvasComposer } from './canvasComposerSeed';

/** The pick owner of "Ask the Brain" chips: a new ask replaces the previous one. */
export const ASK_BRAIN_PICK_OWNER = 'surface:ask-brain' as const;

export interface AskBrainRequest {
  /** What the row is — the chip's text, and what the model is told was pointed at. */
  label: string;
  /** The chip's glyph (an `IconName`); defaults to the Brain's sparkles. */
  icon?: string;
  /** Placed in the composer as a draft; the person still presses send. */
  prompt?: string;
}

/** What asking does, given what is on screen. */
export type AskBrainPlan =
  /** A board is open and the panel sits beside its Brain (or there is no panel): stay put. */
  | 'compose'
  /** A board is open but the panel covers its composer: close the panel to the board, then compose. */
  | 'compose-and-close'
  /** No board — there is no composer to use, so the Brain panel opens with the prompt. */
  | 'open-brain';

/**
 * Pure: the whole decision. Design `askBrain`: "if (!S.pAnchor || phone()) closePanel()" —
 * the panel stays open only when it is anchored beside the Brain, otherwise it would be
 * sitting on the box the person is about to type in.
 */
export function planAskBrain({ boardActive, panelIsOpen, anchored }: {
  boardActive: boolean;
  panelIsOpen: boolean;
  anchored: boolean;
}): AskBrainPlan {
  if (!boardActive) return 'open-brain';
  return panelIsOpen && !anchored ? 'compose-and-close' : 'compose';
}

/**
 * "Ask the Brain about THIS" — the one primitive behind every row action that hands an
 * item to the Brain ("Fix with the Brain" on an error group, "Ask the Brain to set this
 * up" on an empty panel).
 *
 * It does not build a second composer or a second chip store. The row becomes a CONTEXT
 * chip in the ONE canvas composer through the one pick seam (`lib/workspace/previewPick`,
 * the same seam a clicked preview element and Insights' "Apply in composer" use), and
 * the prompt is placed in the composer as a draft through the receiver the on-screen board
 * registered (`canvasComposerSeed`). With no board there is
 * no canvas composer, so the Brain panel opens with the prompt instead.
 */
export function useAskBrain(): (request: AskBrainRequest) => void {
  const router = useRouter();
  const pathname = usePathname() || '';
  const canvas = useOptionalActiveCanvas();
  const anchored = usePanelAnchored();
  const brain = useOptionalBrainContext();
  const boardId = canvas?.active?.sessionId ?? null;

  return useCallback((request: AskBrainRequest) => {
    const plan = planAskBrain({ boardActive: boardId != null, panelIsOpen: panelOpen(pathname), anchored });
    const prompt = request.prompt?.trim() || undefined;

    if (plan === 'open-brain') {
      if (brain) {
        brain.setActiveChatId(null);
        brain.setContext({ initialPrompt: prompt ?? request.label });
        brain.setOpen(true);
      } else {
        const qs = new URLSearchParams({ prompt: prompt ?? request.label });
        router.push(`/brainstorm?${qs.toString()}`);
      }
      return;
    }

    setPreviewPick({
      owner: ASK_BRAIN_PICK_OWNER,
      appName: null,
      anchor: { kind: 'context', label: request.label, ...(request.icon ? { icon: request.icon } : {}) },
    });
    // Closing the panel is closing the PAGE — it goes back to the board, by id, exactly as
    // `ShellPanel`'s own close does.
    if (plan === 'compose-and-close' && boardId != null) router.push(canvasSessionPath(boardId));
    // The prompt goes into the on-screen board's composer as a draft (the person still
    // presses send) and the composer takes focus — the receiver the board registered.
    seedCanvasComposer(prompt ?? '');
  }, [anchored, boardId, brain, pathname, router]);
}
