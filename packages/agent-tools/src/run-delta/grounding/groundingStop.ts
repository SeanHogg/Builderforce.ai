import { checkGrounding, groundingFixPrompt, type GroundingSources } from './answerGrounding.js';

/** Repair turns one run may spend on unresolved citations; code fixes (`codeHealthStop.ts`) matter more. */
export const MAX_GROUNDING_ROUNDS = 1;

export interface GroundingStopInput {
  probe?: boolean;
  /** The turn's would-be final answer; absent on a probe. */
  answerText?: string;
  /** Files the run created, edited or deleted: citing them is never a hallucination. */
  touchedFiles: readonly string[];
}

export interface GroundingStopDeps {
  /** The workspace data the check resolves against; undefined when there is no workspace. */
  sources(touched: readonly string[]): Promise<GroundingSources | undefined>;
  onError(error: unknown): void;
}

/** One run's grounding hook: at most {@link MAX_GROUNDING_ROUNDS} repair turn, and it never blocks a run on its own failure. */
export function createGroundingStop(deps: GroundingStopDeps): (input: GroundingStopInput) => Promise<string | null> {
  let spent = 0;
  return async (input) => {
    const text = input.answerText?.trim();
    if (input.probe || !text || spent >= MAX_GROUNDING_ROUNDS) return null;
    try {
      const sources = await deps.sources(input.touchedFiles);
      if (!sources) return null;
      const result = await checkGrounding(text, sources, { checkSymbols: true, checkBarePaths: false, touched: new Set(input.touchedFiles) });
      const prompt = groundingFixPrompt(result);
      if (prompt) spent += 1;
      return prompt;
    } catch (error) {
      deps.onError(error);
      return null;
    }
  };
}
