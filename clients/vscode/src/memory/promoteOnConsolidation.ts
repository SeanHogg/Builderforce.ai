/**
 * The ONE consolidation seam for long-term memory: every time a consolidation marker is persisted for a chat
 * (an auto compaction fold, `persistFoldMarker`, or a manual "Consolidate") the session stash is promoted to the
 * committed long-term areas (`longTermPromotion.ts`).
 *
 * Both paths write the marker through the chat persistence adapter's `sendMessages`, so wrapping it there covers
 * both with one call site. Mutates and returns the same adapter (as `pruneRailReadMarkOnDelete` does), so every
 * caller of it gets the hook. No `vscode` import.
 */

import type { BrainPersistenceAdapter } from "@seanhogg/builderforce-brain-embedded";
import { isConsolidationMarker } from "@seanhogg/builderforce-memory/working";

/** `persistence` whose `sendMessages` also calls `onMarker` (not awaited, errors reported) after a marker was saved. */
export function promoteOnConsolidationMarker<P extends Pick<BrainPersistenceAdapter, "sendMessages">>(
  persistence: P,
  onMarker: () => Promise<unknown>,
  report: (line: string) => void,
): P {
  const send = persistence.sendMessages.bind(persistence);
  persistence.sendMessages = async (chatId, messages, opts) => {
    const saved = await send(chatId, messages, opts);
    if (messages.some((m) => isConsolidationMarker({ metadata: (m as { metadata?: string | null }).metadata }))) {
      void onMarker().catch((e: unknown) => report(`[memory] long-term promotion after a consolidation failed: ${String(e)}`));
    }
    return saved;
  };
  return persistence;
}
