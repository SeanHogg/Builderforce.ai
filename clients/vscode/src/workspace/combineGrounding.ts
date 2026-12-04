/**
 * ONE grounding string out of several scans. A container's grounding is the open folder's,
 * then `## Repository <rel>` and each checkout's — bounded to the same budget a single scan
 * uses (`codebaseScan.ts`), split EQUALLY between the sections so a later repository is not
 * starved by an earlier one. A lone unnamed section (the single-repo case) passes through
 * untouched. Pure.
 */

/** The prompt-grounding budget — what `scanCodebase` slices its own grounding to. */
export const GROUNDING_BUDGET = 8000;

export interface GroundingPart {
  /** '' for the open folder, else the checkout's root-relative path. */
  rel: string;
  grounding: string;
}

export function combineGrounding(parts: readonly GroundingPart[], budget: number = GROUNDING_BUDGET): string {
  const present = parts.filter((p) => p.grounding);
  if (present.length === 0) return "";
  if (present.length === 1 && !present[0]!.rel) return present[0]!.grounding;
  const share = Math.floor(budget / present.length);
  return present
    .map((p) => (p.rel ? `## Repository ${p.rel}\n${p.grounding}` : p.grounding).slice(0, share))
    .join("\n\n")
    .slice(0, budget);
}
