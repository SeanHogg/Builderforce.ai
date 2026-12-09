/**
 * What the Brain's tools remember for ONE turn, and forget when it ends.
 *
 * The tool context lives for the whole session, but a fact like "this step already created
 * that build" or "canvas_add_agent_team already failed" is only true inside the turn that
 * established it: a build deleted or rejected in review afterwards must never be reused by a
 * later turn. The canvas swaps in a fresh scope when a turn starts and again when it ends
 * (`useCanvasTurnRefs`), so nothing recorded here can outlive its turn.
 */
export interface CanvasTurnScope {
  /** Builds a tool created this turn, by request signature (`canvasCreateBuild`). Values are the creation promises. */
  readonly creations: Map<string, Promise<unknown>>;
  /** Tools that FAILED this turn, by name, with the reason: lets a redirect step aside for a tool that cannot do the job. */
  readonly failedTools: Map<string, string>;
}

export function newCanvasTurnScope(): CanvasTurnScope {
  return { creations: new Map(), failedTools: new Map() };
}
