/**
 * The run card's "Code: X → Y lines" data: what `codeSizeAtRun.ts` recorded for a WORK run (`code-size-run:<runId>:<root>`),
 * read back by (run, repository root) and attached to that run's computed card as `codeSize`. A chat run recorded nothing,
 * so its card gets nothing.
 */

import type { LocalFirstStore } from "@builderforce/local-first";
import type { ComputedRunDeltaCard, RunDeltaCodeSize } from "@builderforce/agent-tools/run-delta";
import { runRecordId, type CodeSizeRunValue } from "./codeSizeAtRun";

/** The card's four numbers from a recorded run. */
export const codeSizeOfRun = (value: CodeSizeRunValue): RunDeltaCodeSize => ({
  beforeLines: value.before.codeLines,
  afterLines: value.after.codeLines,
  beforeGodFiles: value.before.godFiles,
  afterGodFiles: value.after.godFiles,
});

/** The cards, each carrying its run's recorded code size when one exists. Cards with none are returned as they were. */
export async function withCodeSize<T extends ComputedRunDeltaCard>(store: LocalFirstStore, cards: readonly T[]): Promise<T[]> {
  return Promise.all(cards.map(async (card) => {
    const record = await store.read((tx) => tx.get<CodeSizeRunValue>("run-delta", runRecordId(card.runId, card.root)));
    if (!record || record.deletedAt || record.payload.kind !== "code-size-run") return card;
    return { ...card, codeSize: codeSizeOfRun(record.payload) };
  }));
}
