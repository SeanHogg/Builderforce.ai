export type CanvasPromptPlacement = 'docked' | 'closed';

/** The host supplies its own input. Otherwise a conversation always includes its composer. */
export function effectiveCanvasPromptPlacement({ hostOwnsSurface, brainIsSurface, brainDockDrawn }: {
  hostOwnsSurface: boolean;
  brainIsSurface: boolean;
  brainDockDrawn: boolean;
}): CanvasPromptPlacement {
  return !hostOwnsSurface && (brainIsSurface || brainDockDrawn) ? 'docked' : 'closed';
}
